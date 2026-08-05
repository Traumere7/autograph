"""pytest 路径配置：让测试可导入 backend 包。"""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))


@pytest.fixture(autouse=True)
def _fake_llm(monkeypatch: pytest.MonkeyPatch) -> None:
    """测试环境下把 LLM 固定为「已配置但调用即失败」：
    - 保证 vis 的 503 检查不触发（走 404/500 逻辑）；
    - 查询示例生成走规则模板；不产生真实网络调用，测试确定性。
    """
    from app.services import dataset_service

    monkeypatch.setattr(
        dataset_service.llm.__class__,
        "configured",
        property(lambda self: True),  # noqa: ARG005
    )

    async def _boom(*_args, **_kwargs):  # noqa: ANN002, ANN003
        raise RuntimeError("LLM disabled in tests")

    monkeypatch.setattr(dataset_service.llm, "chat_text", _boom)
    monkeypatch.setattr(dataset_service.llm, "chat_json", _boom)
    monkeypatch.setattr(dataset_service.llm, "chat_text_stream", _boom)
    monkeypatch.setattr(dataset_service.llm, "chat_json_stream", _boom)
