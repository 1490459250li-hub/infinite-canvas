# -*- coding: utf-8 -*-
"""回归单测：聊天输入框对齐（仅基线，保留 wave-glow）& 非生图文本模型正常对话。"""

from __future__ import annotations

import json
import os
import re
import shutil
import sys
import tempfile
import threading
import types
import unittest
import urllib.error
import urllib.request
from unittest.mock import patch

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROTO = os.path.join(ROOT, "proto")
if PROTO not in sys.path:
    sys.path.insert(0, PROTO)

import server  # noqa: E402


class _FakeReqError(Exception):
    pass


class _FakeConnError(_FakeReqError):
    pass


class _FakeTimeoutError(_FakeReqError):
    pass


def _fake_requests_mod(post_fn):
    mod = types.SimpleNamespace(
        RequestException=_FakeReqError,
        ConnectionError=_FakeConnError,
        ConnectTimeout=_FakeTimeoutError,
        exceptions=types.SimpleNamespace(
            RequestException=_FakeReqError,
            ConnectionError=_FakeConnError,
            ConnectTimeout=_FakeTimeoutError,
        ),
        post=post_fn,
    )
    return mod


class _FakeResp:
    def __init__(self, status_code: int, payload, headers=None):
        self.status_code = status_code
        self.headers = dict(headers or {})
        if isinstance(payload, (dict, list)):
            self._json = payload
            self.text = json.dumps(payload, ensure_ascii=False)
        else:
            self._json = None
            self.text = str(payload)

    def json(self):
        if self._json is None:
            raise ValueError("not json")
        return self._json


class _AgentServerTestBase(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.mkdtemp(prefix="snc-v318-agent-")
        self._old_localapp = os.environ.get("LOCALAPPDATA")
        self._old_sn_key = os.environ.pop("SENSENOVA_API_KEY", None)
        os.environ["LOCALAPPDATA"] = self._tmp
        self._old_env_path = server._ENV_PATH
        server._ENV_PATH = None
        server._ENV_CACHE["sig"] = None
        server._ENV_CACHE["data"] = {}
        server._CATALOG.update({
            "at": 0.0, "image": [], "text": [], "raw": [], "error": "",
        })
        self._httpd = server.BridgeServer(("127.0.0.1", 0), server.Handler)
        self.port = self._httpd.server_port
        self.base = "http://127.0.0.1:%d" % self.port
        self._th = threading.Thread(target=self._httpd.serve_forever, daemon=True)
        self._th.start()

    def tearDown(self):
        self._httpd.shutdown()
        self._httpd.server_close()
        server._ENV_PATH = self._old_env_path
        server._ENV_CACHE["sig"] = None
        server._ENV_CACHE["data"] = {}
        server._CATALOG.update({
            "at": 0.0, "image": [], "text": [], "raw": [], "error": "",
        })
        if self._old_localapp is None:
            os.environ.pop("LOCALAPPDATA", None)
        else:
            os.environ["LOCALAPPDATA"] = self._old_localapp
        if self._old_sn_key is not None:
            os.environ["SENSENOVA_API_KEY"] = self._old_sn_key
        shutil.rmtree(self._tmp, ignore_errors=True)

    def _post(self, path, body):
        data = json.dumps(body).encode("utf-8")
        req = urllib.request.Request(
            self.base + path,
            data=data,
            method="POST",
            headers={"Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            raw = exc.read().decode("utf-8", "replace")
            try:
                return exc.code, json.loads(raw)
            except ValueError:
                return exc.code, {"raw": raw}


class TestNonImageChatModels(_AgentServerTestBase):
    def test_sensenova_text_models_have_explicit_vision_flags(self):
        items = {it["id"]: it for it in server._merged_provider_list("sensenova", "text")}
        self.assertIs(items["deepseek-v4-flash"].get("vision"), False)
        self.assertIs(items["deepseek-flash"].get("vision"), False)
        self.assertIs(items["glm-5.3"].get("vision"), False)
        self.assertIs(items["glm-5.2"].get("vision"), False)
        self.assertIs(items["kimi-k3"].get("vision"), False)
        self.assertIs(items["sensenova-6.8-flash"].get("vision"), True)

    def test_polish_image_rejected_recognizes_sensenova_failed_precondition(self):
        resp = _FakeResp(400, {
            "error": {
                "message": "The requested model is unavailable for this request.",
                "type": "failed_precondition_error",
                "code": "9",
            }
        })
        self.assertTrue(server.polish_image_rejected(resp))

    def test_chat_mode_plain_text_reply_and_strips_images_for_text_only_model(self):
        server.add_key("sensenova", "sk-sn-test-1234567890", "主Key")
        captured = []

        def fake_post(url, headers=None, data=None, json=None, timeout=None):
            body = json if json is not None else __import__("json").loads(data)
            captured.append((url, body))
            return _FakeResp(200, {
                "model": "deepseek-v4-flash",
                "choices": [{
                    "finish_reason": "stop",
                    "message": {
                        "role": "assistant",
                        "content": "<think>查一下今日农历和宜忌</think>今天公历适合规划与创作，宜整理灵感、忌急躁冒进。",
                    },
                }],
            })

        dummy_img = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/"
        with patch.object(server, "requests", _fake_requests_mod(fake_post)):
            st, res = self._post("/api/agent/plan", {
                "mode": "chat",
                "model": "sensenova:deepseek-v4-flash",
                "messages": [{"role": "user", "content": "帮我看看今天的黄历"}],
                "images": [dummy_img],
                "effort": "std",
            })

        self.assertEqual(st, 200)
        self.assertTrue(res.get("ok"), res)
        self.assertEqual(res["action"]["tool"], "reply")
        self.assertIn("今天公历适合规划与创作", res["action"]["args"]["text"])
        self.assertNotIn("<think>", res["action"]["args"]["text"])
        self.assertEqual(len(captured), 1)
        sent_msgs = captured[0][1]["messages"]
        # Pure text model must receive string user content, never image_url list
        self.assertIsInstance(sent_msgs[-1]["content"], str)
        self.assertEqual(sent_msgs[-1]["content"], "帮我看看今天的黄历")
        # Chat mode system prompt must NOT force JSON-only tool output
        self.assertNotIn("只输出一个 JSON 对象", sent_msgs[0]["content"])

    def test_plan_mode_tolerates_plain_text_reply_without_parse_error(self):
        server.add_key("sensenova", "sk-sn-test-1234567890", "主Key")

        def fake_post(url, headers=None, data=None, json=None, timeout=None):
            return _FakeResp(200, {
                "model": "sensenova-6.8-flash",
                "choices": [{
                    "finish_reason": "stop",
                    "message": {
                        "role": "assistant",
                        "content": "今日宜静心创作、梳理草图，忌过度熬夜。",
                    },
                }],
            })

        with patch.object(server, "requests", _fake_requests_mod(fake_post)):
            st, res = self._post("/api/agent/plan", {
                "mode": "plan",
                "model": "sensenova:sensenova-6.8-flash",
                "messages": [{"role": "user", "content": "帮我看看今天的黄历"}],
                "effort": "std",
            })

        self.assertEqual(st, 200)
        self.assertTrue(res.get("ok"), res)
        self.assertEqual(res["action"]["tool"], "reply")
        self.assertIn("今日宜静心创作", res["action"]["args"]["text"])

    def test_agent_chat_retries_on_connection_reset_10054(self):
        calls = {"n": 0}

        def fake_post(url, headers=None, data=None, json=None, timeout=None):
            calls["n"] += 1
            if calls["n"] == 1:
                raise _FakeConnError(
                    ("Connection aborted.", ConnectionResetError(10054, "远程主机强迫关闭了一个现有的连接。"))
                )
            return _FakeResp(200, {
                "model": "sensenova-6.8-flash",
                "choices": [{"finish_reason": "stop", "message": {"content": "重连后回复成功"}}],
            })

        with patch.object(server, "requests", _fake_requests_mod(fake_post)), \
             patch.object(server.time, "sleep", return_value=None):
            res = server.agent_chat(
                "sensenova", "sk-test", "sensenova-6.8-flash",
                "你是助手", "你好", chat_mode=True,
            )

        self.assertTrue(res.get("ok"), res)
        self.assertEqual(res["text"], "重连后回复成功")
        self.assertEqual(calls["n"], 2)

    def test_agent_chat_retries_once_on_429_rate_limit(self):
        calls = {"n": 0}

        def fake_post(url, headers=None, data=None, json=None, timeout=None):
            calls["n"] += 1
            if calls["n"] == 1:
                return _FakeResp(429, {
                    "error": {
                        "message": "Rate limit exceeded. Please retry later.",
                        "type": "quota_exceeded_error",
                        "code": "8",
                    }
                })
            return _FakeResp(200, {
                "model": "kimi-k3",
                "choices": [{"finish_reason": "stop", "message": {"content": "限流恢复后回复成功"}}],
            })

        with patch.object(server, "requests", _fake_requests_mod(fake_post)), \
             patch.object(server.time, "sleep", return_value=None):
            res = server.agent_chat(
                "sensenova", "sk-test", "kimi-k3",
                "你是助手", "你好", chat_mode=True,
            )

        self.assertTrue(res.get("ok"), res)
        self.assertEqual(res["text"], "限流恢复后回复成功")
        self.assertEqual(calls["n"], 2)

    def test_agent_chat_retries_text_only_when_image_triggers_failed_precondition(self):
        payloads = []

        def fake_post(url, headers=None, data=None, json=None, timeout=None):
            body = json if json is not None else __import__("json").loads(data)
            payloads.append(body)
            if isinstance(body["messages"][-1]["content"], list):
                return _FakeResp(400, {
                    "error": {
                        "message": "The requested model is unavailable for this request.",
                        "type": "failed_precondition_error",
                        "code": "9",
                    }
                })
            return _FakeResp(200, {
                "model": "deepseek-v4-flash",
                "choices": [{"finish_reason": "stop", "message": {"content": "纯文本兜底成功"}}],
            })

        dummy_img = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/"
        with patch.object(server, "requests", _fake_requests_mod(fake_post)):
            res = server.agent_chat(
                "sensenova", "sk-test", "deepseek-v4-flash",
                "你是助手", "你好", images=[dummy_img], chat_mode=True,
            )

        self.assertTrue(res.get("ok"), res)
        self.assertEqual(res["text"], "纯文本兜底成功")
        self.assertEqual(res["imagesUsed"], 0)
        self.assertEqual(len(payloads), 2)

    def test_agent_chat_retries_higher_max_tokens_when_reasoning_exhausts_budget(self):
        seen_max = []

        def fake_post(url, headers=None, data=None, json=None, timeout=None):
            body = json if json is not None else __import__("json").loads(data)
            seen_max.append(body["max_tokens"])
            if len(seen_max) == 1:
                return _FakeResp(200, {
                    "model": "glm-5.3",
                    "choices": [{
                        "finish_reason": "length",
                        "message": {"content": "", "reasoning_content": "思考中..."},
                    }],
                })
            return _FakeResp(200, {
                "model": "glm-5.3",
                "choices": [{
                    "finish_reason": "stop",
                    "message": {"content": "扩预算后的完整回答"},
                }],
            })

        with patch.object(server, "requests", _fake_requests_mod(fake_post)):
            res = server.agent_chat(
                "sensenova", "sk-test", "glm-5.3",
                "你是助手", "讲讲构图", chat_mode=True,
            )

        self.assertTrue(res.get("ok"), res)
        self.assertEqual(res["text"], "扩预算后的完整回答")
        self.assertEqual(len(seen_max), 2)
        self.assertGreater(seen_max[1], seen_max[0])

    def test_agent_chat_google_skips_thought_parts(self):
        def fake_post(url, headers=None, data=None, json=None, timeout=None):
            return _FakeResp(200, {
                "candidates": [{
                    "content": {
                        "parts": [
                            {"text": "internal thought", "thought": True},
                            {"text": "你好，这是正式回答。"},
                        ]
                    }
                }]
            })

        with patch.object(server, "requests", _fake_requests_mod(fake_post)):
            res = server.agent_chat(
                "google", "gk-test", "gemini-4-hydrogen",
                "你是助手", "你好", chat_mode=True,
            )

        self.assertTrue(res.get("ok"), res)
        self.assertEqual(res["text"], "你好，这是正式回答。")


class TestChatInputAlignmentCSS(unittest.TestCase):
    def test_single_line_pill_controls_share_exact_32px_height_and_preserve_wave_glow(self):
        with open(os.path.join(PROTO, "canvas.src.html"), encoding="utf-8") as fh:
            canvas_src = fh.read()
        with open(os.path.join(PROTO, "home", "shared", "ui", "layout-system.css"), encoding="utf-8") as fh:
            layout_css = fh.read()
        with open(os.path.join(PROTO, "home", "shared", "ui", "wave-glow.js"), encoding="utf-8") as fh:
            wg_js = fh.read()

        # wave-glow on .snc-ag-pill MUST remain preserved per user instruction
        self.assertIn("'.snc-ag-pill'", wg_js)

        # layout-system.css must NOT force min-height: 36px on .snc-ag-input
        m_lay = re.search(r"#snc\s+\.snc-ag-input\s*\{([^}]*)\}", layout_css)
        self.assertIsNotNone(m_lay)
        self.assertIn("min-height: 32px", m_lay.group(1))
        self.assertNotIn("min-height: 36px", m_lay.group(1))

        # canvas.src.html pill controls unified to 32px
        for cls in (r"\.snc-ag-plus", r"\.snc-ag-mid", r"\.snc-ag-mic", r"\.snc-ag-send"):
            m = re.search(r"#snc\s+" + cls + r"\s*\{([^}]*)\}", canvas_src)
            self.assertIsNotNone(m, f"missing {cls}")
            self.assertRegex(m.group(1), r"height\s*:\s*32px", f"{cls} must be 32px tall")

        m_in = re.search(r"#snc\s+\.snc-ag-input\s*\{([^}]*)\}", canvas_src)
        self.assertIsNotNone(m_in)
        self.assertRegex(m_in.group(1), r"min-height\s*:\s*32px")
        self.assertRegex(m_in.group(1), r"line-height\s*:\s*20px")
        self.assertRegex(m_in.group(1), r"padding\s*:\s*6px\s+4px")

    def test_two_row_glass_box_and_settings_position_b_wiring(self):
        with open(os.path.join(PROTO, "canvas.src.html"), encoding="utf-8") as fh:
            canvas_src = fh.read()
        with open(os.path.join(PROTO, "canvas.html"), encoding="utf-8") as fh:
            canvas_built = fh.read()
        with open(os.path.join(PROTO, "home", "shared", "ui", "ag-seasons.css"), encoding="utf-8") as fh:
            seasons_css = fh.read()
        with open(os.path.join(PROTO, "home", "shared", "ui", "ag-seasons.js"), encoding="utf-8") as fh:
            seasons_js = fh.read()

        # Built canvas.html must stay byte-identical to canvas.src.html
        self.assertEqual(canvas_src, canvas_built)

        # Two-Row Glass Box markup and stylesheet/script includes
        self.assertIn('/home/shared/ui/ag-seasons.css', canvas_src)
        self.assertIn('/home/shared/ui/ag-seasons.js', canvas_src)
        self.assertIn('class="snc-ag-input-row"', canvas_src)
        self.assertIn('class="snc-ag-bar"', canvas_src)
        self.assertIn('flex-direction: column', seasons_css)

        # Settings Position B: inside #sncAdvEffects, strictly after #sncSetWaveGlowGroup and before #sncMotionSw
        idx_adv = canvas_src.index('id="sncAdvEffects"')
        idx_wg = canvas_src.index('id="sncSetWaveGlowGroup"', idx_adv)
        idx_as = canvas_src.index('id="sncSetAgSeasonGroup"', idx_adv)
        idx_mo = canvas_src.index('id="sncMotionSw"', idx_adv)
        self.assertLess(idx_wg, idx_as)
        self.assertLess(idx_as, idx_mo)
        for opt in ("auto", "spring", "summer", "autumn", "winter", "off"):
            self.assertIn(f'data-set-agseason="{opt}"', canvas_src)

        # Persistence key and seamless borderless thinking hook
        self.assertIn('snc.agseason.v1', canvas_src)
        self.assertIn('snc.agseason.v1', seasons_js)
        self.assertIn('SNC_AG_SEASONS.setThinking', canvas_src)
        self.assertIn('drawSeamlessThinkingAura', seasons_js)


if __name__ == "__main__":
    unittest.main()
