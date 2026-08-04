"""LLM 客户端封装：基于 openai SDK 对接任意 OpenAI 兼容接口（DeepSeek / GPT 等）。
配置变化（如修改 .env 的 LLM_API_KEY）时自动重建客户端，无需重启服务。
"""
from __future__ import annotations

import json
from typing import Any, AsyncGenerator

from openai import AsyncOpenAI

from ..config import get_settings


class LLMEngine:
    def __init__(self) -> None:
        self._client: AsyncOpenAI | None = None
        self._client_key: tuple[Any, ...] | None = None
        self._model = ""
        self._json_model = ""
        self._temperature = 0.2

    def _refresh(self) -> AsyncOpenAI:
        """按当前配置构建客户端；配置未变化时复用已有实例。"""
        s = get_settings()
        key = (s.llm_api_key, s.llm_base_url, s.llm_timeout)
        if self._client is None or key != self._client_key:
            self._client = AsyncOpenAI(
                api_key=s.llm_api_key or "EMPTY",
                base_url=s.llm_base_url,
                timeout=s.llm_timeout,
            )
            self._client_key = key
            self._model = s.llm_model
            self._json_model = s.llm_json_model
            self._temperature = s.llm_temperature
        return self._client

    @property
    def configured(self) -> bool:
        return bool(get_settings().llm_api_key)

    async def chat_text(self, system: str, user: str) -> str:
        """普通文本补全（用于 Text-to-SQL）。"""
        client = self._refresh()
        resp = await client.chat.completions.create(
            model=self._model,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            temperature=self._temperature,
        )
        return resp.choices[0].message.content or ""

    async def chat_text_stream(self, system: str, user: str) -> AsyncGenerator[str, None]:
        """流式文本补全：逐 token 产出内容增量（用于打字机效果）。"""
        client = self._refresh()
        stream = await client.chat.completions.create(
            model=self._model,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            temperature=self._temperature,
            stream=True,
        )
        async for chunk in stream:
            if not chunk.choices:
                continue
            delta = chunk.choices[0].delta.content
            if delta:
                yield delta

    async def chat_json_stream(self, system: str, user: str) -> AsyncGenerator[str, None]:
        """流式 JSON 输出：逐 token 产出（调用方自行累积解析）。"""
        client = self._refresh()
        stream = await client.chat.completions.create(
            model=self._json_model,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            response_format={"type": "json_object"},
            temperature=self._temperature,
            stream=True,
        )
        async for chunk in stream:
            if not chunk.choices:
                continue
            delta = chunk.choices[0].delta.content
            if delta:
                yield delta

    async def chat_json(self, system: str, user: str) -> dict[str, Any]:
        """强制 JSON 输出（用于 SQL-to-ECharts Option）。"""
        client = self._refresh()
        resp = await client.chat.completions.create(
            model=self._json_model,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            response_format={"type": "json_object"},
            temperature=self._temperature,
        )
        content = resp.choices[0].message.content or "{}"
        return json.loads(content)


llm = LLMEngine()
