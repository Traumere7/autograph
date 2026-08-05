"""数据集相关单测：编码探测、上传、Schema 推断、删除、查询示例生成。"""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app
from app.services.dataset_service import _rule_based_suggestions, detect_encoding

client = TestClient(app)


def test_health() -> None:
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_detect_encoding() -> None:
    assert detect_encoding("你好".encode("utf-8")) == "utf-8"
    assert detect_encoding("你好".encode("gb18030")) == "gb18030"
    assert detect_encoding(b"\xef\xbb\xbfabc") == "utf-8-sig"


def test_upload_and_schema() -> None:
    csv = "city,sales\n北京,100\n上海,200\n"
    r = client.post(
        "/api/dataset/upload",
        files={"file": ("t.csv", csv.encode("utf-8"), "text/csv")},
    )
    assert r.status_code == 200
    data = r.json()["data"]
    assert data["row_count"] == 2
    types = {f["name"]: f["type"] for f in data["schema"]}
    assert types["city"] == "VARCHAR"
    assert types["sales"] == "BIGINT"
    roles = {f["name"]: f["role"] for f in data["schema"]}
    assert roles["city"] == "dimension"
    assert roles["sales"] == "measure"


def test_upload_gbk() -> None:
    csv = "城市,销量\n北京,100\n".encode("gb18030")
    r = client.post(
        "/api/dataset/upload",
        files={"file": ("gbk.csv", csv, "text/csv")},
    )
    assert r.status_code == 200
    schema = r.json()["data"]["schema"]
    assert schema[0]["name"] == "城市"


def test_upload_bad_ext() -> None:
    r = client.post(
        "/api/dataset/upload",
        files={"file": ("bad.txt", b"x", "text/plain")},
    )
    assert r.status_code == 400


def test_delete_dataset() -> None:
    csv = "a,b\n1,2\n"
    r = client.post("/api/dataset/upload", files={"file": ("d.csv", csv, "text/csv")})
    assert r.status_code == 200
    dsid = r.json()["data"]["dataset_id"]
    r = client.delete(f"/api/dataset/{dsid}")
    assert r.status_code == 200
    r = client.get(f"/api/dataset/preview/{dsid}")
    assert r.status_code == 404


def test_vis_no_dataset_404() -> None:
    r = client.post("/api/vis/generate-nl", json={"dataset_id": "nope", "query": "x"})
    assert r.status_code == 404


# ---------- 查询示例生成 ----------

def test_rule_suggestions_sales_like() -> None:
    """销售明细结构：应生成 趋势/对比/占比 三种示例。"""
    schema = [
        {"name": "order_date", "type": "DATE", "role": "dimension"},
        {"name": "region", "type": "VARCHAR", "role": "dimension"},
        {"name": "category", "type": "VARCHAR", "role": "dimension"},
        {"name": "sales", "type": "DOUBLE", "role": "measure"},
        {"name": "profit", "type": "DOUBLE", "role": "measure"},
    ]
    s = _rule_based_suggestions(schema)
    assert len(s) == 3
    assert "order_date" in s[0] and "sales" in s[0]  # 趋势
    assert "region" in s[1] and "sales" in s[1]  # 对比
    assert "category" in s[2] and "profit" in s[2]  # 占比


def test_rule_suggestions_gdp_like() -> None:
    """宏观季度数据：REPORT_DATE 作时间，TIME 作分类。"""
    schema = [
        {"name": "REPORT_DATE", "type": "VARCHAR", "role": "dimension"},
        {"name": "TIME", "type": "VARCHAR", "role": "dimension"},
        {"name": "DOMESTICL_PRODUCT_BASE", "type": "DOUBLE", "role": "measure"},
        {"name": "FIRST_PRODUCT_BASE", "type": "DOUBLE", "role": "measure"},
    ]
    s = _rule_based_suggestions(schema)
    assert len(s) == 3
    assert "REPORT_DATE" in s[0]
    assert "TIME" in s[1]


def test_rule_suggestions_weather_like() -> None:
    """仅时间维度 + 多个度量：趋势 + 双指标对比 + 分布。"""
    schema = [
        {"name": "time", "type": "VARCHAR", "role": "dimension"},
        {"name": "temperature_2m", "type": "DOUBLE", "role": "measure"},
        {"name": "relative_humidity_2m", "type": "DOUBLE", "role": "measure"},
    ]
    s = _rule_based_suggestions(schema)
    assert len(s) == 3
    assert "time" in s[0]


def test_rule_suggestions_numeric_only() -> None:
    schema = [{"name": "value", "type": "DOUBLE", "role": "measure"}]
    s = _rule_based_suggestions(schema)
    assert len(s) == 1
    assert "value" in s[0]


def test_rule_suggestions_empty() -> None:
    assert _rule_based_suggestions([]) == []


def test_suggestions_endpoint_cached() -> None:
    """上传后预热 + 接口读取缓存；规则路径（LLM 已被 conftest 禁用）。"""
    csv = "order_date,region,sales\n2025-01-01,华东,100\n2025-01-02,华南,200\n"
    r = client.post("/api/dataset/upload", files={"file": ("s.csv", csv.encode("utf-8"), "text/csv")})
    assert r.status_code == 200
    dsid = r.json()["data"]["dataset_id"]
    r2 = client.get(f"/api/dataset/suggestions/{dsid}")
    assert r2.status_code == 200
    suggestions = r2.json()["data"]
    assert len(suggestions) == 3
    assert all(isinstance(s, str) and s for s in suggestions)
    # 第二次读取走缓存，结果一致
    r3 = client.get(f"/api/dataset/suggestions/{dsid}")
    assert r3.json()["data"] == suggestions


def test_suggestions_endpoint_404() -> None:
    r = client.get("/api/dataset/suggestions/nope")
    assert r.status_code == 404
