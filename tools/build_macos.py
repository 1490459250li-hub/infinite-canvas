# -*- coding: utf-8 -*-
"""macOS 原生桌面包构建脚本（Nuitka .app + Universal2 Real-ESRGAN 拆包 + Ad-hoc/Developer ID 签名 + UDZO .dmg）。

用法（需在 macOS 上运行）：
    python3 tools/build_macos.py --arch arm64
    python3 tools/build_macos.py --arch x64
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import plistlib
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
PROTO = ROOT / "proto"
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import bundle_manifest  # noqa: E402
import check_bundle  # noqa: E402

APP_BUNDLE_NAME = "无限画布.app"


def log(msg: str) -> None:
    print("[build_macos] " + msg, flush=True)


def build_info_plist_updates(version: str) -> dict:
    """返回需写入 .app/Contents/Info.plist 的标准 macOS 元数据键。"""
    ver = str(version or "").strip()
    return {
        "CFBundleIdentifier": "com.infinitecanvas.app",
        "CFBundleDisplayName": "无限画布",
        "CFBundleName": "无限画布",
        "CFBundleShortVersionString": ver,
        "CFBundleVersion": ver,
        "NSHighResolutionCapable": True,
        "NSMicrophoneUsageDescription": "用于画布助手的本地语音输入功能（默认关闭，仅在设置中手动开启后使用）。",
        "LSMinimumSystemVersion": "12.0",
    }


def gatekeeper_readme_text(version: str) -> str:
    """生成中英双语 macOS 首次打开指引（适配无 Apple 开发者账号的 Ad-hoc 签名包）。"""
    return (
        "无限画布 (Infinite Canvas) v{ver} — macOS 首次打开说明 / First-Launch Guide\n"
        "=========================================================================\n\n"
        "【中文说明】\n"
        "1. 将「无限画布.app」拖入右侧的「Applications（应用程序）」文件夹。\n"
        "2. 由于当前开源发行版采用 Ad-hoc 签名（暂未经过 Apple 公证），首次打开可能出现\n"
        "   「无法验证开发者」或「已损坏，无法打开」提示，可按以下任一方式放行：\n"
        "   - 方式 A（推荐）：打开「终端 (Terminal)」，执行以下一行命令后即可正常双击打开：\n"
        "       xattr -cr /Applications/无限画布.app\n"
        "   - 方式 B：在「应用程序」中按住 Control 键点击「无限画布.app」→ 选择「打开」→\n"
        "     前往「系统设置 → 隐私与安全性」底部点击「仍要打开」。\n\n"
        "[English Guide]\n"
        "1. Drag '无限画布.app' into the 'Applications' folder.\n"
        "2. Because this open-source build is ad-hoc signed (not Apple-notarized), macOS Gatekeeper\n"
        "   may warn on first launch. Clear the quarantine attribute once in Terminal:\n"
        "       xattr -cr /Applications/无限画布.app\n"
        "   Then launch normally from Applications or Spotlight.\n"
    ).format(ver=version)


def nuitka_macos_cmd(py: str, version: str, arch: str) -> list[str]:
    """构造 macOS Nuitka 打包命令列表。"""
    return [
        py,
        "-m",
        "nuitka",
        "--standalone",
        "--macos-create-app-bundle",
        "--assume-yes-for-downloads",
        "--remove-output",
        "--disable-cache=ccache",
        "--enable-plugin=pywebview",
        "--macos-app-name=无限画布",
        "--macos-app-icon=app.icns",
        "--macos-app-version=%s" % version,
        "--macos-signed-app-name=com.infinitecanvas.app",
        "--include-data-files=app.icns=app.icns",
        *bundle_manifest.nuitka_common_data_args(),
        "--include-package-data=webview",
        "--include-package=objc",
        "--include-package=Cocoa",
        "--include-package=Foundation",
        "--include-package=AppKit",
        "--include-package=WebKit",
        "--include-package=PyObjCTools",
        "--include-package=vtracer",
        "--include-module=storage",
        "--include-module=platform_os",
        "--output-dir=dist_macos",
        "server.py",
    ]


def _generate_icns(icon_src: Path, out_icns: Path) -> Path:
    if not icon_src.is_file():
        raise FileNotFoundError("缺少图标源文件：%s" % icon_src)
    with tempfile.TemporaryDirectory(prefix="ic-iconset-") as td:
        iconset = Path(td) / "app.iconset"
        iconset.mkdir(parents=True, exist_ok=True)
        sizes = (16, 32, 128, 256, 512)
        for sz in sizes:
            for scale, suffix in ((1, ""), (2, "@2x")):
                px = sz * scale
                out_png = iconset / ("icon_%dx%d%s.png" % (sz, sz, suffix))
                subprocess.run(
                    ["sips", "-z", str(px), str(px), str(icon_src), "--out", str(out_png)],
                    check=True,
                    stdout=subprocess.DEVNULL,
                )
        subprocess.run(
            ["iconutil", "-c", "icns", str(iconset), "-o", str(out_icns)],
            check=True,
        )
    return out_icns


def _prepare_esrgan_macos(arch: str, cache_dir: Path) -> Path:
    spec = bundle_manifest.UPSTREAM_ARCHIVES["esrgan-macos"]
    zip_path = bundle_manifest.download_verified(
        spec["url"],
        spec["sha256"],
        cache_dir / "realesrgan-ncnn-vulkan-20220424-macos.zip",
    )
    out_bin = cache_dir / ("realesrgan-ncnn-vulkan-macos-%s" % arch)
    out_bin.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="ic-esrgan-mac-") as td:
        with zipfile.ZipFile(zip_path) as zf:
            member = next(
                (i.filename for i in zf.infolist()
                 if i.filename.endswith("realesrgan-ncnn-vulkan") and not i.is_dir()),
                None,
            )
            if not member:
                raise RuntimeError("macOS Real-ESRGAN 压缩包缺少可执行文件")
            fat_bin = Path(td) / "realesrgan-fat"
            fat_bin.write_bytes(zf.read(member))
        lipo_arch = "arm64" if arch == "arm64" else "x86_64"
        if shutil.which("lipo"):
            subprocess.run(
                ["lipo", "-thin", lipo_arch, str(fat_bin), "-output", str(out_bin)],
                check=True,
            )
        else:
            shutil.copy2(str(fat_bin), str(out_bin))
    os.chmod(out_bin, 0o755)
    log("已就绪 Real-ESRGAN (%s)：%s (%.1f MB)" % (lipo_arch, out_bin, out_bin.stat().st_size / 1048576))
    return out_bin


def _patch_info_plist(app_bundle: Path, version: str) -> None:
    plist_path = app_bundle / "Contents" / "Info.plist"
    data = {}
    if plist_path.is_file():
        with open(plist_path, "rb") as fh:
            data = plistlib.load(fh)
    data.update(build_info_plist_updates(version))
    with open(plist_path, "wb") as fh:
        plistlib.dump(data, fh)


def _sign_app_bundle(app_bundle: Path) -> str:
    identity = str(os.environ.get("APPLE_SIGN_IDENTITY") or "").strip()
    esrgan_bin = app_bundle / "Contents" / "MacOS" / "esrgan" / "realesrgan-ncnn-vulkan"
    if identity:
        log("使用 Developer ID 签名：%s" % identity)
        if esrgan_bin.is_file():
            subprocess.run(
                ["codesign", "--force", "--options", "runtime", "--timestamp", "--sign", identity, str(esrgan_bin)],
                check=True,
            )
        subprocess.run(
            ["codesign", "--force", "--deep", "--options", "runtime", "--timestamp", "--sign", identity, str(app_bundle)],
            check=True,
        )
        mode = "developer-id"
    else:
        log("使用 Ad-hoc 签名（无 Apple Developer 证书模式）")
        if esrgan_bin.is_file():
            subprocess.run(
                ["codesign", "--force", "--sign", "-", str(esrgan_bin)],
                check=True,
            )
        subprocess.run(
            ["codesign", "--force", "--deep", "--sign", "-", str(app_bundle)],
            check=True,
        )
        mode = "ad-hoc"
    subprocess.run(
        ["codesign", "--verify", "--deep", "--strict", "--verbose=2", str(app_bundle)],
        check=True,
    )
    return mode


def _build_dmg(app_bundle: Path, out_dmg: Path, version: str) -> Path:
    out_dmg.parent.mkdir(parents=True, exist_ok=True)
    if out_dmg.exists():
        out_dmg.unlink()
    with tempfile.TemporaryDirectory(prefix="ic-dmg-stage-") as td:
        stage = Path(td) / "dmg_root"
        stage.mkdir(parents=True, exist_ok=True)
        shutil.copytree(str(app_bundle), str(stage / APP_BUNDLE_NAME), symlinks=True)
        os.symlink("/Applications", str(stage / "Applications"))
        (stage / "首次打开说明-ReadMe.txt").write_text(
            gatekeeper_readme_text(version),
            encoding="utf-8",
            newline="\n",
        )
        subprocess.run(
            [
                "hdiutil",
                "create",
                "-volname",
                "无限画布",
                "-srcfolder",
                str(stage),
                "-ov",
                "-format",
                "UDZO",
                str(out_dmg),
            ],
            check=True,
        )
    notary_profile = str(os.environ.get("APPLE_NOTARY_PROFILE") or "").strip()
    if os.environ.get("APPLE_SIGN_IDENTITY") and notary_profile:
        log("提交 Apple Notarization（profile=%s）" % notary_profile)
        subprocess.run(
            ["xcrun", "notarytool", "submit", str(out_dmg), "--keychain-profile", notary_profile, "--wait"],
            check=True,
        )
        subprocess.run(["xcrun", "stapler", "staple", str(out_dmg)], check=True)
    return out_dmg


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="构建无限画布 macOS .app 与 .dmg")
    default_arch = "arm64" if platform.machine().lower() in ("arm64", "aarch64") else "x64"
    ap.add_argument("--arch", choices=["arm64", "x64"], default=default_arch)
    ap.add_argument("--skip-nuitka", action="store_true", help="跳过 Nuitka 编译（复用已有 .app）")
    args = ap.parse_args(argv)

    version = bundle_manifest.read_app_version(ROOT)
    out_dir = PROTO / "dist" / "macos"
    out_dir.mkdir(parents=True, exist_ok=True)
    cache_dir = ROOT / "build" / "cache"
    final_app = out_dir / APP_BUNDLE_NAME

    bundle_manifest.sync_root_docs(ROOT, PROTO)
    esrgan_bin = _prepare_esrgan_macos(args.arch, cache_dir)
    _generate_icns(ROOT / "tools" / "icon-src.png", PROTO / "app.icns")

    if not args.skip_nuitka:
        cmd = nuitka_macos_cmd(sys.executable, version, args.arch)
        log("Nuitka 编译 macOS .app（arch=%s, version=%s）…" % (args.arch, version))
        subprocess.run(cmd, cwd=str(PROTO), check=True)
        nuitka_out = PROTO / "dist_macos"
        built_apps = list(nuitka_out.glob("*.app"))
        if not built_apps:
            raise SystemExit("未在 %s 找到 Nuitka 产出的 .app 包" % nuitka_out)
        if final_app.exists():
            shutil.rmtree(final_app)
        shutil.move(str(built_apps[0]), str(final_app))

    if not final_app.is_dir():
        raise SystemExit("缺少 .app 包：%s" % final_app)

    macos_dir = final_app / "Contents" / "MacOS"
    total_home, synced = bundle_manifest.sync_home_tree(PROTO, macos_dir)
    log("已核对离线首页资源：%d / %d（补齐 %d）" % (total_home, total_home, synced))

    # 显式落位 update.json 与 Real-ESRGAN 二进制（防止 Nuitka 跳过 Mach-O 数据文件）
    shutil.copy2(str(PROTO / "update.json"), str(macos_dir / "update.json"))
    dst_esrgan = macos_dir / "esrgan" / "realesrgan-ncnn-vulkan"
    dst_esrgan.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(str(esrgan_bin), str(dst_esrgan))
    os.chmod(dst_esrgan, 0o755)

    _patch_info_plist(final_app, version)
    check_bundle.verify_bundle_dir(macos_dir, ROOT, "darwin", require_esrgan=True)
    sign_mode = _sign_app_bundle(final_app)

    dmg_name = "Infinite-Canvas-%s-macos-%s.dmg" % (version, args.arch)
    out_dmg = out_dir / dmg_name
    _build_dmg(final_app, out_dmg, version)

    sha = bundle_manifest.sha256_file(out_dmg)
    meta = {
        "file": dmg_name,
        "version": version,
        "arch": args.arch,
        "signMode": sign_mode,
        "sha256": sha,
        "size": out_dmg.stat().st_size,
    }
    (out_dir / (dmg_name + ".sha256.json")).write_text(
        json.dumps(meta, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    log("完成：%s (%.1f MB, sha256=%s)" % (out_dmg, meta["size"] / 1048576, sha))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
