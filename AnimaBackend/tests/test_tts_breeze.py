import json
import unittest
from unittest.mock import patch

import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.api import tts, voices
from app.db import Base, get_db
from app.tts.registry import reset_engines


class BreezeTest(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
        Base.metadata.create_all(engine)
        self.addCleanup(engine.dispose)
        self.addCleanup(reset_engines)
        app = FastAPI()
        app.include_router(tts.router)
        app.include_router(voices.router)

        def sessions():
            with Session(engine) as db:
                yield db

        app.dependency_overrides[get_db] = sessions
        self.client = TestClient(app)
        self.calls = []

        def upstream(req):
            self.calls.append(req)
            self.assertEqual(req.url.host, "api.breeze.blue")
            self.assertEqual(req.headers["xi-api-key"], "secret")
            if req.url.path == "/v1/voices":
                return httpx.Response(200, json={"voices": [{"voice_id": "abc", "name": "A",
                                      "preview_url": "https://example.org/a.mp3"}], "has_more": True})
            self.assertEqual(req.url.path, "/v1/text-to-speech/abc")
            return httpx.Response(200, content=b"ID3audio", headers={"content-type": "audio/mpeg"})

        factory = patch("app.tts.breeze.make_tts_client",
                        lambda *a, **kw: httpx.AsyncClient(transport=httpx.MockTransport(upstream)))
        factory.start()
        self.addCleanup(factory.stop)
        res = self.client.post("/api/tts/connections", json={"name": "B", "api_type": "breeze",
                               "base_url": "https://example.org", "api_key": "secret"})
        self.assertNotIn("secret", res.text)
        self.conn = res.json()["id"]
        self.url = "/api/tts/connections/" + self.conn

    def test_catalog_and_playback(self):
        self.assertEqual(self.client.post(self.url + "/test").status_code, 200)
        result = self.client.get(self.url + "/catalog?lang=ja&page=2&search=test").json()
        self.assertEqual(result["voices"][0]["id"], "abc")
        self.assertEqual(self.calls[-1].url.params["language_code"], "ja")
        self.assertEqual(self.calls[-1].url.params["page"], "2")
        for lang in ("zh", "ja"):
            response = self.client.post("/api/voices", json={"name": lang, "connection_id": self.conn,
                                        "text_lang": lang, "params": {"voice": "abc"}})
            body = {"profile_id": response.json()["id"], "text": "hello"}
            for _ in range(2):
                audio = self.client.post("/api/tts/speak", json=body)
                self.assertEqual(audio.content, b"ID3audio")
            self.assertEqual(json.loads(self.calls[-1].content)["language_code"], lang)
        self.assertEqual(len(self.calls), 4)

    def test_voice_sources(self):
        for source in ("personal", "default", "all"):
            res = self.client.get(self.url + "/catalog", params={"source": source, "search": "克劳德"})
            self.assertEqual(res.status_code, 200)
            self.assertEqual(self.calls[-1].url.params["voice_type"], source)
            self.assertEqual(self.calls[-1].url.params["search"], "克劳德")
        self.assertEqual(self.client.get(self.url + "/catalog?source=invalid").status_code, 422)

    def test_switch_clears_secret(self):
        res = self.client.put(self.url, json={"api_type": "openai", "base_url": "https://example.org"})
        self.assertFalse(res.json()["has_api_key"])
