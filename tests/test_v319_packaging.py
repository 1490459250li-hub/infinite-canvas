# -*- coding: utf-8 -*-
"""v3.19.0 跨平台打包清单、包体校验与 5 端 update.json 合并工具单测。"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / "tools"
if str(TOOLS) not in sys.path:
    sys.path.insert(0, str(TOOLS))

import bundle_manifest  # noqa: E402
import check_bundle  # noqa: E402
import merge_update_manifest  # noqa: E402


class TestPackaging(unittest.TestCase):
    def setUp(self):
        self._tmp = Path(tempfile.mkdtemp(prefix="ic-v319-pkg-"))

    def tearDown(self):
        shutil.rmtree(self._tmp, ignore_errors=True)

    def _make_valid_bundle(self, root_dir: Path, plat: str = "linux") -> Path:
        app_ver = bundle_manifest.read_app_version(ROOT)
        for rel in bundle_manifest.REQUIRED_BUNDLE_FILES:
            p = root_dir / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            if rel == "canvas.html":
                p.write_text("<html><script>function applyPackLang(){}</script></html>", encoding="utf-8")
            elif rel == "LICENSE":
                p.write_text("MITNC-1.0 License (excluding Anthropic PBC)\n", encoding="utf-8")
            elif rel == "update.json":
                p.write_text(json.dumps({"latest": app_ver}), encoding="utf-8")
            else:
                p.write_text("ok", encoding="utf-8")
        # esrgan binary + models
        esrgan_name = "realesrgan-ncnn-vulkan.exe" if plat == "win" else "realesrgan-ncnn-vulkan"
        esrgan_bin = root_dir / "esrgan" / esrgan_name
        esrgan_bin.parent.mkdir(parents=True, exist_ok=True)
        esrgan_bin.write_bytes(b"ELF_OR_PE")
        if plat != "win" and os.name != "nt":
            os.chmod(esrgan_bin, 0o755)
        models = root_dir / "esrgan" / "models"
        models.mkdir(parents=True, exist_ok=True)
        (models / "realesrgan-x4plus.bin").write_bytes(b"BIN")
        (models / "realesrgan-x4plus.param").write_text("PARAM", encoding="utf-8")
        return root_dir

    def test_bundle_manifest_has_required_assets_and_pinned_hashes(self):
        self.assertIn("canvas.html", bundle_manifest.COMMON_DATA_FILES)
        self.assertIn("esrgan/models/realesrgan-x4plus.bin", bundle_manifest.COMMON_DATA_FILES)
        self.assertIn("esrgan/models/realesrgan-x4plus.param", bundle_manifest.COMMON_DATA_FILES)
        self.assertIn("home/shared/ui/ag-seasons.css", bundle_manifest.REQUIRED_BUNDLE_FILES)
        self.assertIn("home/shared/ui/ag-seasons.js", bundle_manifest.REQUIRED_BUNDLE_FILES)
        self.assertIn("home", bundle_manifest.COMMON_DATA_DIRS)
        self.assertIn("art", bundle_manifest.COMMON_DATA_DIRS)

        expected_hashes = {
            "esrgan-macos": "e0ad05580abfeb25f8d8fb55aaf7bedf552c375b5b4d9bd3c8d59764d2cc333a",
            "esrgan-linux": "e5aa6eb131234b87c0c51f82b89390f5e3e642b7b70f2b9bbe95b6a285a40c96",
            "appimagetool-x86_64": "ed4ce84f0d9caff66f50bcca6ff6f35aae54ce8135408b3fa33abfc3cb384eb0",
        }
        for key, want_sha in expected_hashes.items():
            entry = bundle_manifest.UPSTREAM_ARCHIVES[key]
            self.assertTrue(entry["url"].startswith("https://github.com/"), entry)
            self.assertEqual(entry["sha256"], want_sha)
            self.assertRegex(entry["sha256"], r"^[0-9a-f]{64}$")

    def test_check_bundle_passes_valid_tree_and_catches_drift(self):
        # 1. Valid bundle passes
        good = self._make_valid_bundle(self._tmp / "good_linux", plat="linux")
        res = check_bundle.verify_bundle_dir(good, ROOT, "linux", require_esrgan=True)
        self.assertTrue(res["ok"])
        self.assertEqual(res["version"], bundle_manifest.read_app_version(ROOT))

        # 2a. Missing home/shared/ui/ag-seasons.js fails
        bad_missing = self._make_valid_bundle(self._tmp / "bad_missing", plat="linux")
        (bad_missing / "home" / "shared" / "ui" / "ag-seasons.js").unlink()
        with self.assertRaises(ValueError) as cm:
            check_bundle.verify_bundle_dir(bad_missing, ROOT, "linux")
        self.assertIn("ag-seasons.js", str(cm.exception))

        # 2b. Forbidden home/tiangong/x.js fails
        bad_forbid = self._make_valid_bundle(self._tmp / "bad_forbid", plat="linux")
        tfile = bad_forbid / "home" / "tiangong" / "x.js"
        tfile.parent.mkdir(parents=True, exist_ok=True)
        tfile.write_text("legacy", encoding="utf-8")
        with self.assertRaises(ValueError) as cm:
            check_bundle.verify_bundle_dir(bad_forbid, ROOT, "linux")
        self.assertIn("tiangong", str(cm.exception))

        # 2c. Minified/obfuscated canvas.html missing applyPackLang fails
        bad_canvas = self._make_valid_bundle(self._tmp / "bad_canvas", plat="linux")
        (bad_canvas / "canvas.html").write_text("<html><script>var _0x1=1;</script></html>", encoding="utf-8")
        with self.assertRaises(ValueError) as cm:
            check_bundle.verify_bundle_dir(bad_canvas, ROOT, "linux")
        self.assertIn("applyPackLang", str(cm.exception))

        # 2d. LICENSE missing MITNC-1.0 fails
        bad_lic = self._make_valid_bundle(self._tmp / "bad_lic", plat="linux")
        (bad_lic / "LICENSE").write_text("Proprietary license\n", encoding="utf-8")
        with self.assertRaises(ValueError) as cm:
            check_bundle.verify_bundle_dir(bad_lic, ROOT, "linux")
        self.assertIn("MITNC-1.0", str(cm.exception))

    def test_merge_update_manifest_builds_5_assets_and_normalizes_win_exe(self):
        in_dir = self._tmp / "inputs"
        in_dir.mkdir(parents=True, exist_ok=True)
        rel_dir = self._tmp / "release_out"

        samples = {
            "win-x64": (in_dir / "无限画布-Setup-3.19.0.exe", b"MZ_WIN_SETUP" * 30, "Infinite-Canvas-Setup-3.19.0.exe", "setup"),
            "darwin-arm64": (in_dir / "Infinite-Canvas-3.19.0-macos-arm64.dmg", b"DMG_ARM64" * 30, "Infinite-Canvas-3.19.0-macos-arm64.dmg", "dmg"),
            "darwin-x64": (in_dir / "Infinite-Canvas-3.19.0-macos-x64.dmg", b"DMG_X64" * 30, "Infinite-Canvas-3.19.0-macos-x64.dmg", "dmg"),
            "linux-x64": (in_dir / "Infinite-Canvas-3.19.0-linux-x86_64.AppImage", b"ELF_APPIMAGE" * 30, "Infinite-Canvas-3.19.0-linux-x86_64.AppImage", "appimage"),
            "linux-x64-deb": (in_dir / "infinite-canvas_3.19.0_amd64.deb", b"DEB_ARCHIVE" * 30, "infinite-canvas_3.19.0_amd64.deb", "deb"),
        }
        asset_files = {}
        for k, (path, blob, _canon, _kind) in samples.items():
            path.write_bytes(blob)
            asset_files[k] = path

        out_manifest = rel_dir / "update.json"
        merged = merge_update_manifest.merge_manifests(
            version="3.19.0",
            base_manifest_path=ROOT / "proto" / "update.json",
            asset_files=asset_files,
            out_manifest=out_manifest,
            normalize_win_dir=rel_dir,
        )
        self.assertTrue(out_manifest.is_file())
        loaded = json.loads(out_manifest.read_text(encoding="utf-8"))
        self.assertEqual(loaded["latest"], "3.19.0")
        self.assertEqual(merged["latest"], "3.19.0")

        # 8-locale notesByLocale preserved
        self.assertEqual(len(loaded["notesByLocale"]), 8)
        self.assertIn("zh-CN", loaded["notesByLocale"])
        self.assertIn("en-US", loaded["notesByLocale"])

        # Top-level backward-compatible Windows fields match win-x64
        win_sha = hashlib.sha256(samples["win-x64"][1]).hexdigest()
        self.assertEqual(loaded["sha256"], win_sha)
        self.assertEqual(loaded["size"], len(samples["win-x64"][1]))
        self.assertTrue(loaded["url"].endswith("/v3.19.0/Infinite-Canvas-Setup-3.19.0.exe"))

        # All 5 platform assets present with exact sha256, size, kind, and canonical URL
        for k, (_path, blob, canon_name, kind) in samples.items():
            entry = loaded["assets"][k]
            self.assertEqual(entry["sha256"], hashlib.sha256(blob).hexdigest())
            self.assertEqual(entry["size"], len(blob))
            self.assertEqual(entry["kind"], kind)
            self.assertTrue(entry["url"].endswith("/v3.19.0/" + canon_name), (k, entry["url"]))
            self.assertTrue((rel_dir / canon_name).is_file(), canon_name)

    def test_build_macos_helpers_plist_readme_and_nuitka_flags(self):
        import build_macos

        plist = build_macos.build_info_plist_updates("3.19.0")
        self.assertEqual(plist["CFBundleIdentifier"], "com.infinitecanvas.app")
        self.assertEqual(plist["CFBundleDisplayName"], "无限画布")
        self.assertEqual(plist["CFBundleShortVersionString"], "3.19.0")
        self.assertTrue(plist["NSHighResolutionCapable"])
        self.assertTrue(bool(plist["NSMicrophoneUsageDescription"]))
        self.assertEqual(plist["LSMinimumSystemVersion"], "12.0")

        readme = build_macos.gatekeeper_readme_text("3.19.0")
        self.assertIn("xattr -cr /Applications/无限画布.app", readme)
        self.assertIn("3.19.0", readme)

        cmd = build_macos.nuitka_macos_cmd("python3", "3.19.0", "arm64")
        self.assertIn("--standalone", cmd)
        self.assertIn("--macos-create-app-bundle", cmd)
        self.assertIn("--include-module=platform_os", cmd)
        self.assertIn("--include-package=vtracer", cmd)
        self.assertIn("--include-package-data=webview", cmd)
        self.assertIn("--include-package=WebKit", cmd)

    def test_build_linux_glibc_parser_and_floor_gate(self):
        import build_linux
        from unittest import mock

        cmd = build_linux.nuitka_linux_cmd("python3.12")
        self.assertIn("--standalone", cmd)
        self.assertIn("--include-module=platform_os", cmd)
        self.assertIn("--include-package=vtracer", cmd)
        self.assertFalse(any("webview" in a for a in cmd), cmd)

        ok_readelf = """
  0x0020:   Name: GLIBC_2.17  Flags: none  Version: 3
  0x0030:   Name: GLIBC_2.34  Flags: none  Version: 4
  0x0040:   Name: GLIBC_2.35  Flags: none  Version: 5
"""
        bad_readelf = ok_readelf + "\n  0x0050:   Name: GLIBC_2.39  Flags: none  Version: 6\n"
        self.assertEqual(build_linux.parse_max_glibc_version(ok_readelf), (2, 35))
        self.assertEqual(build_linux.parse_max_glibc_version(bad_readelf), (2, 39))

        dummy_elf = self._tmp / "infinite-canvas"
        dummy_elf.write_bytes(b"\x7fELF")
        with mock.patch("subprocess.run", return_value=mock.Mock(returncode=0, stdout=ok_readelf, stderr="")):
            self.assertEqual(build_linux.assert_glibc_floor(dummy_elf, (2, 35)), (2, 35))
        with mock.patch("subprocess.run", return_value=mock.Mock(returncode=0, stdout=bad_readelf, stderr="")):
            with self.assertRaises(RuntimeError) as cm:
                build_linux.assert_glibc_floor(dummy_elf, (2, 35))
            self.assertIn("2.39", str(cm.exception))

    def test_build_linux_stage_appdir_and_real_dpkg_deb(self):
        import build_linux
        import stat
        import subprocess

        dist_dir = self._make_valid_bundle(self._tmp / "linux_dist", plat="linux")
        bin_path = dist_dir / "infinite-canvas"
        bin_path.write_text("#!/bin/sh\necho ok\n", encoding="utf-8")
        if os.name != "nt":
            os.chmod(bin_path, 0o755)

        icon_src = ROOT / "tools" / "icon-src.png"
        appdir = self._tmp / "AppDir"
        build_linux.stage_appdir(dist_dir, appdir, icon_src, "3.19.0")

        apprun = appdir / "AppRun"
        desktop = appdir / "infinite-canvas.desktop"
        self.assertTrue(apprun.is_file())
        self.assertTrue(desktop.is_file())
        self.assertTrue((appdir / "infinite-canvas.png").is_file())
        self.assertTrue((appdir / "usr" / "bin" / "infinite-canvas" / "infinite-canvas").is_file())
        if os.name != "nt":
            self.assertEqual(stat.S_IMODE(os.stat(apprun).st_mode) & 0o111, 0o111)
        desk_txt = desktop.read_text(encoding="utf-8")
        self.assertIn("[Desktop Entry]", desk_txt)
        self.assertIn("Exec=infinite-canvas", desk_txt)

        if shutil.which("dpkg-deb") and os.name != "nt":
            out_deb = self._tmp / "infinite-canvas_3.19.0_amd64.deb"
            build_linux.build_deb_package(dist_dir, out_deb, icon_src, "3.19.0")
            self.assertTrue(out_deb.is_file())

            contents = subprocess.check_output(["dpkg-deb", "-c", str(out_deb)], text=True)
            self.assertIn("/opt/infinite-canvas/.deb-install", contents)
            self.assertIn("/opt/infinite-canvas/infinite-canvas", contents)
            self.assertIn("/usr/bin/infinite-canvas", contents)
            self.assertIn("/usr/share/applications/infinite-canvas.desktop", contents)
            self.assertIn("/usr/share/icons/hicolor/256x256/apps/infinite-canvas.png", contents)

            info = subprocess.check_output(["dpkg-deb", "-I", str(out_deb)], text=True)
            self.assertIn("Package: infinite-canvas", info)
            self.assertIn("Version: 3.19.0", info)
            self.assertIn("Recommends:", info)
            self.assertIn("chromium", info)
            self.assertNotIn("python3-gi", info)
            self.assertNotIn("gir1.2-webkit2", info)

    def test_ci_workflow_has_five_jobs_active_runners_and_scoped_write_permission(self):
        wf_path = ROOT / ".github" / "workflows" / "main.yml"
        raw = wf_path.read_text(encoding="utf-8")
        lines = raw.splitlines()

        # Strip pure comments for structural checks
        non_comment_lines = [ln for ln in lines if not ln.lstrip().startswith("#")]
        code_text = "\n".join(non_comment_lines)

        # 1. Top-level permissions must be contents: read (never contents: write)
        top_perm_block = []
        in_top_perm = False
        for ln in non_comment_lines:
            if re.match(r"^permissions\s*:", ln):
                in_top_perm = True
                top_perm_block.append(ln.split("#", 1)[0])
                continue
            if in_top_perm:
                if ln.strip() == "" or ln.startswith(" "):
                    top_perm_block.append(ln.split("#", 1)[0])
                else:
                    break
        top_perm_text = "\n".join(top_perm_block)
        self.assertRegex(top_perm_text, r"(?m)^\s*contents\s*:\s*read\s*$")
        self.assertNotRegex(top_perm_text, r"(?m)^\s*contents\s*:\s*write\b")

        # 2. Extract exact job blocks under top-level jobs:
        jobs: dict[str, str] = {}
        in_jobs = False
        cur_job = None
        cur_lines: list[str] = []
        for ln in non_comment_lines:
            if re.match(r"^jobs\s*:", ln):
                in_jobs = True
                continue
            if not in_jobs:
                continue
            if ln and not ln.startswith(" "):
                break
            m = re.match(r"^  ([A-Za-z0-9_-]+)\s*:\s*$", ln)
            if m:
                if cur_job is not None:
                    jobs[cur_job] = "\n".join(cur_lines)
                cur_job = m.group(1)
                cur_lines = []
            elif cur_job is not None:
                cur_lines.append(ln)
        if cur_job is not None:
            jobs[cur_job] = "\n".join(cur_lines)

        expected_jobs = [
            "fast-checks",
            "build-windows-setup",
            "build-macos-dmg",
            "build-linux-packages",
            "assemble-release",
        ]
        self.assertEqual(list(jobs.keys()), expected_jobs)

        # 3. No retired runner labels in runs-on / matrix runner declarations
        for retired in ("macos-13", "macos-14"):
            self.assertNotRegex(code_text, r"\b" + re.escape(retired) + r"\b")
        self.assertNotRegex(code_text, r"runs-on\s*:\s*['\"]?ubuntu-22\.04\b")
        self.assertNotRegex(code_text, r"os\s*:\s*\[[^\]]*ubuntu-22\.04")

        # 4. fast-checks covers both windows-latest and ubuntu-24.04
        fc = jobs["fast-checks"]
        self.assertIn("windows-latest", fc)
        self.assertIn("ubuntu-24.04", fc)
        self.assertIn("test_v319_", fc)

        # 5. build-macos-dmg matrix uses macos-15 and macos-15-intel
        mac = jobs["build-macos-dmg"]
        self.assertRegex(mac, r"\bmacos-15\b")
        self.assertRegex(mac, r"\bmacos-15-intel\b")
        self.assertIn("tools/build_macos.py", mac)

        # 6. build-linux-packages runs on ubuntu-24.04 with ubuntu:22.04 Docker container
        lin = jobs["build-linux-packages"]
        self.assertRegex(lin, r"runs-on\s*:\s*ubuntu-24\.04\b")
        self.assertIn("docker run", lin)
        self.assertIn("ubuntu:22.04", lin)
        self.assertIn("tools/build_linux.py", lin)

        # 7. assemble-release fans in all 3 build jobs, job-scoped contents: write, merge tool, tag-gated --draft release
        rel = jobs["assemble-release"]
        for dep in ("build-windows-setup", "build-macos-dmg", "build-linux-packages"):
            self.assertIn(dep, rel)
        self.assertIn("contents: write", rel)
        self.assertIn("tools/merge_update_manifest.py", rel)
        self.assertIn("startsWith(github.ref, 'refs/tags/v')", rel)
        self.assertIn("gh release", rel)
        self.assertIn("--draft", rel)


if __name__ == "__main__":
    unittest.main()
