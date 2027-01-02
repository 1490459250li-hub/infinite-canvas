# -*- coding: utf-8 -*-
"""跨平台打包共享资产清单与上游工具下载校验模块（Windows / macOS / Linux 单源真理）。"""

from __future__ import annotations

import hashlib
import os
import re
import shutil
import urllib.request
from pathlib import Path

COMMON_DATA_FILES: tuple[str, ...] = (
    "canvas.html",
    "mark.png",
    "LICENSE",
    "NOTICE.md",
    "PRIVACY.md",
    "lab/index.html",
    "lab/style.css",
    "lab/app.js",
    "lab/i18n.js",
    "tokens.css",
    "audio.js",
    "pack-zh-TW.json",
    "pack-i18n.json",
    "esrgan/models/realesrgan-x4plus.bin",
    "esrgan/models/realesrgan-x4plus.param",
)

COMMON_DATA_DIRS: tuple[str, ...] = (
    "art",
    "home",
)

REQUIRED_BUNDLE_FILES: tuple[str, ...] = (
    "canvas.html",
    "LICENSE",
    "NOTICE.md",
    "PRIVACY.md",
    "tokens.css",
    "audio.js",
    "home/shared/ui/tokens-v2.css",
    "home/shared/ui/ag-seasons.css",
    "home/shared/ui/ag-seasons.js",
    "home/shared/ui/spring.js",
    "home/shared/ui/vfx-enhance.css",
    "home/shared/ui/vfx-enhance.js",
    "home/index.html",
    "pack-zh-TW.json",
    "pack-i18n.json",
    "lab/i18n.js",
    "update.json",
)

FORBIDDEN_BUNDLE_FRAGMENTS: tuple[str, ...] = (
    "/home/tiangong/",
    "tiangong-almanac-data.js",
    "/three-r170/",
)

UPSTREAM_ARCHIVES: dict[str, dict[str, str]] = {
    "esrgan-macos": {
        "url": "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-macos.zip",
        "sha256": "e0ad05580abfeb25f8d8fb55aaf7bedf552c375b5b4d9bd3c8d59764d2cc333a",
    },
    "esrgan-linux": {
        "url": "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-ubuntu.zip",
        "sha256": "e5aa6eb131234b87c0c51f82b89390f5e3e642b7b70f2b9bbe95b6a285a40c96",
    },
    "appimagetool-x86_64": {
        "url": "https://github.com/AppImage/appimagetool/releases/download/1.9.1/appimagetool-x86_64.AppImage",
        "sha256": "ed4ce84f0d9caff66f50bcca6ff6f35aae54ce8135408b3fa33abfc3cb384eb0",
    },
}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for block in iter(lambda: fh.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def read_app_version(root: Path) -> str:
    server_py = root / "proto" / "server.py"
    text = server_py.read_text(encoding="utf-8")
    hit = re.search(r'^APP_VERSION\s*=\s*"([^"]+)"', text, re.M)
    if not hit:
        raise ValueError("在 %s 中未找到 APP_VERSION" % server_py)
    return hit.group(1)


def sync_root_docs(root: Path, proto: Path) -> None:
    """将根目录 LICENSE / NOTICE.md / PRIVACY.md 同步到 proto/ 作为打包数据文件源。"""
    for name in ("LICENSE", "NOTICE.md", "PRIVACY.md"):
        src = root / name
        if not src.is_file():
            raise FileNotFoundError("缺少根目录文档：%s" % src)
        shutil.copyfile(str(src), str(proto / name))


def sync_home_tree(proto: Path, dest_root: Path) -> tuple[int, int]:
    """逐文件核对 proto/home/** 100% 同步到 dest_root/home/**，返回 (总数, 补齐数)。"""
    home_dir = proto / "home"
    if not home_dir.is_dir():
        raise FileNotFoundError("缺少离线首页目录：%s" % home_dir)
    if (home_dir / "tiangong").exists():
        raise ValueError("检测到已废弃的天工主题目录，请先清理：%s" % (home_dir / "tiangong"))
    home_files = sorted(p for p in home_dir.rglob("*") if p.is_file())
    if not home_files:
        raise ValueError("离线首页目录为空：%s" % home_dir)
    synced = 0
    for hf in home_files:
        rel = hf.relative_to(proto)
        dst = dest_root / rel
        if not dst.is_file() or dst.stat().st_size != hf.stat().st_size:
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(str(hf), str(dst))
            synced += 1
    return len(home_files), synced


def download_verified(url: str, sha256_hex: str, dest: Path) -> Path:
    """下载远端资产并强制校验 SHA-256；若本地已存在且哈希一致则直接复用缓存。"""
    want = sha256_hex.strip().lower()
    if not re.fullmatch(r"[0-9a-f]{64}", want):
        raise ValueError("非法 SHA-256 预期值：%s" % sha256_hex)
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.is_file() and sha256_file(dest) == want:
        return dest

    tmp = dest.with_name(dest.name + ".part")
    req = urllib.request.Request(url, headers={"User-Agent": "Infinite-Canvas-Builder/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=120) as resp, open(tmp, "wb") as out:
            while True:
                chunk = resp.read(1 << 20)
                if not chunk:
                    break
                out.write(chunk)
        got = sha256_file(tmp)
        if got != want:
            raise ValueError("下载校验失败（%s）：期望 %s，实得 %s" % (url, want, got))
        os.replace(tmp, dest)
        return dest
    finally:
        if tmp.exists():
            try:
                tmp.unlink()
            except OSError:
                pass


def nuitka_common_data_args() -> list[str]:
    args: list[str] = []
    for rel in COMMON_DATA_FILES:
        args.append("--include-data-files=%s=%s" % (rel, rel))
    for d in COMMON_DATA_DIRS:
        args.append("--include-data-dir=%s=%s" % (d, d))
    return args
