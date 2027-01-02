# -*- coding: utf-8 -*-
"""汇总三端（5 份安装包）真实 SHA-256 与字节大小，生成向后兼容的统一 update.json。

用法：
    python3 tools/merge_update_manifest.py \\
      --version 3.19.0 \\
      --base proto/update.json \\
      --win dist/win/无限画布-Setup-3.19.0.exe \\
      --darwin-arm64 dist/mac-arm64/Infinite-Canvas-3.19.0-macos-arm64.dmg \\
      --darwin-x64 dist/mac-x64/Infinite-Canvas-3.19.0-macos-x64.dmg \\
      --linux-appimage dist/linux/Infinite-Canvas-3.19.0-linux-x86_64.AppImage \\
      --linux-deb dist/linux/infinite-canvas_3.19.0_amd64.deb \\
      --out dist/release/update.json \\
      --release-dir dist/release
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import bundle_manifest  # noqa: E402

DEFAULT_REPO = "1490459250li-hub/infinite-canvas"

_ASSET_SPECS: dict[str, tuple[str, str]] = {
    "win-x64": ("Infinite-Canvas-Setup-{ver}.exe", "setup"),
    "darwin-arm64": ("Infinite-Canvas-{ver}-macos-arm64.dmg", "dmg"),
    "darwin-x64": ("Infinite-Canvas-{ver}-macos-x64.dmg", "dmg"),
    "linux-x64": ("Infinite-Canvas-{ver}-linux-x86_64.AppImage", "appimage"),
    "linux-x64-deb": ("infinite-canvas_{ver}_amd64.deb", "deb"),
}


def merge_manifests(
    version: str,
    base_manifest_path: Path,
    asset_files: dict[str, Path],
    out_manifest: Path,
    repo: str = DEFAULT_REPO,
    normalize_win_dir: Path | None = None,
) -> dict:
    """读取 5 端安装包并计算真实 SHA-256，写出向后兼容的统一 update.json。"""
    ver = str(version or "").strip().lstrip("vV")
    if not ver:
        raise ValueError("version 不能为空")

    base: dict = {}
    if base_manifest_path and Path(base_manifest_path).is_file():
        loaded = json.loads(Path(base_manifest_path).read_text(encoding="utf-8"))
        if isinstance(loaded, dict):
            base = loaded

    if normalize_win_dir is not None:
        Path(normalize_win_dir).mkdir(parents=True, exist_ok=True)

    assets: dict[str, dict] = {}
    for key, (name_tmpl, kind) in _ASSET_SPECS.items():
        fpath = asset_files.get(key)
        if not fpath:
            continue
        p = Path(fpath)
        if not p.is_file():
            raise FileNotFoundError("找不到资产文件（%s）：%s" % (key, p))
        canon_name = name_tmpl.format(ver=ver)
        sha = bundle_manifest.sha256_file(p)
        size = p.stat().st_size
        url = "https://github.com/%s/releases/download/v%s/%s" % (repo, ver, canon_name)
        assets[key] = {
            "url": url,
            "sha256": sha,
            "size": int(size),
            "kind": kind,
        }
        if normalize_win_dir is not None:
            dst = Path(normalize_win_dir) / canon_name
            if dst.resolve() != p.resolve():
                shutil.copy2(str(p), str(dst))

    win_entry = assets.get("win-x64") or {}
    payload = {
        "latest": ver,
        "notes": str(base.get("notes") or ("v%s 更新" % ver)),
        "url": str(win_entry.get("url") or base.get("url") or ""),
        "sha256": str(win_entry.get("sha256") or ""),
        "size": int(win_entry.get("size") or 0),
        "notesByLocale": base.get("notesByLocale") if isinstance(base.get("notesByLocale"), dict) else {},
        "assets": assets,
    }

    out_path = Path(out_manifest)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    return payload


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="合并 5 端安装包生成统一 update.json")
    ap.add_argument("--version", required=True)
    ap.add_argument("--base", default="proto/update.json")
    ap.add_argument("--win", default="")
    ap.add_argument("--darwin-arm64", default="")
    ap.add_argument("--darwin-x64", default="")
    ap.add_argument("--linux-appimage", default="")
    ap.add_argument("--linux-deb", default="")
    ap.add_argument("--out", required=True)
    ap.add_argument("--release-dir", default="")
    ap.add_argument("--repo", default=DEFAULT_REPO)
    args = ap.parse_args(argv)

    mapping: dict[str, Path] = {}
    for key, val in (
        ("win-x64", args.win),
        ("darwin-arm64", args.darwin_arm64),
        ("darwin-x64", args.darwin_x64),
        ("linux-x64", args.linux_appimage),
        ("linux-x64-deb", args.linux_deb),
    ):
        if val:
            mapping[key] = Path(val)

    res = merge_manifests(
        version=args.version,
        base_manifest_path=Path(args.base),
        asset_files=mapping,
        out_manifest=Path(args.out),
        repo=args.repo,
        normalize_win_dir=Path(args.release_dir) if args.release_dir else None,
    )
    print(
        "[merge_update_manifest] 生成 %s（版本 %s，资产 %d 项：%s）"
        % (args.out, res["latest"], len(res["assets"]), ", ".join(res["assets"].keys()))
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
