"""API 请求 / 响应 Pydantic 模型。"""
from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class FieldSchema(BaseModel):
    name: str
    type: str  # DuckDB 数据类型，如 DATE / VARCHAR / DOUBLE
    role: str  # dimension | measure
    missing: float = 0.0  # 缺失值占比 (0~1)
    cardinality: int = 0  # 唯一值数量


class UploadResponse(BaseModel):
    code: int = 200
    message: str = "Upload successful"
    data: dict[str, Any]


class ImportUrlRequest(BaseModel):
    url: str = Field(..., min_length=1, max_length=2000)
    params: dict[str, str] = Field(default_factory=dict)
    name: str | None = Field(default=None, max_length=120)
    max_rows: int = Field(default=50000, ge=1, le=100000)
    record_path: str | None = Field(default=None, max_length=200)


class NLGenerateRequest(BaseModel):
    dataset_id: str = Field(..., min_length=1, max_length=64)
    query: str = Field(..., min_length=1, max_length=500)


class NLGenerateResponse(BaseModel):
    code: int = 200
    data: dict[str, Any]
