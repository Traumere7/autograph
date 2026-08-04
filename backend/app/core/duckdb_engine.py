"""DuckDB 分析引擎：全局唯一连接 + 数据集注册表（含磁盘持久化）。

- 每个上传的数据集在 DuckDB 中以 `dataset_id` 作为表名（后端生成的安全标识符）。
- 注册表持久化到 backend/data/registry.json：文件库模式下重启可自动恢复；
  内存库模式下启动时按实际存在的表过滤（内存库无表则注册表自然为空）。
"""
from __future__ import annotations

import json
import threading
from pathlib import Path

import duckdb

from ..config import get_settings

# DuckDB 数值类型 → 判定为 measure
_NUMERIC_TYPES = {
    "BIGINT", "INTEGER", "SMALLINT", "TINYINT", "HUGEINT", "UBIGINT",
    "DOUBLE", "FLOAT", "DECIMAL",
}


def _infer_role(dtype: str) -> str:
    return "measure" if dtype in _NUMERIC_TYPES else "dimension"


class DuckDBEngine:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._conn: duckdb.DuckDBPyConnection = duckdb.connect(get_settings().duckdb_path)
        # dataset_id -> 元数据（filename, row_count, schema, path, ...）
        self._datasets: dict[str, dict] = {}
        self._restore()

    # ---------- 连接与注册表 ----------
    @property
    def conn(self) -> duckdb.DuckDBPyConnection:
        return self._conn

    def _registry_path(self) -> Path:
        return get_settings().registry_file

    def _persist(self) -> None:
        """将注册表写入磁盘（供文件库模式重启恢复）。"""
        try:
            path = self._registry_path()
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(
                json.dumps(self._datasets, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
        except Exception:  # noqa: BLE001 - 持久化失败不阻塞主流程
            pass

    def _restore(self) -> None:
        """启动时从磁盘恢复注册表；仅保留连接中实际存在的表。"""
        try:
            raw = json.loads(self._registry_path().read_text(encoding="utf-8"))
        except (FileNotFoundError, json.JSONDecodeError):
            return
        if not isinstance(raw, dict):
            return
        existing = {
            r[0]
            for r in self._conn.execute(
                "SELECT table_name FROM information_schema.tables WHERE table_schema='main'"
            ).fetchall()
        }
        for dataset_id, meta in raw.items():
            if dataset_id in existing:
                meta = dict(meta)
                try:
                    meta["schema"] = self.extract_schema(dataset_id, meta.get("row_count", 0))
                except Exception:  # noqa: BLE001
                    continue
                self._datasets[dataset_id] = meta

    def register(self, dataset_id: str, meta: dict) -> None:
        with self._lock:
            self._datasets[dataset_id] = meta
        self._persist()

    def get(self, dataset_id: str) -> dict | None:
        return self._datasets.get(dataset_id)

    def list_datasets(self) -> list[dict]:
        """返回完整元数据（含 schema），供前端直接使用。"""
        with self._lock:
            return [{"dataset_id": k, **v} for k, v in self._datasets.items()]

    def remove(self, dataset_id: str) -> dict | None:
        """删除数据集：DROP 表 + 删除磁盘文件 + 移出注册表。"""
        with self._lock:
            meta = self._datasets.pop(dataset_id, None)
        if meta:
            try:
                self._conn.execute(f'DROP TABLE IF EXISTS "{dataset_id}"')
            except Exception:  # noqa: BLE001
                pass
            path = meta.get("path")
            if path:
                try:
                    Path(path).unlink(missing_ok=True)
                except Exception:  # noqa: BLE001
                    pass
            self._persist()
        return meta

    # ---------- Schema ----------
    def extract_schema(self, dataset_id: str, row_count: int) -> list[dict]:
        """读取 information_schema + 统计信息，生成标准 Schema。"""
        conn = self._conn
        cols = conn.execute(
            """
            SELECT column_name, data_type
            FROM information_schema.columns
            WHERE table_name = ?
            ORDER BY ordinal_position
            """,
            [dataset_id],
        ).fetchall()

        schema: list[dict] = []
        for name, dtype in cols:
            cardinality = conn.execute(
                f'SELECT COUNT(DISTINCT "{name}") FROM "{dataset_id}"'
            ).fetchone()[0]
            missing = conn.execute(
                f'SELECT COUNT(*) - COUNT("{name}") FROM "{dataset_id}"'
            ).fetchone()[0]
            schema.append(
                {
                    "name": name,
                    "type": dtype,
                    "role": _infer_role(dtype),
                    "missing": round(missing / max(row_count, 1), 4),
                    "cardinality": cardinality,
                }
            )
        return schema


engine = DuckDBEngine()
