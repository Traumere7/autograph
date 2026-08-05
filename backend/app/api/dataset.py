"""数据集相关 API：上传（流式+大小限制）/ 列表 / 预览 / 数据行 / 删除 / API 数据源导入。"""
from __future__ import annotations

import asyncio
import uuid
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, UploadFile

from ..config import get_settings
from ..core.duckdb_engine import engine
from ..core.logging import logger
from ..models.schemas import ImportUrlRequest, UploadResponse
from ..services import dataset_service

router = APIRouter(prefix="/api/dataset", tags=["dataset"])


async def _ensure_suggestions(dataset_id: str) -> list[str]:
    """返回数据集查询示例：优先缓存，否则生成并写回注册表（含规则兜底）。"""
    meta = engine.get(dataset_id)
    if not meta:
        raise HTTPException(status_code=404, detail="数据集不存在")
    existing = meta.get("suggestions")
    if existing:
        return existing
    try:
        suggestions = await dataset_service.generate_query_suggestions(dataset_id)
    except Exception as e:  # noqa: BLE001 - 极端情况用规则兜底
        logger.exception("生成查询示例失败 dataset_id=%s", dataset_id)
        suggestions = dataset_service._rule_based_suggestions(meta.get("schema") or [])
        if not suggestions:
            raise HTTPException(status_code=500, detail=f"生成查询示例失败: {e}")
    meta["suggestions"] = suggestions
    engine.register(dataset_id, meta)
    return suggestions


@router.post("/upload", response_model=UploadResponse)
async def upload_dataset(file: UploadFile = File(...)):
    settings = get_settings()
    filename = file.filename or "upload.csv"
    ext = Path(filename).suffix.lower()
    if ext not in dataset_service.VALID_EXT:
        raise HTTPException(
            status_code=400, detail=f"不支持的格式: {ext}，仅支持 CSV / XLSX / PARQUET"
        )

    max_bytes = settings.max_upload_mb * 1024 * 1024
    tmp_path = settings.upload_dir / f"tmp_{uuid.uuid4().hex}{ext}"
    total = 0
    try:
        # 流式写入，避免大文件一次性读入内存
        with tmp_path.open("wb") as f:
            while chunk := await file.read(1024 * 1024):
                total += len(chunk)
                if total > max_bytes:
                    raise HTTPException(
                        status_code=413, detail=f"文件超过 {settings.max_upload_mb}MB 限制"
                    )
                f.write(chunk)
        if total == 0:
            raise HTTPException(status_code=400, detail="上传文件为空")
        data = dataset_service.ingest_file(filename, tmp_path)
        # 上传即预热查询示例（失败不阻塞上传，规则兜底保证有值）
        await _ensure_suggestions(data["dataset_id"])
        return UploadResponse(data={"dataset_id": data["dataset_id"], **data})
    except HTTPException:
        tmp_path.unlink(missing_ok=True)
        raise
    except ValueError as e:
        tmp_path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:  # noqa: BLE001
        tmp_path.unlink(missing_ok=True)
        logger.exception("上传失败 file=%s", filename)
        raise HTTPException(status_code=500, detail=f"数据导入失败: {e}")


@router.get("/list")
async def list_datasets():
    return {"code": 200, "data": engine.list_datasets()}


@router.get("/sources")
async def list_api_sources():
    """返回内置的公开 API 数据源预设（免费、无需 Key）。"""
    return {"code": 200, "data": dataset_service.PRESET_SOURCES}


@router.get("/suggestions/{dataset_id}")
async def get_suggestions(dataset_id: str):
    """获取该数据集的自然语言查询示例（AI 助手页一键示例，已缓存则秒回）。"""
    suggestions = await _ensure_suggestions(dataset_id)
    return {"code": 200, "data": suggestions}


@router.post("/import-url", response_model=UploadResponse)
async def import_url(req: ImportUrlRequest):
    """从公开 API 数据源导入数据集（后端拉取，绕开浏览器 CORS）。"""
    try:
        data = await asyncio.to_thread(
            dataset_service.ingest_from_url,
            req.url,
            req.params,
            req.name,
            req.max_rows,
            req.record_path,
        )
        # 导入即预热查询示例（失败不阻塞导入）
        await _ensure_suggestions(data["dataset_id"])
        return UploadResponse(data={"dataset_id": data["dataset_id"], **data})
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:  # noqa: BLE001
        logger.exception("API 数据源导入失败 url=%s", req.url)
        raise HTTPException(status_code=502, detail=f"API 数据源导入失败: {e}")


@router.delete("/{dataset_id}")
async def delete_dataset(dataset_id: str):
    meta = engine.remove(dataset_id)
    if not meta:
        raise HTTPException(status_code=404, detail="数据集不存在")
    return {"code": 200, "message": "Deleted", "data": {"dataset_id": dataset_id}}


@router.get("/preview/{dataset_id}")
async def preview_dataset(dataset_id: str, limit: int = 10):
    meta = engine.get(dataset_id)
    if not meta:
        raise HTTPException(status_code=404, detail="数据集不存在")
    cur = engine.conn.execute(f'SELECT * FROM "{dataset_id}" LIMIT ?', [min(limit, 100)])
    cols = [d[0] for d in cur.description]
    rows = [dict(zip(cols, r)) for r in cur.fetchall()]
    return {"code": 200, "data": {"schema": meta["schema"], "preview": rows}}


@router.get("/data/{dataset_id}")
async def get_dataset_rows(dataset_id: str, limit: int = 5000):
    """拉取数据集行数据（低代码构建器使用）。抽样上限 20000 行。"""
    meta = engine.get(dataset_id)
    if not meta:
        raise HTTPException(status_code=404, detail="数据集不存在")
    limit = max(1, min(limit, 20000))
    cur = engine.conn.execute(f'SELECT * FROM "{dataset_id}" LIMIT ?', [limit])
    cols = [d[0] for d in cur.description]
    rows = [dict(zip(cols, r)) for r in cur.fetchall()]
    return {"code": 200, "data": rows}
