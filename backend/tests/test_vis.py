"""SQL 安全护栏与 ECharts 校验单测（纯函数，不依赖 LLM）。"""
from __future__ import annotations

import pytest

from app.models.echarts import validate_echarts_option
from app.services.vis_service import _enforce_limit, _strip_sql_fence, _validate_sql


@pytest.mark.parametrize(
    "sql",
    [
        "SELECT a, SUM(b) FROM ds_x GROUP BY a",
        "WITH t AS (SELECT 1) SELECT * FROM t",
        "  select * from ds_x ",
    ],
)
def test_validate_sql_ok(sql: str) -> None:
    _validate_sql(sql)  # 不应抛异常


@pytest.mark.parametrize(
    "sql",
    [
        "SELECT 1; DROP TABLE x",
        "DELETE FROM ds_x",
        "insert into ds_x values (1)",
        "DROP TABLE ds_x",
        "UPDATE ds_x SET a=1",
        "",
    ],
)
def test_validate_sql_reject(sql: str) -> None:
    with pytest.raises(Exception):
        _validate_sql(sql)


def test_enforce_limit() -> None:
    assert _enforce_limit("SELECT a FROM b").endswith("LIMIT 1000")
    assert "LIMIT 5" in _enforce_limit("SELECT * FROM b LIMIT 5")


def test_strip_fence() -> None:
    assert _strip_sql_fence("```sql\nSELECT 1\n```") == "SELECT 1"
    assert _strip_sql_fence("```\nSELECT a FROM b\n```") == "SELECT a FROM b"
    assert _strip_sql_fence("SELECT 1") == "SELECT 1"


def test_echarts_validate_ok() -> None:
    ok, err = validate_echarts_option({"series": [{"type": "bar", "data": [1, 2]}]})
    assert ok and err == ""


def test_echarts_validate_empty_series() -> None:
    ok, _ = validate_echarts_option({"series": []})
    assert not ok


def test_echarts_validate_missing_type() -> None:
    ok, _ = validate_echarts_option({"series": [{"data": [1]}]})
    assert not ok
