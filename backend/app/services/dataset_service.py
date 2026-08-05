"""数据集接入服务：编码探测 → 载入 DuckDB → 提取 Schema → 注册元数据。

数据来源支持两种：
1. 文件上传（CSV / XLSX / PARQUET）：`ingest_file`
2. 公开 API 数据源：`ingest_from_url`（拉取 JSON → 拍平 → 落库 → 缓存 CSV）
"""
from __future__ import annotations

import ipaddress
import re
import time
import uuid
from pathlib import Path
from urllib.parse import urlparse

import httpx
import pandas as pd

from ..config import get_settings
from ..core.duckdb_engine import engine

VALID_EXT = {".csv", ".xlsx", ".xls", ".parquet"}

# API 拉取相关限制
API_TIMEOUT_SECONDS = 25.0
API_MAX_ROWS = 100_000
API_DEFAULT_MAX_ROWS = 50_000

# 预设公开数据源（免费、无需 Key，贴合试题背景：行情/宏观/气象等）
PRESET_SOURCES = [
    {
        "id": "open-meteo",
        "name": "Open-Meteo 天气预报（气象）",
        "description": "全球任意坐标逐小时天气，免费无需 Key",
        "url": "https://api.open-meteo.com/v1/forecast",
        "params": {
            "latitude": "39.9042",
            "longitude": "116.4074",
            "hourly": "temperature_2m,relative_humidity_2m,wind_speed_10m",
            "forecast_days": "3",
            "timezone": "auto",
        },
        "record_path": "hourly",
        "sample_name": "北京天气-OpenMeteo",
    },
    {
        "id": "eastmoney-gdp",
        "name": "东方财富 · 中国 GDP（宏观经济）",
        "description": "中国季度 GDP 与同比增速，国内直连免费无需 Key",
        "url": "https://datacenter-web.eastmoney.com/api/data/v1/get",
        "params": {
            "reportName": "RPT_ECONOMY_GDP",
            "columns": "ALL",
            "pageNumber": "1",
            "pageSize": "100",
            "sortColumns": "REPORT_DATE",
            "sortTypes": "-1",
            "source": "WEB",
            "client": "WEB",
        },
        "record_path": "result.data",
        "sample_name": "中国GDP-东方财富",
    },
]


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


# ---------------------------------------------------------------------------
# 公开 API 数据源接入
# ---------------------------------------------------------------------------

def validate_public_url(url: str) -> None:
    """基本 SSRF 防护：仅允许公网 http/https，拒绝本机/内网地址。"""
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise ValueError("仅支持 http/https 协议的 API 地址")
    host = parsed.hostname or ""
    if host in ("localhost", "127.0.0.1", "::1"):
        raise ValueError("不允许访问本机地址")
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        pass  # 非 IP（域名）不做解析拦截，仅校验 scheme
    else:
        if ip.is_private or ip.is_loopback or ip.is_link_local:
            raise ValueError("不允许访问内网/本机地址")


def fetch_api_json(url: str, params: dict | None = None) -> object:
    """拉取公开 API 并解析 JSON。"""
    with httpx.Client(
        timeout=API_TIMEOUT_SECONDS,
        follow_redirects=True,
        headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AutoGraph/1.0"},
    ) as client:
        resp = client.get(url, params=params or {})
        resp.raise_for_status()
        return resp.json()


def _zip_dict_to_rows(data: dict) -> list[dict]:
    """将「平行数组」对象（如 {time:[...], temperature_2m:[...]}）按索引 zip 成行列表。"""
    lists = {k: v for k, v in data.items() if isinstance(v, list)}
    if not lists:
        return [data]
    longest = max(len(v) for v in lists.values())
    rows = []
    for i in range(longest):
        row = {k: (v[i] if i < len(v) else None) for k, v in lists.items()}
        # 保留非数组标量（如坐标、城市名）
        for k, v in data.items():
            if not isinstance(v, list):
                row.setdefault(k, v)
        rows.append(row)
    return rows


def _extract_records(payload: object, record_path: str | None = None) -> list[dict]:
    """从 JSON 响应中提取记录列表（启发式 + 可选 record_path 精确路径）。"""
    if record_path:
        cur = payload
        for part in record_path.split("."):
            if isinstance(cur, dict) and part in cur:
                cur = cur[part]
            elif isinstance(cur, list) and part.isdigit() and int(part) < len(cur):
                cur = cur[int(part)]
            else:
                return []
        payload = cur

    # list：优先取 dict 元素；否则递归查找内层 list（如 World Bank 的 [meta, rows]）
    if isinstance(payload, list):
        dicts = [x for x in payload if isinstance(x, dict)]
        if dicts:
            return dicts
        for item in payload:
            if isinstance(item, list):
                rec = _extract_records(item)
                if rec:
                    return rec
        return []
    # dict：常见包裹键 → 平行数组（当前字典）→ 内层平行数组对象
    if isinstance(payload, dict):
        for key in ("data", "results", "list", "items", "records", "rows", "values"):
            v = payload.get(key)
            if isinstance(v, list):
                rec = _extract_records(v)
                if rec:
                    return rec
        # 当前 dict 本身就是平行数组（如 Open-Meteo 的 hourly）
        if any(isinstance(v, list) and v for v in payload.values()):
            return _zip_dict_to_rows(payload)
        # 内层平行数组对象（如 {"hourly": {...}} 未指定 record_path 时）
        for v in payload.values():
            if isinstance(v, dict) and any(isinstance(x, list) and x for x in v.values()):
                return _zip_dict_to_rows(v)
        return [payload] if payload else []
    return []


def _clean_column_names(df: pd.DataFrame) -> pd.DataFrame:
    """列名清洗：嵌套键的点号等替换为下划线，并保证唯一。"""
    seen: set[str] = set()
    cleaned: list[str] = []
    for c in df.columns:
        base = re.sub(r"[^0-9A-Za-z_\u4e00-\u9fff]+", "_", str(c)).strip("_") or "col"
        name, i = base, 1
        while name in seen:
            name = f"{base}_{i}"
            i += 1
        seen.add(name)
        cleaned.append(name)
    df.columns = cleaned
    return df


def ingest_from_url(
    url: str,
    params: dict | None = None,
    name: str | None = None,
    max_rows: int = API_DEFAULT_MAX_ROWS,
    record_path: str | None = None,
) -> dict:
    """拉取公开 API 数据源 → 拍平 → 载入 DuckDB → 提取 Schema → 注册元数据。

    与 `ingest_file` 返回相同结构；另将数据缓存为 CSV 以支持删除清理与重启恢复。
    """
    validate_public_url(url)

    payload = fetch_api_json(url, params)
    records = _extract_records(payload, record_path)
    if not records:
        raise ValueError("API 未返回可解析的记录数据")

    df = _clean_column_names(pd.json_normalize(records))
    max_rows = max(1, min(int(max_rows), API_MAX_ROWS))
    if len(df) > max_rows:
        df = df.head(max_rows).copy()
    if df.empty or df.shape[1] == 0:
        raise ValueError("API 返回的数据为空")

    dataset_id = _safe_dataset_id()
    # 缓存为 CSV（utf-8-sig），支持删除清理与文件库模式重启恢复
    cache_path = get_settings().upload_dir / f"{dataset_id}.csv"
    df.to_csv(cache_path, index=False, encoding="utf-8-sig")

    try:
        conn = engine.conn
        conn.register("_tmp_df", df)
        conn.execute(f"CREATE TABLE {dataset_id} AS SELECT * FROM _tmp_df")
        conn.unregister("_tmp_df")
        row_count = len(df)
        schema = engine.extract_schema(dataset_id, row_count)
    except Exception:
        try:
            engine.conn.execute(f'DROP TABLE IF EXISTS "{dataset_id}"')
        except Exception:  # noqa: BLE001
            pass
        cache_path.unlink(missing_ok=True)
        raise

    meta = {
        "filename": name or f"api-{Path(urlparse(url).netloc).name or 'source'}",
        "source": "api",
        "source_url": url,
        "row_count": row_count,
        "column_count": len(schema),
        "schema": schema,
        "path": str(cache_path),
        "created_at": int(time.time()),
    }
    engine.register(dataset_id, meta)
    return {"dataset_id": dataset_id, **meta}
