# -*- coding: utf-8 -*-
"""跨平台打包产物完整性自检（Windows dist / macOS .app / Linux AppDir / .deb staging）。

用法：
    python3 tools/check_bundle.py --dir <产物目录> --platform <win|darwin|linux> [--no-esrgan]
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import bundle_manifest  # noqa: E402


def verify_bundle_dir(
    bundle_root: Path,
    root: Path,
    platform_name: str,
    require_esrgan: bool = True,
) -> dict:
    """校验目录内所有必需前端/许可/版本清单/Real-ESRGAN 资源齐全且无禁止残留。"""
    bundle_root = Path(bundle_root)
    if not bundle_root.is_dir():
        raise ValueError("打包产物目录不存在：%s" % bundle_root)

    plat = (platform_name or "").strip().lower()
    if plat not in ("win", "darwin", "linux"):
        raise ValueError("不支持的平台参数：%s" % platform_name)

    all_rel = [
        p.relative_to(bundle_root).as_posix()
        for p in bundle_root.rglob("*")
        if p.is_file()
    ]
    all_set = set(all_rel)

    missing = [req for req in bundle_manifest.REQUIRED_BUNDLE_FILES if req not in all_set]
    if missing:
        raise ValueError("产物缺少必需文件：" + ", ".join(missing))

    forbidden = []
    for rel in all_rel:
        norm = "/" + rel.lstrip("/")
        for frag in bundle_manifest.FORBIDDEN_BUNDLE_FRAGMENTS:
            if frag in norm or norm.endswith(frag):
                forbidden.append(rel)
                break
    if forbidden:
        raise ValueError("产物不应包含已剔除或冗余文件：" + ", ".join(forbidden[:5]))

    canvas_html = (bundle_root / "canvas.html").read_text(encoding="utf-8", errors="replace")
    if "applyPackLang" not in canvas_html:
        raise ValueError("canvas.html 疑似混淆版（找不到 applyPackLang），与开源方向冲突")

    lic_text = (bundle_root / "LICENSE").read_text(encoding="utf-8", errors="replace")
    if "MITNC-1.0" not in lic_text or "Anthropic" not in lic_text:
        raise ValueError("随包 LICENSE 缺少 MITNC-1.0 或 Anthropic 排除条款")

    manifest_data = json.loads((bundle_root / "update.json").read_text(encoding="utf-8"))
    ver = str(manifest_data.get("latest") or "").strip()
    app_ver = bundle_manifest.read_app_version(root)
    if ver != app_ver:
        raise ValueError("版本清单 %s 与 APP_VERSION %s 不一致" % (ver, app_ver))

    if require_esrgan:
        esrgan_name = "realesrgan-ncnn-vulkan.exe" if plat == "win" else "realesrgan-ncnn-vulkan"
        esrgan_bin = bundle_root / "esrgan" / esrgan_name
        if not esrgan_bin.is_file():
            raise ValueError("缺少本地超分可执行文件：%s" % esrgan_bin)
        if plat != "win" and os.name != "nt" and not os.access(esrgan_bin, os.X_OK):
            raise ValueError("本地超分二进制缺少可执行权限：%s" % esrgan_bin)
        for mname in ("realesrgan-x4plus.bin", "realesrgan-x4plus.param"):
            mpath = bundle_root / "esrgan" / "models" / mname
            if not mpath.is_file():
                raise ValueError("缺少本地超分模型文件：%s" % mpath)

    return {
        "ok": True,
        "platform": plat,
        "version": ver,
        "file_count": len(all_rel),
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="校验无限画布跨平台打包产物")
    ap.add_argument("--dir", required=True, help="产物根目录（如 .app/Contents/MacOS 或 dist 目录）")
    ap.add_argument("--platform", required=True, choices=["win", "darwin", "linux"])
    ap.add_argument("--no-esrgan", action="store_true", help="跳过 Real-ESRGAN 二进制检查")
    args = ap.parse_args(argv)
    try:
        res = verify_bundle_dir(
            Path(args.dir),
            ROOT,
            args.platform,
            require_esrgan=not args.no_esrgan,
        )
    except Exception as exc:
        raise SystemExit("[check_bundle] FAIL: %s" % exc)
    print(
        "[check_bundle] PASS (%s): %d 个文件，版本 %s，关键资源齐全且未混淆"
        % (res["platform"], res["file_count"], res["version"])
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
