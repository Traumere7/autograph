"""两步法管道端到端、SSE 流式事件时序、大文件限制（全部 mock LLM，不依赖外部服务）。"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.core.llm_engine import llm  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)

SALES_CSV = (
    "order_date,region,category,sales,profit,quantity\n"
    "2025-01-01,华东,A,1250.5,320,10\n"
    "2025-01-02,华南,B,980.0,150,8\n"
    "2025-02-01,华东,A,1420.0,410,12\n"
    "2025-02-02,华北,B,760.0,90,6\n"
    "2025-03-05,华南,A,1890.2,520.5,15\n"
)

VALID_OPTION = {
    "title": {"text": "月度销售趋势"},
    "tooltip": {},
    "xAxis": {"type": "category", "data": ["2025-01", "2025-02", "2025-03"]},
    "yAxis": {"type": "value"},
    "series": [{"type": "bar", "name": "total", "data": [2230.5, 2180.0, 1890.2]}],
}

VALID_SQL = (
    "SELECT strftime(order_date, '%Y-%m') AS month, SUM(sales) AS total "
    'FROM "{dsid}" GROUP BY month ORDER BY month'
)


def _upload_sales() -> str:
    r = client.post(
        "/api/dataset/upload",
        files={"file": ("sales.csv", SALES_CSV.encode("utf-8"), "text/csv")},
    )
    assert r.status_code == 200
    return r.json()["data"]["dataset_id"]


async def _noop_stream(*_args, **_kwargs):  # noqa: ANN002, ANN003
    if False:  # pragma: no cover
        yield  # 占位，避免 async generator 语法告警


# ---------------------------------------------------------------------------
# 两步法端到端（mock LLM）
# ---------------------------------------------------------------------------

def test_generate_nl_end_to_end(monkeypatch: pytest.MonkeyPatch) -> None:
    dsid = _upload_sales()

    async def fake_chat_text(system: str, user: str) -> str:
        return VALID_SQL.format(dsid=dsid)

    async def fake_chat_json(system: str, user: str) -> dict:
        return VALID_OPTION

    monkeypatch.setattr(llm, "chat_text", fake_chat_text)
    monkeypatch.setattr(llm, "chat_json", fake_chat_json)

    r = client.post(
        "/api/vis/generate-nl",
        json={"dataset_id": dsid, "query": "按月份展示销售额趋势"},
    )
    assert r.status_code == 200
    data = r.json()["data"]
    assert data["chart_type"] == "bar"
    assert data["sql_executed"].startswith("SELECT")
    assert "LIMIT 1000" in data["sql_executed"]  # 自动限制
    assert data["echarts_option"]["series"][0]["type"] == "bar"
    # 布局归一化生效：标题置顶居中
    assert data["echarts_option"]["title"]["top"] == 10
    assert data["echarts_option"]["title"]["left"] == "center"


def test_generate_nl_sql_error_self_heal(monkeypatch: pytest.MonkeyPatch) -> None:
    """首次 SQL 非法（DELETE）→ 携带错误回传 LLM 修复 → 最终成功。"""
    dsid = _upload_sales()
    calls: list[str] = []

    async def fake_chat_text(system: str, user: str) -> str:
        calls.append(user)
        if len(calls) == 1:
            return "DELETE FROM x"  # 首次非法
        return VALID_SQL.format(dsid=dsid)

    async def fake_chat_json(system: str, user: str) -> dict:
        return VALID_OPTION

    monkeypatch.setattr(llm, "chat_text", fake_chat_text)
    monkeypatch.setattr(llm, "chat_json", fake_chat_json)

    r = client.post(
        "/api/vis/generate-nl",
        json={"dataset_id": dsid, "query": "按月份展示销售额趋势"},
    )
    assert r.status_code == 200
    assert r.json()["data"]["chart_type"] == "bar"
    assert len(calls) >= 2  # 确实触发了一次修复


def test_generate_nl_chart_error_self_heal(monkeypatch: pytest.MonkeyPatch) -> None:
    """首次 ECharts Option 非法 → 修复 → 成功。"""
    dsid = _upload_sales()
    calls: list[int] = []

    async def fake_chat_text(system: str, user: str) -> str:
        return VALID_SQL.format(dsid=dsid)

    async def fake_chat_json(system: str, user: str) -> dict:
        calls.append(1)
        if len(calls) == 1:
            return {"series": []}  # 非法：空 series
        return VALID_OPTION

    monkeypatch.setattr(llm, "chat_text", fake_chat_text)
    monkeypatch.setattr(llm, "chat_json", fake_chat_json)

    r = client.post(
        "/api/vis/generate-nl",
        json={"dataset_id": dsid, "query": "按月份展示销售额趋势"},
    )
    assert r.status_code == 200
    assert r.json()["data"]["echarts_option"]["series"][0]["type"] == "bar"
    assert len(calls) >= 2


# ---------------------------------------------------------------------------
# SSE 流式接口事件时序
# ---------------------------------------------------------------------------

def _parse_sse(text: str) -> list[tuple[str, dict]]:
    events: list[tuple[str, dict]] = []
    for block in text.strip().split("\n\n"):
        event = "message"
        data = ""
        for line in block.splitlines():
            if line.startswith("event:"):
                event = line[6:].strip()
            elif line.startswith("data:"):
                data += line[5:].strip()
        if data:
            try:
                events.append((event, json.loads(data)))
            except json.JSONDecodeError:
                continue
    return events


def test_stream_sse_success_sequence(monkeypatch: pytest.MonkeyPatch) -> None:
    dsid = _upload_sales()

    async def fake_chat_text_stream(system: str, user: str):
        sql = VALID_SQL.format(dsid=dsid)
        for part in (sql[:10], sql[10:20], sql[20:]):
            yield part

    async def fake_chat_json_stream(system: str, user: str):
        raw = json.dumps(VALID_OPTION)
        yield raw[:20]
        yield raw[20:]

    monkeypatch.setattr(llm, "chat_text_stream", fake_chat_text_stream)
    monkeypatch.setattr(llm, "chat_json_stream", fake_chat_json_stream)

    r = client.post(
        "/api/vis/generate-nl-stream",
        json={"dataset_id": dsid, "query": "按月份展示销售额趋势"},
    )
    assert r.status_code == 200
    assert "text/event-stream" in r.headers["content-type"]

    events = _parse_sse(r.text)
    kinds = [e for e, _ in events]
    # 事件顺序：stage(sql) → token(sql...) → sql_ok → stage(chart) → token(chart...) → done
    assert kinds[0] == "stage" and events[0][1]["stage"] == "sql"
    assert "token" in kinds and kinds[-1] == "done"
    sql_ok_idx = kinds.index("sql_ok")
    assert events[sql_ok_idx][1]["row_count"] == 3  # 按月分组后 3 行
    done = events[-1][1]["data"]
    assert done["chart_type"] == "bar"
    assert done["echarts_option"]["series"][0]["type"] == "bar"


def test_stream_sse_sql_error_self_heal(monkeypatch: pytest.MonkeyPatch) -> None:
    """流式 SQL 非法 → fix 事件 → 非流式修复 → done。"""
    dsid = _upload_sales()
    fix_calls: list[str] = []

    async def fake_chat_text_stream(system: str, user: str):
        yield "DELETE FROM x"  # 非法

    async def fake_chat_text(system: str, user: str) -> str:
        fix_calls.append(user)
        return VALID_SQL.format(dsid=dsid)

    async def fake_chat_json_stream(system: str, user: str):
        yield json.dumps(VALID_OPTION)

    monkeypatch.setattr(llm, "chat_text_stream", fake_chat_text_stream)
    monkeypatch.setattr(llm, "chat_text", fake_chat_text)
    monkeypatch.setattr(llm, "chat_json_stream", fake_chat_json_stream)

    r = client.post(
        "/api/vis/generate-nl-stream",
        json={"dataset_id": dsid, "query": "按月份展示销售额趋势"},
    )
    events = _parse_sse(r.text)
    kinds = [e for e, _ in events]
    # 修复事件：事件名为 stage，data.stage == "fix"
    assert any(d.get("stage") == "fix" for _, d in events)
    assert kinds[-1] == "done"
    assert len(fix_calls) == 1


def test_stream_sse_chart_invalid_error(monkeypatch: pytest.MonkeyPatch) -> None:
    """图表配置 JSON 非法且修复也失败 → error 事件。"""
    dsid = _upload_sales()

    async def fake_chat_text_stream(system: str, user: str):
        yield VALID_SQL.format(dsid=dsid)

    async def fake_chat_json_stream(system: str, user: str):
        yield "not valid json"  # 非法

    async def fake_chat_json(system: str, user: str) -> dict:
        return {"series": []}  # 修复仍非法

    monkeypatch.setattr(llm, "chat_text_stream", fake_chat_text_stream)
    monkeypatch.setattr(llm, "chat_json_stream", fake_chat_json_stream)
    monkeypatch.setattr(llm, "chat_json", fake_chat_json)

    r = client.post(
        "/api/vis/generate-nl-stream",
        json={"dataset_id": dsid, "query": "按月份展示销售额趋势"},
    )
    events = _parse_sse(r.text)
    kinds = [e for e, _ in events]
    assert any(d.get("stage") == "fix" for _, d in events)
    assert kinds[-1] == "error"  # 修复失败以 error 结束


# ---------------------------------------------------------------------------
# 大文件限制（413）
# ---------------------------------------------------------------------------

def test_upload_too_large_413(monkeypatch: pytest.MonkeyPatch) -> None:
    """超过 max_upload_mb（此处调小为 1MB）→ 413。"""
    monkeypatch.setenv("MAX_UPLOAD_MB", "1")
    big = b"x" * (2 * 1024 * 1024)  # 2MB
    r = client.post(
        "/api/dataset/upload",
        files={"file": ("big.csv", big, "text/csv")},
    )
    assert r.status_code == 413


def test_upload_within_limit_ok(monkeypatch: pytest.MonkeyPatch) -> None:
    """在限制内（1MB）上传成功。"""
    monkeypatch.setenv("MAX_UPLOAD_MB", "1")
    small = b"a,b\n" + b"1,2\n" * 1000  # 远小于 1MB
    r = client.post(
        "/api/dataset/upload",
        files={"file": ("small.csv", small, "text/csv")},
    )
    assert r.status_code == 200
