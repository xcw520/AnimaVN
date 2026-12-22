"""Authenticated local pipe to the DSH plugin that launched this process."""
import json
import os
from collections.abc import AsyncIterator
from dataclasses import asdict

import httpx

from app.llm.base import ChatMessage, LLMProvider, StreamChunk
from app.llm.errors import LLMError


def available() -> bool:
    return bool(os.getenv("ANIMAVN_DSH_PORT") and os.getenv("ANIMAVN_DSH_TOKEN"))


class DshProvider(LLMProvider):
    async def _events(self, payload: dict) -> AsyncIterator[dict]:
        if not available():
            raise LLMError("请从 DSH 打开 Galgame，或切换自定义 API")
        url = f"http://127.0.0.1:{int(os.environ['ANIMAVN_DSH_PORT'])}/"
        headers = {"Authorization": "Bearer " + os.environ["ANIMAVN_DSH_TOKEN"]}
        try:
            async with httpx.AsyncClient(trust_env=False, timeout=httpx.Timeout(300, connect=3)) as client:
                async with client.stream("POST", url, headers=headers, json=payload) as response:
                    response.raise_for_status()
                    async for line in response.aiter_lines():
                        event = json.loads(line)
                        if event.get("error"):
                            raise LLMError(event["error"], explained=True)
                        if event.get("done"):
                            return
                        yield event
        except (httpx.HTTPError, ValueError) as exc:
            raise LLMError("DSH 连接失败，请重新从 DSH 启动游戏或切换自定义 API", explained=True) from exc
        raise LLMError("DSH 输出中断，请重试")

    async def list_models(self) -> list[str]:
        return [event["model"] async for event in self._events({})]

    async def stream(self, messages: list[ChatMessage], model: str) -> AsyncIterator[StreamChunk]:
        async for event in self._events({"messages": [asdict(m) for m in messages]}):
            yield StreamChunk(text=event["text"])

    async def complete(self, messages: list[ChatMessage], model: str) -> str:
        return "".join([chunk.text async for chunk in self.stream(messages, model)])
