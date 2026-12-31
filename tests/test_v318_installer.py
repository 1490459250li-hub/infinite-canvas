# -*- coding: utf-8 -*-
"""安装器 / 卸载器重设计 + InfiniteCanvas 数据目录迁移单测。"""

from __future__ import annotations

import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROTO = os.path.join(ROOT, "proto")
INSTALLER = os.path.join(ROOT, "installer")
for p in (PROTO, INSTALLER):
    if p not in sys.path:
        sys.path.insert(0, p)

import make_setup  # noqa: E402
import server  # noqa: E402
import setup_stub  # noqa: E402


class TestInfiniteCanvasDataDirMigration(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.mkdtemp(prefix="ic-datadir-")
        self._old_localapp = os.environ.get("LOCALAPPDATA")
        os.environ["LOCALAPPDATA"] = self._tmp

    def tearDown(self):
        if self._old_localapp is None:
            os.environ.pop("LOCALAPPDATA", None)
        else:
            os.environ["LOCALAPPDATA"] = self._old_localapp
        shutil.rmtree(self._tmp, ignore_errors=True)

    def test_fresh_machine_uses_infinite_canvas_dir_only(self):
        got = server.data_dir()
        self.assertEqual(got, os.path.join(self._tmp, "InfiniteCanvas"))
        self.assertTrue(os.path.isdir(got))
        self.assertFalse(os.path.exists(os.path.join(self._tmp, "SenseNovaCanvas")))

    def test_migrates_legacy_sensenova_dir_on_first_run(self):
        legacy = os.path.join(self._tmp, "SenseNovaCanvas")
        os.makedirs(os.path.join(legacy, "storage"), exist_ok=True)
        with open(os.path.join(legacy, ".env"), "w", encoding="utf-8") as fh:
            fh.write("SNC_KEY_OPENAI_1_ENC=legacy_secret\n")
        with open(os.path.join(legacy, "storage", "canvas.db"), "wb") as fh:
            fh.write(b"SQLITE_CANVAS_DATA")

        got = server.data_dir()
        self.assertEqual(got, os.path.join(self._tmp, "InfiniteCanvas"))
        self.assertTrue(os.path.isfile(os.path.join(got, ".env")))
        self.assertTrue(os.path.isfile(os.path.join(got, "storage", "canvas.db")))
        with open(os.path.join(got, ".env"), encoding="utf-8") as fh:
            self.assertIn("legacy_secret", fh.read())

    def test_merge_when_both_dirs_exist_never_overwrites_newer_files(self):
        legacy = os.path.join(self._tmp, "SenseNovaCanvas")
        target = os.path.join(self._tmp, "InfiniteCanvas")
        os.makedirs(os.path.join(legacy, "storage"), exist_ok=True)
        os.makedirs(target, exist_ok=True)

        with open(os.path.join(legacy, ".env"), "w", encoding="utf-8") as fh:
            fh.write("OLD_ENV\n")
        with open(os.path.join(legacy, "storage", "canvas.db"), "wb") as fh:
            fh.write(b"LEGACY_DB")
        with open(os.path.join(target, ".env"), "w", encoding="utf-8") as fh:
            fh.write("NEW_ENV\n")

        got = server.data_dir()
        self.assertEqual(got, target)
        with open(os.path.join(target, ".env"), encoding="utf-8") as fh:
            self.assertEqual(fh.read().strip(), "NEW_ENV")
        with open(os.path.join(target, "storage", "canvas.db"), "rb") as fh:
            self.assertEqual(fh.read(), b"LEGACY_DB")

    def test_update_and_setup_scripts_log_under_infinite_canvas(self):
        s_setup = server._setup_script(1234, r"C:\tmp\setup.exe", r"C:\app\无限画布.exe")
        s_zip = server._update_script(1234, r"C:\tmp\stage", r"C:\tmp\src", r"C:\app", r"C:\app\无限画布.exe")
        self.assertIn(r"InfiniteCanvas\update.log", s_setup)
        self.assertIn(r"InfiniteCanvas\update.log", s_zip)
        self.assertNotIn("SenseNovaCanvas", s_setup)
        self.assertNotIn("SenseNovaCanvas", s_zip)


class TestInstallerUiContract(unittest.TestCase):
    UI_PATH = os.path.join(INSTALLER, "ui.html")

    def _read_ui(self) -> str:
        with open(self.UI_PATH, encoding="utf-8") as fh:
            return fh.read()

    def test_ui_html_exists_and_is_completely_offline(self):
        self.assertTrue(os.path.isfile(self.UI_PATH), "installer/ui.html missing")
        html = self._read_ui()
        self.assertNotIn("https://", html)
        self.assertNotIn("http://", html)

    def test_ui_html_has_no_forbidden_copy(self):
        html = self._read_ui()
        forbidden = [
            "冰雾深海", "Frost", "曜石", "Obsidian",
            "昼", "宵", "SenseNova", "SNCSETUP",
            "本地优先", "AI 图像", "AI image", "零遥测", "Telemetry",
            "Real-ESRGAN", "VTracer", "Python", "Node.js",
        ]
        hits = [w for w in forbidden if w.lower() in html.lower()]
        self.assertEqual(hits, [], "Forbidden words found in installer/ui.html: %s" % hits)

    def test_ui_html_js_syntax_valid(self):
        html = self._read_ui()
        scripts = re.findall(r"<script>(.*?)</script>", html, re.S)
        self.assertEqual(len(scripts), 1)
        node = shutil.which("node")
        if not node:
            self.skipTest("node not installed")
        with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8", delete=False) as tf:
            tf.write(scripts[0])
            tmp_js = tf.name
        try:
            res = subprocess.run([node, "--check", tmp_js], capture_output=True, text=True)
            self.assertEqual(res.returncode, 0, res.stderr)
        finally:
            try:
                os.remove(tmp_js)
            except OSError:
                pass


class TestSetupStubInstallUninstall(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.mkdtemp(prefix="ic-stub-test-")
        self._old_env = {k: os.environ.get(k) for k in ("LOCALAPPDATA", "SNC_SETUP_NOSHORTCUT", "SNC_SETUP_NOREG")}
        os.environ["LOCALAPPDATA"] = os.path.join(self._tmp, "localapp")
        os.environ["SNC_SETUP_NOSHORTCUT"] = "1"
        os.environ["SNC_SETUP_NOREG"] = "1"
        os.makedirs(os.environ["LOCALAPPDATA"], exist_ok=True)

    def tearDown(self):
        for k, v in self._old_env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        shutil.rmtree(self._tmp, ignore_errors=True)

    def _make_fake_bundle(self, version: str = "3.18.0") -> tuple[str, bytes]:
        """构造一个带真实 SNCSETUP 尾标记的假安装包 exe，用于端到端测试安装与剥离卸载器。"""
        stub_bytes = b"MZ_FAKE_STUB_BINARY_" + (b"X" * 2048)
        zip_path = os.path.join(self._tmp, "payload.zip")
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("无限画布-v%s-win64/无限画布/无限画布.exe" % version, b"MZ_MAIN_APP")
            zf.writestr("无限画布-v%s-win64/无限画布/canvas.html" % version, b"<html>ok</html>")
            zf.writestr("无限画布-v%s-win64/无限画布/.env" % version, b"SHOULD_BE_SKIPPED=1")
            zf.writestr("无限画布-v%s-win64/无限画布/sub/data.bin" % version, b"1234567890")
        with open(zip_path, "rb") as fh:
            payload_bytes = fh.read()
        exe_path = os.path.join(self._tmp, "无限画布-Setup-%s.exe" % version)
        ver_raw = version.encode("ascii")[:15]
        tail = setup_stub.TAIL.pack(setup_stub.TAIL_MAGIC, ver_raw, len(stub_bytes), len(payload_bytes))
        with open(exe_path, "wb") as out:
            out.write(stub_bytes)
            out.write(payload_bytes)
            out.write(tail)
        return exe_path, stub_bytes

    def test_data_home_uses_infinite_canvas(self):
        self.assertEqual(
            setup_stub.data_home(),
            os.path.join(os.environ["LOCALAPPDATA"], "InfiniteCanvas"),
        )
        self.assertEqual(
            setup_stub.UNINSTALL_KEY,
            r"Software\Microsoft\Windows\CurrentVersion\Uninstall\InfiniteCanvas",
        )

    def test_write_standalone_uninstaller_strips_payload_exact_bytes(self):
        fake_exe, expected_stub = self._make_fake_bundle("3.18.0")
        target = os.path.join(self._tmp, "installed_app")
        os.makedirs(target, exist_ok=True)
        out_path = setup_stub.write_standalone_uninstaller(target, source_exe=fake_exe)
        self.assertEqual(out_path, os.path.join(target, setup_stub.UNINSTALL_EXE))
        self.assertTrue(os.path.isfile(out_path))
        with open(out_path, "rb") as fh:
            got = fh.read()
        self.assertEqual(got, expected_stub)
        self.assertNotIn(setup_stub.TAIL_MAGIC, got)

    def test_install_reports_progress_skips_env_and_migrates_legacy_data(self):
        fake_exe, _stub = self._make_fake_bundle("3.18.0")
        target = os.path.join(self._tmp, "app_dir")
        os.makedirs(target, exist_ok=True)
        # 放一份老的 .cmd 卸载脚本，安装后应被清理
        legacy_cmd = os.path.join(target, "卸载无限画布.cmd")
        with open(legacy_cmd, "w", encoding="utf-8") as fh:
            fh.write("@echo off\n")
        # 放一份旧版数据目录
        legacy_data = os.path.join(os.environ["LOCALAPPDATA"], "SenseNovaCanvas")
        os.makedirs(os.path.join(legacy_data, "storage"), exist_ok=True)
        with open(os.path.join(legacy_data, "storage", "canvas.db"), "wb") as fh:
            fh.write(b"OLD_CANVAS")

        events = []
        old_self = setup_stub._self_path
        setup_stub._self_path = lambda: fake_exe
        try:
            setup_stub.do_install(
                target,
                "3.18.0",
                progress=lambda pct, step, zh, en, done, total: events.append((pct, step, done, total)),
            )
        finally:
            setup_stub._self_path = old_self

        self.assertTrue(os.path.isfile(os.path.join(target, setup_stub.APP_EXE)))
        self.assertTrue(os.path.isfile(os.path.join(target, "canvas.html")))
        self.assertTrue(os.path.isfile(os.path.join(target, "sub", "data.bin")))
        self.assertFalse(os.path.exists(os.path.join(target, ".env")))
        self.assertTrue(os.path.isfile(os.path.join(target, setup_stub.UNINSTALL_EXE)))
        self.assertFalse(os.path.exists(legacy_cmd))
        # 老数据目录应迁移到 InfiniteCanvas
        migrated_db = os.path.join(setup_stub.data_home(), "storage", "canvas.db")
        self.assertTrue(os.path.isfile(migrated_db))
        # 进度回调应从低到 100 单调推进
        self.assertTrue(len(events) >= 4)
        self.assertEqual(events[-1][0], 100)

    def test_uninstall_preserves_user_data_by_default_and_removes_app_dir(self):
        target = os.path.join(self._tmp, "app_uninstall")
        os.makedirs(os.path.join(target, "sub"), exist_ok=True)
        with open(os.path.join(target, setup_stub.APP_EXE), "wb") as fh:
            fh.write(b"MZ")
        with open(os.path.join(target, setup_stub.UNINSTALL_EXE), "wb") as fh:
            fh.write(b"MZ")

        data_dir = setup_stub.data_home()
        os.makedirs(os.path.join(data_dir, "storage"), exist_ok=True)
        db = os.path.join(data_dir, "storage", "canvas.db")
        with open(db, "wb") as fh:
            fh.write(b"KEEP_ME")

        res = setup_stub.do_uninstall(target, remove_user_data=False)
        self.assertTrue(res["ok"])
        self.assertFalse(res["removedUserData"])
        self.assertFalse(os.path.exists(target))
        self.assertTrue(os.path.isfile(db))

    def test_uninstall_deep_clean_removes_user_data_when_confirmed(self):
        target = os.path.join(self._tmp, "app_uninstall_deep")
        os.makedirs(target, exist_ok=True)
        with open(os.path.join(target, setup_stub.APP_EXE), "wb") as fh:
            fh.write(b"MZ")

        data_dir = setup_stub.data_home()
        os.makedirs(os.path.join(data_dir, "storage"), exist_ok=True)
        with open(os.path.join(data_dir, "storage", "canvas.db"), "wb") as fh:
            fh.write(b"WIPE_ME")

        res = setup_stub.do_uninstall(target, remove_user_data=True)
        self.assertTrue(res["ok"])
        self.assertTrue(res["removedUserData"])
        self.assertFalse(os.path.exists(target))
        self.assertFalse(os.path.exists(data_dir))

    def test_uninstall_refuses_dangerous_or_non_app_directories(self):
        # 拒绝根目录或用户目录或不含程序标记的普通目录
        self.assertFalse(setup_stub.is_safe_uninstall_target(self._tmp))
        self.assertFalse(setup_stub.is_safe_uninstall_target(os.environ["LOCALAPPDATA"]))
        self.assertFalse(setup_stub.is_safe_uninstall_target(os.path.abspath(os.sep)))
        with self.assertRaises(RuntimeError):
            setup_stub.do_uninstall(self._tmp, remove_user_data=False)

    def test_make_setup_pyinstaller_cmd_bundles_ui_html_and_noupx(self):
        cmd = make_setup.stub_pyinstaller_cmd(
            out_dir=os.path.join(self._tmp, "build"),
            include_webview=True,
        )
        joined = " ".join(cmd)
        self.assertIn("--noupx", cmd)
        self.assertIn("ui.html", joined)
        self.assertIn("webview", joined)
        self.assertIn("webview.platforms.edgechromium", cmd)

    def test_installer_api_install_and_uninstall_worker_flow(self):
        import time
        fake_exe, _stub = self._make_fake_bundle("3.18.0")
        target = os.path.join(self._tmp, "api_app")

        old_self = setup_stub._self_path
        setup_stub._self_path = lambda: fake_exe
        try:
            api = setup_stub.InstallerApi("install", "3.18.0", target)
            init = api.get_init_state()
            self.assertEqual(init["mode"], "install")
            self.assertEqual(init["dataDir"], setup_stub.data_home())
            self.assertNotIn("SenseNova", init["dataDir"])

            res = api.start_install({"targetDir": target, "desktopShortcut": False, "startMenuShortcut": False})
            self.assertTrue(res["ok"])
            deadline = time.time() + 10.0
            snap = api.poll_progress()
            while snap["phase"] == "running" and time.time() < deadline:
                time.sleep(0.05)
                snap = api.poll_progress()
            self.assertEqual(snap["phase"], "done", snap)
            self.assertEqual(snap["percent"], 100)
            self.assertTrue(os.path.isfile(os.path.join(target, setup_stub.APP_EXE)))
            self.assertTrue(os.path.isfile(os.path.join(target, setup_stub.UNINSTALL_EXE)))

            # 走 InstallerApi 卸载（默认保留用户数据）
            uapi = setup_stub.InstallerApi("uninstall", "3.18.0", target)
            self.assertTrue(uapi.start_uninstall({"removeUserData": False})["ok"])
            deadline = time.time() + 10.0
            usnap = uapi.poll_progress()
            while usnap["phase"] == "running" and time.time() < deadline:
                time.sleep(0.05)
                usnap = uapi.poll_progress()
            self.assertEqual(usnap["phase"], "done", usnap)
            self.assertFalse(os.path.exists(target))
        finally:
            setup_stub._self_path = old_self

    def test_silent_cli_install_and_uninstall_roundtrip(self):
        fake_exe, _stub = self._make_fake_bundle("3.18.0")
        target = os.path.join(self._tmp, "cli_app")
        old_self = setup_stub._self_path
        setup_stub._self_path = lambda: fake_exe
        try:
            rc_inst = setup_stub.main(["/S", "/D=%s" % target])
            self.assertEqual(rc_inst, 0)
            self.assertTrue(os.path.isfile(os.path.join(target, setup_stub.APP_EXE)))
            self.assertTrue(os.path.isfile(os.path.join(target, setup_stub.UNINSTALL_EXE)))

            rc_un = setup_stub.main(["--uninstall", "/S", "--target=%s" % target])
            self.assertEqual(rc_un, 0)
            self.assertFalse(os.path.exists(target))
        finally:
            setup_stub._self_path = old_self

    def test_error_classification_and_release_notes_clean(self):
        self.assertEqual(setup_stub._classify_error(PermissionError("WinError 5 拒绝访问")), "permission")
        self.assertEqual(setup_stub._classify_error(RuntimeError("无限画布仍在运行")), "locked")
        self.assertEqual(setup_stub._classify_error(RuntimeError("other error")), "generic")
        zh, en = setup_stub.load_release_notes()
        self.assertTrue(len(zh) >= 1)
        self.assertTrue(len(en) >= 1)
        for line in zh + en:
            self.assertNotIn("SenseNovaCanvas", line)


if __name__ == "__main__":
    unittest.main()
