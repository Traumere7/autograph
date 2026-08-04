"""数据集接入服务：编码探测 → 载入 DuckDB → 提取 Schema → 注册元数据。"""
from __future__ import annotations

import time
import uuid
from pathlib import Path

import pandas as pd

from ..core.duckdb_engine import engine

VALID_EXT = {".csv", ".xlsx", ".xls", ".parquet"}


def _safe_dataset_id() -> str:
    return "ds_" + uuid.uuid4().hex[:8]


def detect_encoding(data: bytes) -> str:
    """探测 CSV 编码：UTF-8-BOM / UTF-8 / GB18030（GBK 超集）。"""
    if data.startswith(b"\xef\xbb\xbf"):
        return "utf-8-sig"
    try:
        data.decode("utf-8")
        return "utf-8"
    except UnicodeDecodeError:
        return "gb18030"


def _load_into_duckdb(dataset_id: str, path: Path) -> int:
    """将文件载入 DuckDB，返回行数。表名 = dataset_id（后端生成，安全）。"""
    ext = path.suffix.lower()
    conn = engine.conn

    if ext == ".csv":
        head = path.read_bytes()[:8192]
        encoding = detect_encoding(head)
        if encoding == "utf-8":
            conn.execute(
                f"CREATE TABLE {dataset_id} AS SELECT * FROM read_csv_auto('{path.as_posix()}')\n"
            )
        else:
            # GBK 等非 UTF-8 编码：pandas 读取（自动探测分隔符）后注册进 DuckDB
            df = pd.read_csv(path, encoding=encoding, sep=None, engine="python")
            conn.register("_tmp_df", df)
            conn.execute(f"CREATE TABLE {dataset_id} AS SELECT * FROM _tmp_df")
            conn.unregister("_tmp_df")
    elif ext in (".xlsx", ".xls"):
        df = pd.read_excel(path)
        conn.register("_tmp_df", df)
        conn.execute(f"CREATE TABLE {dataset_id} AS SELECT * FROM _tmp_df")
        conn.unregister("_tmp_df")
    elif ext == ".parquet":
        conn.execute(
            f"CREATE TABLE {dataset_id} AS SELECT * FROM read_parquet('{path.as_posix()}')\n"
        )
    else:  # pragma: no cover - 已由调用方校验
        raise ValueError(f"不支持的格式: {ext}")

    return conn.execute(f"SELECT COUNT(*) FROM {dataset_id}").fetchone()[0]


def ingest_file(original_filename: str, saved_path: Path) -> dict:
    """处理已落盘的上传文件：校验 → 改名 → 载入 DuckDB → 提取 Schema → 注册元数据。"""
    ext = Path(original_filename).suffix.lower()
    if ext not in VALID_EXT:
        raise ValueError(f"不支持的格式: {ext}，仅支持 CSV / XLSX / PARQUET")

    dataset_id = _safe_dataset_id()
    final_path = saved_path.with_name(f"{dataset_id}{ext}")
    if final_path != saved_path:
        saved_path.rename(final_path)

    try:
        row_count = _load_into_duckdb(dataset_id, final_path)
        schema = engine.extract_schema(dataset_id, row_count)
    except Exception:
        # 载入失败时清理残留表与文件
        try:
            engine.conn.execute(f'DROP TABLE IF EXISTS "{dataset_id}"')
        except Exception:  # noqa: BLE001
            pass
        final_path.unlink(missing_ok=True)
        raise

    meta = {
        "filename": original_filename,
        "row_count": row_count,
        "column_count": len(schema),
        "schema": schema,
        "path": str(final_path),
        "created_at": int(time.time()),
    }
    engine.register(dataset_id, meta)
    return {"dataset_id": dataset_id, **meta}
