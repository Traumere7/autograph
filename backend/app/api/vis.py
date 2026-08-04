"""可视化相关 API：自然语言出图（含 SSE 流式打字机）。"""
from __future__ import annotations

import json

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse

from ..core.llm_engine import llm
from ..core.logging import logger
from ..models.echarts import normalize_echarts_layout, validate_echarts_option
from ..models.schemas import NLGenerateRequest
from ..services import vis_service

router = APIRouter(prefix="/api/vis", tags=["vis"])


def _sse(event: str, data: dict) -> str:
    """SSE 事件帧：event: xxx\ndata: json\n\n"""
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@router.post("/generate-nl")
async def generate_nl(req: NLGenerateRequest):
    if not llm.configured:
        raise HTTPException(
            status_code=503,
            detail="LLM API Key 未配置，请在 backend/.env 中设置 LLM_API_KEY",
        )
    try:
        data = await vis_service.generate_vis(req.dataset_id, req.query)
        return {"code": 200, "data": data}
    except KeyError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:  # noqa: BLE001
        logger.exception("generate-nl 失败 dataset=%s query=%s", req.dataset_id, req.query)
        raise HTTPException(status_code=500, detail=f"图表生成失败: {e}")


@router.post("/generate-nl-stream")
async def generate_nl_stream(req: NLGenerateRequest):
    """SSE 流式出图：SQL 打字机 → 执行 → 图表配置 → 完成。

    事件：stage / token(stream=sql|chart) / sql_ok / done / error
    """
    if not llm.configured:
        raise HTTPException(
            status_code=503,
            detail="LLM API Key 未配置，请在 backend/.env 中设置 LLM_API_KEY",
        )

    async def event_stream():
        try:
            schema_info = vis_service._build_schema_info(req.dataset_id)
        except KeyError as e:
            yield _sse("error", {"message": str(e)})
            return

        user_sql_prompt = f"{schema_info}\n\n【用户需求】\n{req.query}"

        # ---- Step 1: 流式生成 SQL ----
        yield _sse("stage", {"stage": "sql", "message": "正在生成 SQL 查询…"})
        sql_tokens: list[str] = []
        try:
            async for token in llm.chat_text_stream(vis_service.TEXT_TO_SQL_SYSTEM, user_sql_prompt):
                sql_tokens.append(token)
                yield _sse("token", {"stream": "sql", "token": token})
        except Exception as e:  # noqa: BLE001
            yield _sse("error", {"message": f"SQL 生成失败: {e}"})
            return

        sql = vis_service._strip_sql_fence("".join(sql_tokens))
        try:
            vis_service._validate_sql(sql)
            sql = vis_service._enforce_limit(sql)
            rows = await vis_service._execute_sql(sql)
        except Exception as e:  # noqa: BLE001
            # 校验/执行失败 → 修复一次（非流式）
            yield _sse("stage", {"stage": "fix", "message": f"SQL 校验失败：{e}，正在修复…"})
            try:
                fix_prompt = (
                    f"{user_sql_prompt}\n\n【修正要求】你上次生成的 SQL 校验/执行失败，错误信息如下：\n{e}\n"
                    f"请根据错误修正 SQL，只输出修正后的单条 SELECT 语句。"
                )
                sql = vis_service._strip_sql_fence(
                    await llm.chat_text(vis_service.TEXT_TO_SQL_SYSTEM, fix_prompt)
                )
                vis_service._validate_sql(sql)
                sql = vis_service._enforce_limit(sql)
                rows = await vis_service._execute_sql(sql)
            except Exception as e2:  # noqa: BLE001
                yield _sse("error", {"message": f"SQL 生成/执行失败: {e2}"})
                return

        yield _sse("sql_ok", {"sql": sql, "row_count": len(rows)})

        # ---- Step 2: 流式生成 ECharts Option ----
        yield _sse("stage", {"stage": "chart", "message": "正在生成图表配置…"})
        payload = f"【用户需求】\n{req.query}\n\n【聚合数据】\n{json.dumps(rows, ensure_ascii=False)}"
        chart_tokens: list[str] = []
        try:
            async for token in llm.chat_json_stream(vis_service.SQL_TO_ECHARTS_SYSTEM, payload):
                chart_tokens.append(token)
                yield _sse("token", {"stream": "chart", "token": token})
        except Exception as e:  # noqa: BLE001
            yield _sse("error", {"message": f"图表配置生成失败: {e}"})
            return

        raw = "".join(chart_tokens)
        option: dict | None = None
        ok, err = False, "JSON 解析失败"
        try:
            option = json.loads(raw)
            ok, err = validate_echarts_option(option)
        except json.JSONDecodeError as e:
            err = f"JSON 解析失败: {e}"
        except Exception as e:  # noqa: BLE001
            err = str(e)

        if not ok:
            yield _sse("stage", {"stage": "fix", "message": f"图表配置校验失败：{err}，正在修复…"})
            try:
                fix_prompt = (
                    f"{payload}\n\n【修正要求】你上次输出的 ECharts Option 不合法，错误信息如下：\n{err}\n"
                    f"请修正后重新输出一个完整的 ECharts Option JSON 对象。"
                )
                option = await llm.chat_json(vis_service.SQL_TO_ECHARTS_SYSTEM, fix_prompt)
                ok, err = validate_echarts_option(option)
                if not ok:
                    raise ValueError(err)
            except Exception as e2:  # noqa: BLE001
                yield _sse("error", {"message": f"图表配置生成失败: {e2}"})
                return

        # 布局归一化：避免标题与图例重叠
        option = normalize_echarts_layout(option)

        series = option.get("series") or []
        chart_type = series[0].get("type", "bar") if isinstance(series[0], dict) else "bar"
        result = {
            "title": vis_service._extract_title(option, req.query),
            "chart_type": chart_type,
            "sql_executed": sql,
            "echarts_option": option,
        }
        yield _sse("done", {"data": result})

    return StreamingResponse(event_stream(), media_type="text/event-stream")
