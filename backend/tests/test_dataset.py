"""数据集相关单测：编码探测、上传、Schema 推断、删除。"""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app
from app.services.dataset_service import detect_encoding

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
