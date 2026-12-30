# -*- coding: utf-8 -*-
"""v3.18.0 GitHub Releases 在线检测、URL/HTML/SHA-256 护栏与 staged.json 单测（P1-1）。"""

from __future__ import annotations

import hashlib
import http.server
import json
import os
import shutil
import sys
import tempfile
import threading
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROTO = os.path.join(ROOT, "proto")
INSTALLER = os.path.join(ROOT, "installer")
for p in (PROTO, INSTALLER):
    if p not in sys.path:
        sys.path.insert(0, p)

import server  # noqa: E402
import make_setup  # noqa: E402


class _MockReleaseServer:
    def __init__(self, routes: dict):
        self.routes = routes

        class H(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_GET(self_h):
                item = routes.get(self_h.path)
                if item is None:
                    self_h.send_response(404)
                    self_h.end_headers()
                    return
                code, ctype, body = item
                if isinstance(body, str):
                    body = body.encode("utf-8")
                self_h.send_response(code)
                self_h.send_header("Content-Type", ctype)
                self_h.send_header("Content-Length", str(len(body)))
                self_h.end_headers()
                self_h.wfile.write(body)

        self._httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
        self.port = self._httpd.server_port
        self.base = "http://127.0.0.1:%d" % self.port
        self._th = threading.Thread(target=self._httpd.serve_forever, daemon=True)
        self._th.start()

    def close(self):
        self._httpd.shutdown()
        self._httpd.server_close()


class TestOnlineUpdate(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.mkdtemp(prefix="snc-v318-upd-")
        self._old_localapp = os.environ.get("LOCALAPPDATA")
        self._old_upd_url = os.environ.pop("SNC_UPDATE_URL", None)
        self._old_api_url = os.environ.pop("SNC_UPDATE_API_URL", None)
        os.environ["LOCALAPPDATA"] = self._tmp
        self._old_manifest = server.UPDATE_MANIFEST
        self._old_upd_dir = server.UPDATE_DIR
        server.UPDATE_MANIFEST = os.path.join(self._tmp, "app_update.json")
        server.UPDATE_DIR = os.path.join(self._tmp, "SenseNovaCanvas", "update")
        if hasattr(server, "_REMOTE_UPDATE_CACHE"):
            server._REMOTE_UPDATE_CACHE["at"] = 0.0
            server._REMOTE_UPDATE_CACHE["data"] = None

    def tearDown(self):
        server.UPDATE_MANIFEST = self._old_manifest
        server.UPDATE_DIR = self._old_upd_dir
        if self._old_localapp is None:
            os.environ.pop("LOCALAPPDATA", None)
        else:
            os.environ["LOCALAPPDATA"] = self._old_localapp
        if self._old_upd_url is None:
            os.environ.pop("SNC_UPDATE_URL", None)
        else:
            os.environ["SNC_UPDATE_URL"] = self._old_upd_url
        if self._old_api_url is None:
            os.environ.pop("SNC_UPDATE_API_URL", None)
        else:
            os.environ["SNC_UPDATE_API_URL"] = self._old_api_url
        shutil.rmtree(self._tmp, ignore_errors=True)

    def test_local_newer_manifest_wins_without_network(self):
        with open(server.UPDATE_MANIFEST, "w", encoding="utf-8") as fh:
            json.dump({"latest": "9.9.9", "url": "local:releases/fake.exe", "notes": "local"}, fh)
        os.environ["SNC_UPDATE_URL"] = "http://127.0.0.1:1/should-not-hit.json"
        info = server.update_info(check_remote=True, force=True)
        self.assertTrue(info["hasUpdate"])
        self.assertEqual(info["latest"], "9.9.9")
        self.assertEqual(info["source"], "local")

    def test_remote_manifest_fetch_download_and_offline_staged_resolution(self):
        with open(server.UPDATE_MANIFEST, "w", encoding="utf-8") as fh:
            json.dump({"latest": server.APP_VERSION, "url": "", "notes": "current"}, fh)

        fake_exe = b"MZ" + b"SNC_FAKE_SETUP_PAYLOAD" * 200
        sha = hashlib.sha256(fake_exe).hexdigest()
        routes = {}
        srv = _MockReleaseServer(routes)
        try:
            routes["/Infinite-Canvas-Setup-9.8.0.exe"] = (200, "application/octet-stream", fake_exe)
            routes["/update.json"] = (200, "application/json", json.dumps({
                "latest": "9.8.0",
                "url": srv.base + "/Infinite-Canvas-Setup-9.8.0.exe",
                "sha256": sha,
                "size": len(fake_exe),
                "notes": "v9.8.0 online",
                "notesByLocale": {"zh-CN": "在线更新", "en-US": "Online update"},
            }))
            os.environ["SNC_UPDATE_URL"] = srv.base + "/update.json"

            info = server.update_info(check_remote=True, force=True)
            self.assertTrue(info["hasUpdate"])
            self.assertEqual(info["latest"], "9.8.0")
            self.assertEqual(info["sha256"], sha)
            self.assertEqual(info["source"], "remote")

            dl = server.update_download()
            self.assertTrue(dl["ok"], dl)
            self.assertEqual(dl["kind"], "setup")
            self.assertEqual(dl["version"], "9.8.0")
            self.assertTrue(os.path.isfile(dl["setup"]))
            staged_file = os.path.join(server.UPDATE_DIR, "staged.json")
            self.assertTrue(os.path.isfile(staged_file))
        finally:
            srv.close()

        # 断网后（Mock 服务已关）仍能从 staged.json 定位刚下载的 v9.8.0 安装包，而非回退到旧本地版本
        staged = server._resolve_staged_update()
        self.assertIsNotNone(staged)
        self.assertEqual(staged["version"], "9.8.0")
        self.assertEqual(staged["kind"], "setup")
        self.assertTrue(os.path.isfile(staged["setup"]))

    def test_validate_remote_update_url_and_html_and_sha_guards(self):
        ok, _ = server._validate_remote_update_url(
            "https://github.com/1490459250li-hub/infinite-canvas/releases/download/v3.18.0/Infinite-Canvas-Setup-3.18.0.exe"
        )
        self.assertTrue(ok)
        for bad in (
            "http://github.com/1490459250li-hub/infinite-canvas/releases/download/v3.18.0/x.exe",
            "https://evil.example.com/Infinite-Canvas-Setup-3.18.0.exe",
            "https://github.com/1490459250li-hub/infinite-canvas/releases/tag/v3.18.0",
        ):
            ok_b, _ = server._validate_remote_update_url(bad)
            self.assertFalse(ok_b, bad)

        # Mock 返回 text/html 应被拒绝
        routes = {}
        srv = _MockReleaseServer(routes)
        try:
            html_body = b"<html><body>GitHub Release HTML</body></html>"
            routes["/bad.exe"] = (200, "text/html; charset=utf-8", html_body)
            routes["/update.json"] = (200, "application/json", json.dumps({
                "latest": "9.9.1",
                "url": srv.base + "/bad.exe",
                "sha256": hashlib.sha256(html_body).hexdigest(),
            }))
            os.environ["SNC_UPDATE_URL"] = srv.base + "/update.json"
            dl = server.update_download()
            self.assertFalse(dl["ok"])

            # 缺 sha256 应被拒绝
            bin_body = b"MZ" + b"0" * 100
            routes["/good.exe"] = (200, "application/octet-stream", bin_body)
            routes["/update.json"] = (200, "application/json", json.dumps({
                "latest": "9.9.2",
                "url": srv.base + "/good.exe",
                "sha256": "",
            }))
            dl2 = server.update_download()
            self.assertFalse(dl2["ok"])
            self.assertEqual(dl2.get("code"), "sha")
        finally:
            srv.close()

    def test_github_api_fallback_parses_digest_and_body_sha256(self):
        sha1 = "a" * 64
        rel1 = {
            "tag_name": "v3.18.0",
            "body": "Release notes here",
            "assets": [
                {
                    "name": "Infinite-Canvas-Setup-3.18.0.exe",
                    "browser_download_url": "https://github.com/1490459250li-hub/infinite-canvas/releases/download/v3.18.0/Infinite-Canvas-Setup-3.18.0.exe",
                    "size": 76000000,
                    "digest": "sha256:" + sha1,
                }
            ],
        }
        p1 = server._parse_github_release(rel1)
        self.assertEqual(p1["latest"], "3.18.0")
        self.assertEqual(p1["sha256"], sha1)
        self.assertTrue(p1["url"].endswith(".exe"))

        sha2 = "b" * 64
        rel2 = {
            "tag_name": "v3.19.0",
            "body": "校验值:\nSHA-256: `" + sha2 + "`\n",
            "assets": [
                {
                    "name": "Infinite-Canvas-Setup-3.19.0.exe",
                    "browser_download_url": "https://github.com/1490459250li-hub/infinite-canvas/releases/download/v3.19.0/Infinite-Canvas-Setup-3.19.0.exe",
                    "size": 75000000,
                }
            ],
        }
        p2 = server._parse_github_release(rel2)
        self.assertEqual(p2["latest"], "3.19.0")
        self.assertEqual(p2["sha256"], sha2)

    def test_remote_offline_degrades_gracefully_with_remote_error(self):
        with open(server.UPDATE_MANIFEST, "w", encoding="utf-8") as fh:
            json.dump({"latest": server.APP_VERSION, "notes": "local ok"}, fh)
        os.environ["SNC_UPDATE_URL"] = "http://127.0.0.1:1/unreachable.json"
        os.environ["SNC_UPDATE_API_URL"] = "http://127.0.0.1:1/unreachable-api"
        info = server.update_info(check_remote=True, force=True)
        self.assertTrue(info["ok"])
        self.assertFalse(info["hasUpdate"])
        self.assertTrue(bool(info.get("remoteError")))

    def test_make_setup_writes_release_manifest_with_ascii_url_and_sha256(self):
        out_manifest = os.path.join(self._tmp, "update.json")
        fake_sha = "c" * 64
        res = make_setup.write_release_manifest(
            out_manifest, "3.18.0", fake_sha, 76543210,
            src_manifest=os.path.join(ROOT, "proto", "update.json"),
        )
        self.assertTrue(os.path.isfile(out_manifest))
        with open(out_manifest, encoding="utf-8") as fh:
            data = json.load(fh)
        self.assertEqual(data["latest"], "3.18.0")
        self.assertEqual(data["sha256"], fake_sha)
        self.assertEqual(data["size"], 76543210)
        self.assertEqual(
            data["url"],
            "https://github.com/1490459250li-hub/infinite-canvas/releases/download/v3.18.0/Infinite-Canvas-Setup-3.18.0.exe",
        )
        self.assertIn("zh-CN", data.get("notesByLocale") or {})
        self.assertEqual(res["latest"], "3.18.0")


if __name__ == "__main__":
    unittest.main()
