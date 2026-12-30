# -*- coding: utf-8 -*-
"""v3.18.0 安全回归单测：P0-1 跨供应商密钥隔离 & /api/health 零外网请求 & API 守卫。"""

from __future__ import annotations

import http.client
import json
import os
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


class _ServerTestBase(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.mkdtemp(prefix="snc-v318-sec-")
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
        if self._old_localapp is None:
            os.environ.pop("LOCALAPPDATA", None)
        else:
            os.environ["LOCALAPPDATA"] = self._old_localapp
        if self._old_sn_key is not None:
            os.environ["SENSENOVA_API_KEY"] = self._old_sn_key
        shutil.rmtree(self._tmp, ignore_errors=True)

    def _req(self, path, method="GET", body=None, headers=None):
        hdrs = dict(headers or {})
        data = None
        if body is not None:
            data = json.dumps(body).encode("utf-8") if isinstance(body, dict) else body
            hdrs.setdefault("Content-Type", "application/json")
        req = urllib.request.Request(self.base + path, data=data, method=method, headers=hdrs)
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            raw = exc.read().decode("utf-8", "replace")
            try:
                return exc.code, json.loads(raw)
            except ValueError:
                return exc.code, {"raw": raw}


class TestP0KeyIsolation(_ServerTestBase):
    def test_sensenova_key_never_returns_third_party_key(self):
        server.add_key("openai", "sk-openai-third-party-1234567890", "主OpenAI")
        env = server.env_map()
        env["SNC_ROUTE_TEXT2IMG"] = "openai:gpt-image-2"
        server.env_write(env)
        self.assertEqual(server.sensenova_key(), "")
        self.assertEqual(server.primary_key(), "")

    def test_health_makes_zero_outbound_requests_with_third_party_only(self):
        server.add_key("openai", "sk-openai-secret-999999999999", "OpenAI")
        env = server.env_map()
        env["SNC_ROUTE_TEXT2IMG"] = "openai:gpt-image-2"
        server.env_write(env)

        def forbid_outbound(*args, **kwargs):
            raise AssertionError("forbidden outbound request: %r %r" % (args, kwargs))

        fake_req = types.SimpleNamespace(get=forbid_outbound, post=forbid_outbound)
        with patch.object(server, "requests", fake_req):
            code, data = self._req("/api/health")

        self.assertEqual(code, 200)
        self.assertTrue(data["ok"])
        self.assertTrue(data["keyPresent"])
        self.assertIn("openai", data["providersReady"])
        self.assertTrue(len(data["imageModels"]) >= 2)
        self.assertTrue(len(data["textModels"]) >= 1)

    def test_health_makes_zero_outbound_requests_even_with_sensenova_key(self):
        server.add_key("sensenova", "sk-sensenova-key-12345678901234", "SenseNova")
        server.add_key("google", "AIzaSyTestGoogleKey12345678901234", "Google")
        env = server.env_map()
        env["SNC_ROUTE_TEXT2IMG"] = "google:nb3"
        server.env_write(env)

        def forbid_outbound(*args, **kwargs):
            raise AssertionError("health must not perform network I/O: %r" % (args,))

        fake_req = types.SimpleNamespace(get=forbid_outbound, post=forbid_outbound)
        with patch.object(server, "requests", fake_req):
            code, data = self._req("/api/health")

        self.assertEqual(code, 200)
        self.assertTrue(data["ok"])
        self.assertIn("sensenova", data["providersReady"])
        self.assertIn("google", data["providersReady"])

    def test_models_and_verify_never_send_third_party_key_to_sensenova(self):
        server.add_key("openai", "sk-openai-only-secret-1234567890", "OpenAI")
        calls = []

        def spy_get(url, *args, **kwargs):
            calls.append((url, kwargs.get("headers") or {}))
            raise AssertionError("must not call %s with non-SenseNova key" % url)

        fake_req = types.SimpleNamespace(get=spy_get, post=spy_get)
        with patch.object(server, "requests", fake_req):
            code_m, data_m = self._req("/api/models")
            code_v, data_v = self._req("/api/verify", method="POST", body={})

        self.assertEqual(calls, [])
        self.assertEqual(code_m, 200)
        self.assertTrue(data_m["ok"])
        self.assertEqual(code_v, 200)
        self.assertFalse(data_v["ok"])
        self.assertEqual(data_v.get("code"), "missing")


class TestApiGuardAndLimits(_ServerTestBase):
    def _raw_http(self, method, path, headers=None, body=b"", include_host=True):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            conn.putrequest(method, path, skip_host=True)
            hdrs = dict(headers or {})
            if include_host and "Host" not in hdrs:
                hdrs["Host"] = "127.0.0.1:%d" % self.port
            if body:
                hdrs.setdefault("Content-Length", str(len(body)))
            for k, v in hdrs.items():
                conn.putheader(k, v)
            conn.endheaders()
            if body:
                conn.send(body)
            resp = conn.getresponse()
            raw = resp.read().decode("utf-8", "replace")
            resp_hdrs = {k.lower(): v for k, v in resp.getheaders()}
            try:
                data = json.loads(raw)
            except ValueError:
                data = {"raw": raw}
            return resp.status, data, resp_hdrs
        finally:
            conn.close()

    def test_rejects_dns_rebinding_host_header_on_get_and_post(self):
        code_g, _, _ = self._raw_http("GET", "/api/health",
                                      headers={"Host": "evil.example:%d" % self.port})
        self.assertEqual(code_g, 403)
        code_p, _, _ = self._raw_http(
            "POST", "/api/config/clear",
            headers={"Host": "evil.example:%d" % self.port, "Content-Type": "application/json"},
            body=b"{}",
        )
        self.assertEqual(code_p, 403)
        # userinfo 伪装与缺失 HTTP/1.1 Host 头也必须被拒
        code_ui, _, _ = self._raw_http("GET", "/api/health",
                                       headers={"Host": "evil.com@127.0.0.1:%d" % self.port})
        self.assertEqual(code_ui, 403)
        code_nohost, _, _ = self._raw_http("GET", "/api/health", include_host=False)
        self.assertEqual(code_nohost, 403)
        # 正常本机 Host 放行
        code_ok, data_ok, _ = self._raw_http("GET", "/api/health",
                                             headers={"Host": "localhost:%d" % self.port})
        self.assertEqual(code_ok, 200)
        self.assertTrue(data_ok["ok"])

    def test_rejects_cross_port_localhost_origin_on_get_and_post_and_kv_boot_xssi(self):
        other_port = self.port + 1 if self.port < 65000 else self.port - 1
        code_bad, _, _ = self._raw_http(
            "POST", "/api/verify",
            headers={
                "Origin": "http://127.0.0.1:%d" % other_port,
                "Content-Type": "application/json",
            },
            body=b"{}",
        )
        self.assertEqual(code_bad, 403)
        # userinfo Origin 必须拒绝
        code_ui_o, _, _ = self._raw_http(
            "POST", "/api/verify",
            headers={
                "Origin": "http://evil.com@127.0.0.1:%d" % self.port,
                "Content-Type": "application/json",
            },
            body=b"{}",
        )
        self.assertEqual(code_ui_o, 403)
        # GET /api/* 带跨端口 Origin 也必须返回 403
        code_get_bad, _, _ = self._raw_http(
            "GET", "/api/health",
            headers={"Origin": "http://127.0.0.1:%d" % other_port},
        )
        self.assertEqual(code_get_bad, 403)
        code_boards_bad, _, _ = self._raw_http(
            "GET", "/api/store/boards",
            headers={"Origin": "http://127.0.0.1:%d" % other_port},
        )
        self.assertEqual(code_boards_bad, 403)
        # /api/store/kv-boot.js 阻断跨站/跨端口 XSSI，同源返回 CORP 与 nosniff
        code_xssi1, _, _ = self._raw_http(
            "GET", "/api/store/kv-boot.js",
            headers={"Sec-Fetch-Site": "same-site"},
        )
        self.assertEqual(code_xssi1, 403)
        code_xssi2, _, _ = self._raw_http(
            "GET", "/api/store/kv-boot.js",
            headers={"Referer": "http://127.0.0.1:%d/evil.html" % other_port},
        )
        self.assertEqual(code_xssi2, 403)
        code_kv_ok, _, hdrs_kv = self._raw_http(
            "GET", "/api/store/kv-boot.js",
            headers={
                "Sec-Fetch-Site": "same-origin",
                "Referer": "http://127.0.0.1:%d/canvas.html" % self.port,
            },
        )
        self.assertEqual(code_kv_ok, 200)
        self.assertEqual(hdrs_kv.get("cross-origin-resource-policy"), "same-origin")
        self.assertEqual(hdrs_kv.get("x-content-type-options"), "nosniff")

        code_ok, _, _ = self._raw_http(
            "POST", "/api/verify",
            headers={
                "Origin": "http://127.0.0.1:%d" % self.port,
                "Content-Type": "application/json",
            },
            body=b"{}",
        )
        self.assertEqual(code_ok, 200)

    def test_save_zip_allows_up_to_256mb_limit(self):
        self.assertEqual(server._json_body_limit("/api/save-zip"), server.ESRGAN_BODY_LIMIT)
        self.assertEqual(server._json_body_limit("/api/generate"), server.MAX_BODY_BYTES)
        # 超过 256MB 返回 413
        code_over, _, _ = self._raw_http(
            "POST", "/api/save-zip",
            headers={
                "Content-Type": "application/json",
                "Content-Length": str(server.ESRGAN_BODY_LIMIT + 1024),
            },
        )
        self.assertEqual(code_over, 413)


if __name__ == "__main__":
    unittest.main()
