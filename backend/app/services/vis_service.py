"""自然语言出图服务：两步法管道 + SQL 安全护栏 + 错误自愈。
Text-to-SQL → DuckDB 聚合执行 → SQL-to-ECharts Option（含校验与重试）
"""
from __future__ import annotations

import asyncio
import json
import re
from typing import Any

from ..config import get_settings
from ..core.duckdb_engine import engine
from ..core.llm_engine import llm
from ..models.echarts import normalize_echarts_layout, validate_echarts_option

TEXT_TO_SQL_SYSTEM = """你是一个精通 SQL 的高级数据分析师。请根据以下 DuckDB 表 Schema 和用户的自然语言需求，生成一条标准且高效的 DuckDB SQL 聚合查询语句。

【约束条件】
1. 只返回 SQL 语句本身，不要包含任何 Markdown 代码块、反引号或解释性文字。
2. 确保对维度进行正确的 GROUP BY 聚合计算，严禁 SELECT 未被聚合的非分组字段。
3. 如果涉及到日期，使用 DuckDB 兼容的日期函数（如 strftime）。
4. 只允许 SELECT 查询，禁止 DDL / DML / 事务语句；只输出单条语句，不要用分号拼接多条语句。
5. 数据表名与字段名需要加双引号转义以避免关键字冲突。"""

SQL_TO_ECHARTS_SYSTEM = """你是一个专业的 ECharts 数据可视化专家。根据提供的聚合数据结果与用户需求，生成一个完整的 Apache ECharts Option 配置 JSON 对象。

【输出要求】
1. 输出必须为一个严格符合 JSON 格式的 ECharts Option 对象，不要包含任何 Markdown 代码块或解释性文字。
2. 设置合理的标题、图例、Tooltip、坐标轴类型与色彩搭配。
3. 保证数据映射准确无误。
4. 标题放在图表顶部居中；图例默认放在底部或标题正下方，确保标题与图例不重叠。"""

MAX_LLM_RETRY = 1

_SQL_FORBIDDEN = re.compile(
    r"\b(insert|update|delete|drop|alter|create|truncate|copy|attach|detach|"
    r"install|load|pragma|call|export|import|vacuum)\b",
    re.IGNORECASE,
)


def _build_schema_info(dataset_id: str) -> str:
    meta = engine.get(dataset_id)
    if not meta:
        raise KeyError(f"数据集 {dataset_id} 不存在")
    lines = [
        f"【数据表名称】\n{dataset_id}",
        "【数据表 Schema】",
    ]
    for f in meta["schema"]:
        lines.append(f"- {f['name']}: {f['type']} ({f['role']})")
    return "\n".join(lines)


def _strip_sql_fence(sql: str) -> str:
    """清理 LLM 可能返回的 markdown 代码块包裹。"""
    sql = sql.strip()
    if sql.startswith("```"):
        sql = sql.strip("`").strip()
        if sql.lower().startswith("sql"):
            sql = sql[3:].strip()
    return sql


def _validate_sql(sql: str) -> None:
    """SQL 安全护栏：仅单条语句、仅 SELECT / WITH。"""
    cleaned = sql.strip().rstrip(";").strip()
    if not cleaned:
        raise ValueError("LLM 返回了空 SQL")
    if ";" in cleaned:
        raise ValueError("SQL 包含多条语句，仅允许单条 SELECT")
    first = re.match(r"^\s*([a-zA-Z]+)", cleaned)
    keyword = first.group(1).lower() if first else ""
    if keyword not in ("select", "with"):
        raise ValueError(f"仅允许 SELECT 查询，收到: {keyword or '未知'}")
    if _SQL_FORBIDDEN.search(cleaned):
        raise ValueError("SQL 包含被禁止的关键字（如 INSERT/UPDATE/DELETE/DROP 等）")


def _enforce_limit(sql: str, limit: int = 1000) -> str:
    """若查询未显式 LIMIT，追加 LIMIT 防止返回超大结果集。"""
    cleaned = sql.strip().rstrip(";").strip()
    if re.search(r"\blimit\s+\d+\s*$", cleaned, re.IGNORECASE):
        return sql
    return f"{cleaned} LIMIT {limit}"


async def _execute_sql(sql: str) -> list[dict]:
    """执行 SQL（带超时保护），返回 dict 列表。"""
    conn = engine.conn

    def _run() -> list[dict]:
        cur = conn.execute(sql)
        cols = [d[0] for d in cur.description]
        return [dict(zip(cols, row)) for row in cur.fetchall()]

    timeout = get_settings().query_timeout_seconds
    return await asyncio.wait_for(asyncio.to_thread(_run), timeout=timeout)


def _extract_title(option: dict[str, Any], fallback: str) -> str:
    title = option.get("title")
    if isinstance(title, dict):
        return str(title.get("text") or fallback)
    if isinstance(title, str):
        return title
    return fallback


async def _sql_with_retry(schema_info: str, query: str) -> tuple[str, list[dict]]:
    """Text-to-SQL → 校验 → 执行；失败时携带错误信息回传 LLM 修复一次。"""
    user_prompt = f"{schema_info}\n\n【用户需求】\n{query}"
    sql = _strip_sql_fence(await llm.chat_text(TEXT_TO_SQL_SYSTEM, user_prompt))

    for attempt in range(MAX_LLM_RETRY + 1):
        try:
            _validate_sql(sql)
            sql = _enforce_limit(sql)
            rows = await _execute_sql(sql)
            return sql, rows
        except Exception as e:  # noqa: BLE001
            if attempt >= MAX_LLM_RETRY:
                raise RuntimeError(f"SQL 生成/执行失败: {e}") from e
            fix_prompt = (
                f"{user_prompt}\n\n"
                f"【修正要求】你上次生成的 SQL 校验/执行失败，错误信息如下：\n{e}\n"
                f"请根据错误修正 SQL，只输出修正后的单条 SELECT 语句。"
            )
            sql = _strip_sql_fence(await llm.chat_text(TEXT_TO_SQL_SYSTEM, fix_prompt))

    raise RuntimeError("unreachable")  # pragma: no cover


async def _echarts_with_retry(query: str, rows: list[dict]) -> dict[str, Any]:
    """SQL-to-ECharts Option；结构性校验失败时携带错误回传 LLM 修复一次。"""
    payload = f"【用户需求】\n{query}\n\n【聚合数据】\n{json.dumps(rows, ensure_ascii=False)}"
    option = await llm.chat_json(SQL_TO_ECHARTS_SYSTEM, payload)

    for attempt in range(MAX_LLM_RETRY + 1):
        ok, err = validate_echarts_option(option)
        if ok:
            return normalize_echarts_layout(option)
        if attempt >= MAX_LLM_RETRY:
            raise RuntimeError(f"ECharts Option 校验失败: {err}") from None
        fix_prompt = (
            f"{payload}\n\n"
            f"【修正要求】你上次输出的 ECharts Option 不合法，错误信息如下：\n{err}\n"
            f"请修正后重新输出一个完整的 ECharts Option JSON 对象。"
        )
        option = await llm.chat_json(SQL_TO_ECHARTS_SYSTEM, fix_prompt)

    raise RuntimeError("unreachable")  # pragma: no cover


async def generate_vis(dataset_id: str, query: str) -> dict[str, Any]:
    schema_info = _build_schema_info(dataset_id)

    # Step 1+2: Text-to-SQL → 校验 → DuckDB 执行（轻量聚合结果，通常 < 100 行）
    sql, rows = await _sql_with_retry(schema_info, query)

    # Step 3: SQL-to-ECharts Option（校验 + 自愈）
    option = await _echarts_with_retry(query, rows)

    series = option.get("series") or []
    chart_type = series[0].get("type", "bar") if isinstance(series[0], dict) else "bar"

    return {
        "title": _extract_title(option, query),
        "chart_type": chart_type,
        "sql_executed": sql,
        "echarts_option": option,
    }
