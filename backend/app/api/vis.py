"""可视化相关 API：自然语言出图。"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException

from ..core.llm_engine import llm
from ..models.schemas import NLGenerateRequest
from ..services import vis_service

router = APIRouter(prefix="/api/vis", tags=["vis"])


@router.post("/generate-nl")
async def generate_nl(req: NLGenerateRequest):
    if not llm.configured:
        raise HTTPException(
            status_code=503,
            detail="LLM API Key 未配置，请在 backend/.env 中设置 LLM_API_KEY",
        )
    try:
        data = await vis_service.generate_vis(req.dataset_id, req.query)
        return {"code": 200, "data": data}
    except KeyError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=f"图表生成失败: {e}")
