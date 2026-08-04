"""ECharts Option 轻量校验模型：捕获 LLM 输出中的结构性错误。"""
from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, field_validator


class EChartsOption(BaseModel):
    """校验 ECharts Option 的关键结构；其余字段原样透传。"""

    model_config = ConfigDict(extra="allow")

    title: dict[str, Any] | str | None = None
    tooltip: dict[str, Any] | None = None
    legend: dict[str, Any] | None = None
    xAxis: dict[str, Any] | list[dict[str, Any]] | None = None
    yAxis: dict[str, Any] | list[dict[str, Any]] | None = None
    series: list[dict[str, Any]] = []

    @field_validator("series")
    @classmethod
    def _series_ok(cls, v: list[dict[str, Any]]) -> list[dict[str, Any]]:
        if not v:
            raise ValueError("series 不能为空")
        for s in v:
            if not isinstance(s, dict):
                raise ValueError("series 元素必须是对象")
            if not s.get("type"):
                raise ValueError("series 缺少 type 字段")
            if "data" not in s:
                raise ValueError("series 缺少 data 字段")
        return v


def validate_echarts_option(option: dict[str, Any]) -> tuple[bool, str]:
    """返回 (是否有效, 错误信息)。无效时错误信息可用于 LLM 自愈重试。"""
    try:
        EChartsOption(**option)
        return True, ""
    except Exception as e:  # noqa: BLE001
        return False, str(e)
