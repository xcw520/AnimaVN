"""Breeze Blue official API. Never send credentials to catalog preview URLs."""
from pathlib import Path
from urllib.parse import quote, urljoin

import httpx

from app.tts.base import ServerState, TTSError, VoiceSpec
from app.tts.http import make_tts_client

OFFICIAL = "https://api.breeze.blue/v1"


class BreezeEngine:
    def __init__(self, api_key: str, state: ServerState):
        self.api_key = api_key.strip()
        self.state = state

    async def _request(self, method: str, path: str, **kwargs) -> httpx.Response:
        if not self.api_key:
            raise TTSError(400, "请先在语音服务保存 Breeze Blue API Key")
        try:
            async with make_tts_client(OFFICIAL, timeout=90 if method == "POST" else 20) as client:
                res = await client.request(method, OFFICIAL + path, headers={"xi-api-key": self.api_key}, **kwargs)
        except (httpx.HTTPError, UnicodeError) as exc:
            raise TTSError(502, "无法连接 Breeze Blue，请检查网络和 API Key 格式") from exc
        if not res.is_success:
            msg = {
                401: "请检查 API Key", 403: "请检查 API Key 权限和套餐",
                402: "请检查可用额度", 404: "未找到音色或接口",
                422: "请检查音色、语言和台词", 429: "请检查额度或稍后重试",
            }.get(res.status_code, "请求失败")
            raise TTSError(502, f"Breeze Blue ({res.status_code}) {msg}")
        return res

    async def catalog(self, search="", lang="", page=1, size=20, source="all"):
        params = {"voice_type": source, "page": page, "page_size": size,
                  "sort": "trend" if source == "default" else "created_at_unix"}
        if search.strip():
            params["search"] = search.strip()
        if lang:
            params["language_code"] = lang
        res = await self._request("GET", "/voices", params=params)
        try:
            data = res.json()
            voices = []
            for item in data["voices"]:
                preview = urljoin(OFFICIAL + "/", item["preview_url"]) if item.get("preview_url") else ""
                voices.append({
                    "id": item["voice_id"], "name": item["name"],
                    "description": item.get("description") or "",
                    "preview": preview if preview.startswith("https://") else "",
                })
            # Breeze also returns fuzzy suggestions for exact name searches.
            if search.strip():
                voices.sort(key=lambda v: v["name"].casefold() != search.strip().casefold())
            return {"voices": voices, "more": bool(data.get("has_more"))}
        except (KeyError, TypeError, ValueError, AttributeError) as exc:
            raise TTSError(502, "Breeze Blue 音色列表格式异常") from exc

    async def ping(self):
        await self.catalog(size=1, source="default")

    def request_body(self, text: str, voice: VoiceSpec):
        lang = voice.text_lang.removeprefix("all_")
        return {"text": text, "language_code": lang, "voice_settings": {"speed": max(0.5, min(2, voice.speed))}}

    def cache_material(self, text: str, voice: VoiceSpec):
        return {"engine": "breeze", "voice_id": voice.params["voice"].strip(), **self.request_body(text, voice)}

    async def synthesize(self, text: str, voice: VoiceSpec):
        vid = voice.params["voice"].strip()
        if not vid or vid in (".", ".."):
            raise TTSError(400, "请填写 Breeze Blue 音色 ID")
        async with self.state.lock:
            res = await self._request("POST", "/text-to-speech/" + quote(vid, safe=""),
                                      params={"output_format": "mp3"}, json=self.request_body(text, voice))
        if not res.content or not res.headers.get("content-type", "").startswith(("audio/", "application/octet-stream")):
            raise TTSError(502, "Breeze Blue 没有返回音频")
        return res.content, "audio/mpeg"

    async def warmup(self, voice: VoiceSpec, force: bool):
        pass  # No billable warmup.

    async def reference_audio(self, path: str):
        raise TTSError(400, "请在 Breeze Blue 音色库试听")

    async def download(self, path: str, dest: Path):
        raise TTSError(400, "云端音色没有本地模型文件")
