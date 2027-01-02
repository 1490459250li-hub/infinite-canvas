# -*- coding: utf-8 -*-
"""v3.19.0 跨平台运行层（proto/platform_os.py + server.py 核心 OS 原语）单测。"""

from __future__ import annotations

import errno
import os
import shutil
import stat
import sys
import tempfile
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROTO = os.path.join(ROOT, "proto")
if PROTO not in sys.path:
    sys.path.insert(0, PROTO)

import platform_os  # noqa: E402
import server  # noqa: E402


class TestPlatformOsPrimitives(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.mkdtemp(prefix="ic-v319-plat-")
        self._old_localapp = os.environ.get("LOCALAPPDATA")
        self._old_env_path = server._ENV_PATH

    def tearDown(self):
        server._ENV_PATH = self._old_env_path
        server._ENV_CACHE["sig"] = None
        server._ENV_CACHE["data"] = {}
        if self._old_localapp is None:
            os.environ.pop("LOCALAPPDATA", None)
        else:
            os.environ["LOCALAPPDATA"] = self._old_localapp
        shutil.rmtree(self._tmp, ignore_errors=True)

    def test_platform_and_asset_key_matrix(self):
        self.assertEqual(platform_os.update_asset_key(plat="win", arch="x64"), "win-x64")
        self.assertEqual(platform_os.update_asset_key(plat="darwin", arch="arm64"), "darwin-arm64")
        self.assertEqual(platform_os.update_asset_key(plat="darwin", arch="x64"), "darwin-x64")
        self.assertEqual(
            platform_os.update_asset_key(plat="linux", arch="x64", install_kind="appimage"),
            "linux-x64",
        )
        self.assertEqual(
            platform_os.update_asset_key(plat="linux", arch="x64", install_kind="portable"),
            "linux-x64",
        )
        self.assertEqual(
            platform_os.update_asset_key(plat="linux", arch="x64", install_kind="deb"),
            "linux-x64-deb",
        )

        # linux_install_kind: APPIMAGE env var -> "appimage"
        self.assertEqual(
            platform_os.linux_install_kind(
                exe_path="/tmp/infinite-canvas",
                env={"APPIMAGE": "/home/user/Infinite-Canvas.AppImage"},
            ),
            "appimage",
        )

        # linux_install_kind: .deb-install marker next to binary -> "deb"
        deb_dir = os.path.join(self._tmp, "opt", "infinite-canvas")
        os.makedirs(deb_dir, exist_ok=True)
        marker = os.path.join(deb_dir, ".deb-install")
        with open(marker, "w", encoding="utf-8") as fh:
            fh.write("deb\n")
        fake_bin = os.path.join(deb_dir, "infinite-canvas")
        with open(fake_bin, "wb") as fh:
            fh.write(b"ELF")
        self.assertEqual(
            platform_os.linux_install_kind(exe_path=fake_bin, env={}),
            "deb",
        )

        # Canonical /opt/infinite-canvas path -> "deb"
        self.assertEqual(
            platform_os.linux_install_kind(
                exe_path="/opt/infinite-canvas/infinite-canvas",
                env={},
            ),
            "deb",
        )

        # Plain directory without APPIMAGE or .deb-install -> "portable"
        port_dir = os.path.join(self._tmp, "portable")
        os.makedirs(port_dir, exist_ok=True)
        self.assertEqual(
            platform_os.linux_install_kind(
                exe_path=os.path.join(port_dir, "infinite-canvas"),
                env={},
            ),
            "portable",
        )

        # arch_id normalization
        with mock.patch("platform.machine", return_value="aarch64"):
            self.assertEqual(platform_os.arch_id(), "arm64")
        with mock.patch("platform.machine", return_value="AMD64"):
            self.assertEqual(platform_os.arch_id(), "x64")

    def test_resolve_data_dir_per_os_and_non_destructive_migration(self):
        fake_home = os.path.join(self._tmp, "home")
        os.makedirs(fake_home, exist_ok=True)

        # macOS standard path: ~/Library/Application Support/InfiniteCanvas
        mac_dir = platform_os.resolve_data_dir(plat="darwin", env={}, home=fake_home)
        self.assertEqual(
            mac_dir,
            os.path.join(fake_home, "Library", "Application Support", "InfiniteCanvas"),
        )
        self.assertTrue(os.path.isdir(mac_dir))
        if os.name != "nt":
            self.assertEqual(stat.S_IMODE(os.stat(mac_dir).st_mode), 0o700)

        # Linux default path: ~/.local/share/InfiniteCanvas
        linux_dir = platform_os.resolve_data_dir(plat="linux", env={}, home=fake_home)
        self.assertEqual(
            linux_dir,
            os.path.join(fake_home, ".local", "share", "InfiniteCanvas"),
        )
        self.assertTrue(os.path.isdir(linux_dir))
        if os.name != "nt":
            self.assertEqual(stat.S_IMODE(os.stat(linux_dir).st_mode), 0o700)

        # Linux XDG_DATA_HOME override
        xdg_base = os.path.join(self._tmp, "xdg_data")
        xdg_dir = platform_os.resolve_data_dir(
            plat="linux",
            env={"XDG_DATA_HOME": xdg_base},
            home=fake_home,
        )
        self.assertEqual(xdg_dir, os.path.join(xdg_base, "InfiniteCanvas"))
        self.assertTrue(os.path.isdir(xdg_dir))
        if os.name != "nt":
            self.assertEqual(stat.S_IMODE(os.stat(xdg_dir).st_mode), 0o700)

        # Review Focus #2: legacy ~/InfiniteCanvas coexists with non-empty target
        mig_home = os.path.join(self._tmp, "mig_home")
        legacy_home_dir = os.path.join(mig_home, "InfiniteCanvas")
        target_linux_dir = os.path.join(mig_home, ".local", "share", "InfiniteCanvas")
        os.makedirs(os.path.join(legacy_home_dir, "sub"), exist_ok=True)
        os.makedirs(target_linux_dir, exist_ok=True)

        with open(os.path.join(legacy_home_dir, "old.txt"), "w", encoding="utf-8") as fh:
            fh.write("from-legacy")
        with open(os.path.join(legacy_home_dir, "sub", "nested.txt"), "w", encoding="utf-8") as fh:
            fh.write("nested-legacy")
        with open(os.path.join(legacy_home_dir, "newer.txt"), "w", encoding="utf-8") as fh:
            fh.write("stale-version")
        with open(os.path.join(target_linux_dir, "newer.txt"), "w", encoding="utf-8") as fh:
            fh.write("fresh-version")

        resolved = platform_os.resolve_data_dir(plat="linux", env={}, home=mig_home)
        self.assertEqual(resolved, target_linux_dir)
        with open(os.path.join(resolved, "old.txt"), encoding="utf-8") as fh:
            self.assertEqual(fh.read(), "from-legacy")
        with open(os.path.join(resolved, "sub", "nested.txt"), encoding="utf-8") as fh:
            self.assertEqual(fh.read(), "nested-legacy")
        with open(os.path.join(resolved, "newer.txt"), encoding="utf-8") as fh:
            self.assertEqual(fh.read(), "fresh-version")
        if os.name != "nt":
            self.assertEqual(stat.S_IMODE(os.stat(resolved).st_mode), 0o700)

    def test_oskey_roundtrip_wrong_machine_corrupt_key_and_permissions(self):
        ddir = os.path.join(self._tmp, "sec_data")
        os.makedirs(ddir, exist_ok=True)
        plain = "sk-oskey-roundtrip-密钥-1234567890"

        enc1 = platform_os.encrypt_oskey_secret(plain, ddir, machine_id="mach-A", uid=1000)
        enc2 = platform_os.encrypt_oskey_secret(plain, ddir, machine_id="mach-A", uid=1000)
        self.assertTrue(enc1.startswith(platform_os.OSKEY_PREFIX), enc1)
        self.assertNotEqual(enc1, enc2)
        self.assertEqual(
            platform_os.decrypt_oskey_secret(enc1, ddir, machine_id="mach-A", uid=1000),
            plain,
        )

        # .master.key must be 32 bytes with 0o600 permissions on POSIX
        key_path = os.path.join(ddir, ".master.key")
        self.assertTrue(os.path.isfile(key_path))
        with open(key_path, "rb") as fh:
            self.assertEqual(len(fh.read()), 32)
        if os.name != "nt":
            self.assertEqual(stat.S_IMODE(os.stat(key_path).st_mode), 0o600)

        # Wrong machine_id or wrong uid must return None
        self.assertIsNone(
            platform_os.decrypt_oskey_secret(enc1, ddir, machine_id="mach-B", uid=1000)
        )
        self.assertIsNone(
            platform_os.decrypt_oskey_secret(enc1, ddir, machine_id="mach-A", uid=1001)
        )

        # Malformed payloads must return None without raising
        self.assertIsNone(
            platform_os.decrypt_oskey_secret("oskey:v1:!!!bad-b64!!!", ddir, machine_id="mach-A", uid=1000)
        )
        self.assertIsNone(
            platform_os.decrypt_oskey_secret("oskey:v1:AAAA", ddir, machine_id="mach-A", uid=1000)
        )

        # Review Focus #1: truncated / corrupted .master.key -> decrypt returns None, encrypt refuses overwrite
        with open(key_path, "wb") as fh:
            fh.write(b"truncated-key")
        self.assertIsNone(
            platform_os.decrypt_oskey_secret(enc1, ddir, machine_id="mach-A", uid=1000)
        )
        with self.assertRaises(ValueError):
            platform_os.encrypt_oskey_secret(plain, ddir, machine_id="mach-A", uid=1000)
        with open(key_path, "rb") as fh:
            self.assertEqual(fh.read(), b"truncated-key")

        # Review Focus #1: deleted .master.key -> decrypt returns None without recreating file
        os.remove(key_path)
        self.assertIsNone(
            platform_os.decrypt_oskey_secret(enc1, ddir, machine_id="mach-A", uid=1000)
        )
        self.assertFalse(os.path.exists(key_path))

    @unittest.skipIf(os.name == "nt", "POSIX oskey:v1 migration test")
    def test_server_migrate_secrets_to_native_upgrades_legacy_and_preserves_valid(self):
        os.environ["LOCALAPPDATA"] = self._tmp
        server._ENV_PATH = None
        server._ENV_CACHE["sig"] = None
        server._ENV_CACHE["data"] = {}

        legacy_openai = server._encrypt_legacy_machine_secret("sk-openai-legacy-1234567890")
        already_oskey = server._encrypt_secret("sk-already-oskey-abcdef1234")
        corrupt_slot = "!!!corrupted-slot-data!!!"

        self.assertFalse(legacy_openai.startswith(platform_os.OSKEY_PREFIX))
        self.assertTrue(already_oskey.startswith(platform_os.OSKEY_PREFIX))

        server.env_write({
            "SNC_KEY_OPENAI_1_ENC": legacy_openai,
            "SNC_KEY_OPENAI_1_NAME": "OpenAI",
            "SNC_KEY_SENSENOVA_1_ENC": already_oskey,
            "SNC_KEY_GOOGLE_1_ENC": corrupt_slot,
            "SNC_ROUTE_TEXT2IMG": "openai:gpt-image-2",
        })

        migrated = server.migrate_secrets_to_native()
        self.assertEqual(migrated, 1)

        env = server.env_map()
        self.assertTrue(env["SNC_KEY_OPENAI_1_ENC"].startswith(platform_os.OSKEY_PREFIX))
        self.assertEqual(
            server._decrypt_secret(env["SNC_KEY_OPENAI_1_ENC"]),
            "sk-openai-legacy-1234567890",
        )
        self.assertEqual(env["SNC_KEY_SENSENOVA_1_ENC"], already_oskey)
        self.assertEqual(
            server._decrypt_secret(env["SNC_KEY_SENSENOVA_1_ENC"]),
            "sk-already-oskey-abcdef1234",
        )
        self.assertEqual(env["SNC_KEY_GOOGLE_1_ENC"], corrupt_slot)

        # .env permissions must be 0o600
        env_file = server.env_path()
        self.assertEqual(stat.S_IMODE(os.stat(env_file).st_mode), 0o600)

        # Idempotent on second call; DPAPI alias returns 0 on POSIX
        self.assertEqual(server.migrate_secrets_to_native(), 0)
        self.assertEqual(server.migrate_secrets_to_dpapi(), 0)

    def test_find_esrgan_binary_posix_and_models_dir(self):
        esrgan_dir = os.path.join(self._tmp, "esrgan")
        models_dir = os.path.join(esrgan_dir, "models")
        os.makedirs(models_dir, exist_ok=True)
        posix_bin = os.path.join(esrgan_dir, "realesrgan-ncnn-vulkan")
        win_bin = os.path.join(esrgan_dir, "realesrgan-ncnn-vulkan.exe")
        with open(posix_bin, "wb") as fh:
            fh.write(b"#!/bin/sh\n")
        with open(win_bin, "wb") as fh:
            fh.write(b"MZ")
        if os.name != "nt":
            os.chmod(posix_bin, 0o644)

        seen_names = []

        def fake_asset(rel):
            seen_names.append(rel)
            cand = os.path.join(self._tmp, rel)
            return cand if os.path.exists(cand) else ""

        with mock.patch.object(platform_os, "platform_id", return_value="linux"):
            exe, mdir = platform_os.find_esrgan_binary(fake_asset)
        self.assertEqual(exe, posix_bin)
        self.assertEqual(mdir, models_dir)
        self.assertTrue(any(n.endswith("realesrgan-ncnn-vulkan") for n in seen_names))
        if os.name != "nt":
            self.assertEqual(os.stat(posix_bin).st_mode & 0o111, 0o111)

        seen_names.clear()
        with mock.patch.object(platform_os, "platform_id", return_value="win"):
            wexe, wmdir = platform_os.find_esrgan_binary(fake_asset)
        self.assertEqual(wexe, win_bin)
        self.assertEqual(wmdir, models_dir)
        self.assertTrue(any(n.endswith("realesrgan-ncnn-vulkan.exe") for n in seen_names))

        # Missing binary returns ("", "")
        self.assertEqual(platform_os.find_esrgan_binary(lambda _rel: ""), ("", ""))

    def test_find_chromium_prefers_non_snap_and_flags_snap(self):
        # 1. /usr/bin/google-chrome wins over /snap/bin/chromium
        mapping_both = {
            "google-chrome": "/usr/bin/google-chrome",
            "chromium": "/snap/bin/chromium",
        }
        with mock.patch("shutil.which", side_effect=lambda name: mapping_both.get(name)), \
             mock.patch("os.path.realpath", side_effect=lambda p: p):
            exe, is_snap = platform_os.find_chromium_binary(plat="linux")
        self.assertEqual(exe, "/usr/bin/google-chrome")
        self.assertFalse(is_snap)

        # 2. Non-snap lower-priority binary still beats earlier Snap candidate
        mapping_snap_first = {
            "google-chrome": "/snap/bin/google-chrome",
            "chromium": "/usr/bin/chromium",
        }
        with mock.patch("shutil.which", side_effect=lambda name: mapping_snap_first.get(name)), \
             mock.patch("os.path.realpath", side_effect=lambda p: p):
            exe, is_snap = platform_os.find_chromium_binary(plat="linux")
        self.assertEqual(exe, "/usr/bin/chromium")
        self.assertFalse(is_snap)

        # 3. Only /snap/bin/chromium exists -> flagged is_snap=True
        mapping_snap_only = {"chromium": "/snap/bin/chromium"}
        with mock.patch("shutil.which", side_effect=lambda name: mapping_snap_only.get(name)), \
             mock.patch("os.path.realpath", side_effect=lambda p: p):
            exe, is_snap = platform_os.find_chromium_binary(plat="linux")
        self.assertEqual(exe, "/snap/bin/chromium")
        self.assertTrue(is_snap)

        # 4. Symlink resolving to /usr/bin/snap -> flagged is_snap=True
        mapping_snap_link = {"chromium-browser": "/usr/bin/chromium-browser"}
        with mock.patch("shutil.which", side_effect=lambda name: mapping_snap_link.get(name)), \
             mock.patch("os.path.realpath", return_value="/usr/bin/snap"):
            exe, is_snap = platform_os.find_chromium_binary(plat="linux")
        self.assertEqual(exe, "/usr/bin/chromium-browser")
        self.assertTrue(is_snap)

        # 5. No browser installed -> ("", False)
        with mock.patch("shutil.which", return_value=None):
            self.assertEqual(platform_os.find_chromium_binary(plat="linux"), ("", False))

    @unittest.skipIf(os.name == "nt", "POSIX save dialog fallback contract")
    def test_save_dialog_unavailable_returns_fallback_flag(self):
        with mock.patch.object(platform_os, "save_file_dialog", return_value=platform_os.DIALOG_UNAVAILABLE):
            self.assertIsNone(server._save_dialog("out.png", "png", "PNG"))
            old_native = server.NATIVE_DIALOG
            try:
                server.NATIVE_DIALOG = True
                res = server.save_export({"name": "out.png", "ext": "png", "b64": "AAAA"})
                self.assertFalse(res.get("ok"))
                self.assertTrue(res.get("fallback"))
            finally:
                server.NATIVE_DIALOG = old_native

    def test_run_esrgan_reports_bad_cpu_arch_enoexec(self):
        os.environ["LOCALAPPDATA"] = self._tmp
        fake_exe = os.path.join(self._tmp, "realesrgan-ncnn-vulkan")
        fake_models = os.path.join(self._tmp, "models")
        os.makedirs(fake_models, exist_ok=True)
        with open(fake_exe, "wb") as fh:
            fh.write(b"fake")

        data_url = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
        with mock.patch.object(platform_os, "find_esrgan_binary", return_value=(fake_exe, fake_models)), \
             mock.patch("subprocess.run", side_effect=OSError(errno.ENOEXEC, "Exec format error")) as run_mock:
            res = server.run_esrgan(data_url, 4)
        self.assertFalse(res.get("ok"))
        self.assertIn("架构", res.get("error", ""))
        called_cmd = run_mock.call_args[0][0]
        self.assertIn("-m", called_cmd)
        self.assertIn(fake_models, called_cmd)

    def test_posix_machine_id_darwin_linux_and_fallback(self):
        saved_cache = dict(platform_os._MACHINE_ID_CACHE)
        try:
            platform_os._MACHINE_ID_CACHE.clear()
            fake_proc = mock.Mock(
                returncode=0,
                stdout='    "IOPlatformUUID" = "11112222-3333-4444-5555-666677778888"\n',
            )
            with mock.patch("subprocess.run", return_value=fake_proc) as run_mock:
                mid1 = platform_os.posix_machine_id(plat="darwin")
                mid2 = platform_os.posix_machine_id(plat="darwin")
            self.assertEqual(mid1, "11112222-3333-4444-5555-666677778888")
            self.assertEqual(mid2, mid1)
            self.assertEqual(run_mock.call_count, 1)

            platform_os._MACHINE_ID_CACHE.clear()
            with mock.patch("pathlib.Path.read_text", side_effect=OSError("missing")), \
                 mock.patch("platform.node", return_value="fallback-node"):
                self.assertEqual(platform_os.posix_machine_id(plat="linux"), "fallback-node")
        finally:
            platform_os._MACHINE_ID_CACHE.clear()
            platform_os._MACHINE_ID_CACHE.update(saved_cache)


class TestCrossPlatformWindowShell(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.mkdtemp(prefix="ic-v319-shell-")
        self._old_win = dict(server._WIN)
        self._old_ping = server.LAST_PAGE_PING

    def tearDown(self):
        server._WIN.clear()
        server._WIN.update(self._old_win)
        server.LAST_PAGE_PING = self._old_ping
        shutil.rmtree(self._tmp, ignore_errors=True)

    def test_window_api_win_state_non_windows_returns_ok_and_frameless_false(self):
        server._WIN["frameless"] = False
        server._WIN["hwnd"] = 0
        api = server.WindowApi()
        with mock.patch.object(platform_os, "platform_id", return_value="darwin"), \
             mock.patch("os.name", "posix"):
            st = api.win_state()
        self.assertTrue(st["ok"])
        self.assertFalse(st["frameless"])
        self.assertEqual(st["platform"], "darwin")
        self.assertEqual(st["hwnd"], 0)
        self.assertFalse(st["maximized"])

    def test_build_chromium_app_cmd_isolates_native_and_avoids_dotdir_for_snap(self):
        ddir = os.path.join(self._tmp, "home", ".local", "share", "InfiniteCanvas")
        home = os.path.join(self._tmp, "home")
        os.makedirs(ddir, exist_ok=True)
        url = "http://127.0.0.1:8000/canvas.html"

        # 1. Native (non-Snap) Chromium uses isolated profile under data_dir
        cmd, isolated = server._build_chromium_app_cmd(
            "/usr/bin/google-chrome", url, False, ddir, home=home
        )
        self.assertTrue(isolated)
        self.assertIn("--app=" + url, cmd)
        self.assertIn("--class=infinite-canvas", cmd)
        self.assertIn("--user-data-dir=" + os.path.join(ddir, "chromium_app"), cmd)

        # 2. Snap Chromium with writable ~/snap/chromium/common uses non-hidden Snap path
        snap_common = os.path.join(home, "snap", "chromium", "common")
        os.makedirs(snap_common, exist_ok=True)
        snap_cmd, snap_iso = server._build_chromium_app_cmd(
            "/snap/bin/chromium", url, True, ddir, home=home
        )
        self.assertTrue(snap_iso)
        self.assertIn("--app=" + url, snap_cmd)
        self.assertFalse(any("/.local/" in a for a in snap_cmd), snap_cmd)
        self.assertIn("--user-data-dir=" + os.path.join(snap_common, "infinite-canvas"), snap_cmd)

        # 3. Snap Chromium without writable snap common dir omits --user-data-dir cleanly
        home_no_snap = os.path.join(self._tmp, "home_nosnap")
        os.makedirs(home_no_snap, exist_ok=True)
        snap_cmd2, snap_iso2 = server._build_chromium_app_cmd(
            "/snap/bin/chromium", url, True, ddir, home=home_no_snap
        )
        self.assertFalse(snap_iso2)
        self.assertIn("--app=" + url, snap_cmd2)
        self.assertFalse(any(a.startswith("--user-data-dir=") for a in snap_cmd2), snap_cmd2)

    def test_run_chromium_app_fast_exit_delegation_keeps_server_alive(self):
        import threading

        stop_evt = threading.Event()
        waited = {"entered": False}

        class _FastExitProc:
            pid = 42424

            def __init__(self):
                self._started = 0.0

            def poll(self):
                # Simulates Chromium delegating tab/window to existing instance and exiting rc=0 immediately
                return 0

            def wait(self, timeout=None):
                return 0

            def terminate(self):
                pass

        def fake_wait_forever(evt):
            waited["entered"] = True
            evt.wait(0.05)

        def fake_popen(_cmd, **_kw):
            server.LAST_PAGE_PING = 123456.0
            return _FastExitProc()

        server.LAST_PAGE_PING = 0.0
        with mock.patch.object(platform_os, "find_chromium_binary", return_value=("/snap/bin/chromium", True)), \
             mock.patch("subprocess.Popen", side_effect=fake_popen), \
             mock.patch.object(server, "_wait_until_shutdown", side_effect=lambda: fake_wait_forever(stop_evt)):
            ok = server.run_chromium_app("http://127.0.0.1:8000/canvas.html", wait_page=2.0)

        self.assertTrue(ok)
        self.assertTrue(waited["entered"], "fast-exit delegation must enter alive-wait loop instead of returning early")

    def test_default_frameless_and_linux_backend_resolution(self):
        self.assertTrue(server._default_frameless(classic_window=False, plat="win"))
        self.assertFalse(server._default_frameless(classic_window=True, plat="win"))
        self.assertFalse(server._default_frameless(classic_window=False, plat="darwin"))
        self.assertFalse(server._default_frameless(classic_window=False, plat="linux"))

        # Packaged Linux auto mode chooses chromium directly (skipping pywebview GTK)
        self.assertEqual(
            server._resolve_linux_backend(env_val="auto", packaged=True, gtk_ok=True),
            ["chromium", "browser"],
        )
        # Source Linux auto mode tries gtk first when gi+WebKit2 available, else chromium
        self.assertEqual(
            server._resolve_linux_backend(env_val="auto", packaged=False, gtk_ok=True),
            ["gtk", "chromium", "browser"],
        )
        self.assertEqual(
            server._resolve_linux_backend(env_val="auto", packaged=False, gtk_ok=False),
            ["chromium", "browser"],
        )
        # Explicit env overrides honored
        self.assertEqual(
            server._resolve_linux_backend(env_val="gtk", packaged=False, gtk_ok=True),
            ["gtk", "chromium", "browser"],
        )
        self.assertEqual(
            server._resolve_linux_backend(env_val="chromium", packaged=False, gtk_ok=True),
            ["chromium", "browser"],
        )
        self.assertEqual(
            server._resolve_linux_backend(env_val="browser", packaged=False, gtk_ok=True),
            ["browser"],
        )


if __name__ == "__main__":
    unittest.main()
