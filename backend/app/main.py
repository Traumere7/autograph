"""AutoGraph 后端入口。"""
from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .api import dataset, vis
from .core.llm_engine import llm
from .core.logging import setup_logging

setup_logging()

app = FastAPI(title="AutoGraph API", version="0.1.0", description="动态多维数据探索与可视化构建器后端")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # 开发阶段放开；生产可收敛为前端域名
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(dataset.router)
app.include_router(vis.router)


@app.get("/api/health")
async def health():
    return {"status": "ok", "service": "autograph-backend", "llm_configured": llm.configured}
