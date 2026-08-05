"""公开 API 数据源导入：URL 校验、JSON 拍平、mock 拉取落库、预设源。"""
from __future__ import annotations

from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import dataset_service
from app.services.dataset_service import (
    _extract_records,
    validate_public_url,
)

client = TestClient(app)


# ---------- URL 校验 ----------

def test_validate_url_ok() -> None:
    validate_public_url("https://api.example.com/v1/data")  # 不应抛异常


@pytest.mark.parametrize(
    "url",
    [
        "file:///etc/passwd",
        "ftp://example.com/x",
        "http://localhost:8000/x",
        "http://127.0.0.1/x",
        "http://192.168.1.1/x",
        "http://10.0.0.5/x",
        "",
    ],
)
def test_validate_url_reject(url: str) -> None:
    with pytest.raises(ValueError):
        validate_public_url(url)


# ---------- JSON 拍平 ----------

def test_extract_records_flat_list() -> None:
    payload = [{"a": 1, "b": "x"}, {"a": 2, "b": "y"}]
    assert _extract_records(payload) == payload


def test_extract_records_wrapped_key() -> None:
    payload = {"data": [{"a": 1}, {"a": 2}]}
    assert _extract_records(payload) == [{"a": 1}, {"a": 2}]


def test_extract_records_parallel_arrays() -> None:
    payload = {"hourly": {"time": ["t1", "t2"], "temperature_2m": [10.0, 11.0]}}
    rows = _extract_records(payload)
    assert rows == [
        {"time": "t1", "temperature_2m": 10.0},
        {"time": "t2", "temperature_2m": 11.0},
    ]


def test_extract_records_record_path() -> None:
    # World Bank 结构：[meta, rows]
    payload = [
        {"page": 1},
        [{"date": "2020", "value": 100.0}, {"date": "2021", "value": 110.0}],
    ]
    rows = _extract_records(payload, record_path="1")
    assert rows == [{"date": "2020", "value": 100.0}, {"date": "2021", "value": 110.0}]


def test_extract_records_record_path_parallel_arrays() -> None:
    # Open-Meteo：record_path 直接命中平行数组 dict，应拆成多行
    payload = {
        "latitude": 39.9,
        "hourly": {"time": ["t1", "t2"], "temperature_2m": [10.0, 11.0]},
    }
    rows = _extract_records(payload, record_path="hourly")
    assert rows == [
        {"time": "t1", "temperature_2m": 10.0},
        {"time": "t2", "temperature_2m": 11.0},
    ]


def test_extract_records_nested_flatten() -> None:
    payload = {"data": [{"indicator": {"id": "NY.GDP", "value": "GDP"}, "date": "2020", "value": 1.0}]}
    rows = _extract_records(payload)
    assert rows[0]["indicator"] == {"id": "NY.GDP", "value": "GDP"}


# ---------- mock 网络拉取 + 落库 ----------

class _FakeResponse:
    def __init__(self, payload: object) -> None:
        self._payload = payload

    def raise_for_status(self) -> None:
        pass

    def json(self) -> object:
        return self._payload


def _patch_fetch(payload: object):
    fake = _FakeResponse(payload)

    def _get(url, params=None):  # noqa: ANN001
        return fake

    manager = MagicMock()
    manager.__enter__.return_value.get.side_effect = _get
    return patch("app.services.dataset_service.httpx.Client", return_value=manager)


def test_import_url_basic() -> None:
    payload = [
        {"city": "北京", "sales": 100},
        {"city": "上海", "sales": 200},
    ]
    with _patch_fetch(payload):
        data = dataset_service.ingest_from_url(
            "https://api.example.com/v1/sales", name="测试源"
        )
    assert data["row_count"] == 2
    assert data["source"] == "api"
    types = {f["name"]: f["type"] for f in data["schema"]}
    assert types["city"] == "VARCHAR"
    assert types["sales"] == "BIGINT"


def test_import_url_max_rows_truncated() -> None:
    payload = [{"v": i} for i in range(20)]
    with _patch_fetch(payload):
        data = dataset_service.ingest_from_url(
            "https://api.example.com/v1/x", max_rows=5
        )
    assert data["row_count"] == 5


def test_import_url_empty_payload() -> None:
    with _patch_fetch({}):
        with pytest.raises(ValueError, match="未返回可解析"):
            dataset_service.ingest_from_url("https://api.example.com/v1/x")


def test_import_url_rejects_localhost() -> None:
    with pytest.raises(ValueError, match="本机"):
        dataset_service.ingest_from_url("http://127.0.0.1:8000/x")


# ---------- API 端点 ----------

def test_sources_endpoint() -> None:
    r = client.get("/api/dataset/sources")
    assert r.status_code == 200
    sources = r.json()["data"]
    assert len(sources) >= 2
    ids = {s["id"] for s in sources}
    assert "open-meteo" in ids
    assert "eastmoney-gdp" in ids


def test_import_url_endpoint_ok() -> None:
    payload = {"rows": [{"region": "华东", "profit": 10.5}]}
    with _patch_fetch(payload):
        r = client.post(
            "/api/dataset/import-url",
            json={"url": "https://api.example.com/v1/x", "name": "接口数据"},
        )
    assert r.status_code == 200
    data = r.json()["data"]
    assert data["row_count"] == 1
    assert data["source"] == "api"


def test_import_url_endpoint_bad_url() -> None:
    r = client.post(
        "/api/dataset/import-url",
        json={"url": "http://127.0.0.1:8000/x"},
    )
    assert r.status_code == 400
