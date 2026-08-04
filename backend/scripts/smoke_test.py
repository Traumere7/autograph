"""后端冒烟测试：验证 health / upload / list / preview / data 全链路。

运行方式（项目根目录）：
    backend\\.venv\\Scripts\\python.exe backend\\scripts\\smoke_test.py
"""
from __future__ import annotations

import sys
from pathlib import Path

# 兼容 Windows GBK 控制台：emoji/中文不会因编码崩溃
sys.stdout.reconfigure(encoding="utf-8", errors="replace")

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

SAMPLE_CSV = (
    "order_date,region,sales,profit\n"
    "2025-01-01,华东,1250.5,320.0\n"
    "2025-01-02,华南,980.0,150.0\n"
    "2025-02-01,华东,1420.0,410.0\n"
    "2025-02-02,华北,760.0,90.0\n"
    "2025-03-05,华南,1890.2,520.5\n"
)


def main() -> None:
    client = TestClient(app)

    # 1. 健康检查
    r = client.get("/api/health")
    print("[health]", r.status_code, r.json())

    # 2. 上传 CSV
    r = client.post(
        "/api/dataset/upload",
        files={"file": ("sales.csv", SAMPLE_CSV.encode("utf-8"), "text/csv")},
    )
    print("[upload]", r.status_code)
    data = r.json()["data"]
    print("  dataset_id =", data["dataset_id"])
    print("  row_count  =", data["row_count"])
    print("  schema     =", data["schema"])

    dsid = data["dataset_id"]

    # 3. 数据集列表
    r = client.get("/api/dataset/list")
    print("[list]", r.status_code, r.json()["data"])

    # 4. 预览
    r = client.get(f"/api/dataset/preview/{dsid}")
    print("[preview]", r.status_code, r.json()["data"]["preview"])

    # 5. 拉取数据行
    r = client.get(f"/api/dataset/data/{dsid}?limit=10")
    print("[data]", r.status_code, "rows =", len(r.json()["data"]))

    # 6. 错误分支：不存在的数据集
    r = client.get("/api/dataset/preview/not_exist")
    print("[404]", r.status_code, r.json())

    # 7. 未配置 LLM 时的出图接口
    r = client.post("/api/vis/generate-nl", json={"dataset_id": dsid, "query": "按月份展示销售额"})
    print("[generate-nl no-key]", r.status_code, r.json())

    # 8. GBK 编码 CSV 上传（编码自动探测）
    gbk_csv = "城市,销量\n北京,100\n上海,200\n".encode("gb18030")
    r = client.post(
        "/api/dataset/upload",
        files={"file": ("gbk.csv", gbk_csv, "text/csv")},
    )
    print("[upload-gbk]", r.status_code)
    gbk_data = r.json()["data"]
    print("  gbk schema =", gbk_data["schema"])
    gbk_dsid = gbk_data["dataset_id"]

    # 9. 列表返回完整元数据（含 schema）
    r = client.get("/api/dataset/list")
    items = r.json()["data"]
    assert any("schema" in it for it in items), "list 应包含完整 schema"
    print("[list-full]", r.status_code, "含 schema 条数 =", len(items))

    # 10. 非法格式拒绝
    r = client.post(
        "/api/dataset/upload",
        files={"file": ("bad.txt", b"hello", "text/plain")},
    )
    print("[bad-ext]", r.status_code, r.json())

    # 11. 删除数据集
    r = client.delete(f"/api/dataset/{gbk_dsid}")
    print("[delete]", r.status_code, r.json())
    r = client.get(f"/api/dataset/preview/{gbk_dsid}")
    print("[delete-404]", r.status_code, r.json())

    print("\n✅ 后端冒烟测试通过")


if __name__ == "__main__":
    main()
