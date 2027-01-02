# -*- coding: utf-8 -*-
"""验收安装包：读尾部的 SNCSETUP 标记，确认载荷里的关键资源齐全。

本地和 GitHub Actions 共用这一份，避免「CI 验的和本地验的不是同一套」。
用法：python tools/check_installer.py [安装包路径]
"""
from __future__ import annotations

import glob
import io
import os
import struct
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

# 这几个文件缺一个，装完就是白屏 / 技能名不翻译 / 关于页打不开
NEED = [
    "canvas.html",
    "LICENSE",
    "NOTICE.md",
    "PRIVACY.md",
    "tokens.css",
    "audio.js",
    "home/shared/ui/tokens-v2.css",
    "home/shared/ui/ag-seasons.css",
    "home/shared/ui/ag-seasons.js",
    "home/index.html",
    "pack-zh-TW.json",
    "pack-i18n.json",
    "lab/i18n.js",
    "update.json",
]


def main() -> int:
    if len(sys.argv) > 1:
        path = Path(sys.argv[1])
    else:
        hits = glob.glob(str(ROOT / "proto" / "dist" / "installer" / "*.exe"))
        if not hits:
            raise SystemExit("没有找到安装包：proto/dist/installer/*.exe")
        path = max((Path(x) for x in hits), key=lambda p: p.stat().st_mtime)

    data = path.read_bytes()
    i = data.rfind(b"SNCSETUP")
    if i < 0:
        raise SystemExit("安装包缺少尾标记 SNCSETUP，不是本项目的安装包")
    off, ln = struct.unpack_from("<QQ", data, i + 24)
    zf = zipfile.ZipFile(io.BytesIO(data[off:off + ln]))
    names = zf.namelist()
    missing = [n for n in NEED if not any(x.endswith(n) for x in names)]
    if missing:
        raise SystemExit("安装包缺少文件: " + ", ".join(missing))
    forbidden = [
        x for x in names
        if "/home/tiangong/" in x.replace("\\", "/")
        or x.replace("\\", "/").endswith("tiangong-almanac-data.js")
        or "/three-r170/" in x.replace("\\", "/")
    ]
    if forbidden:
        raise SystemExit("安装包不应包含已剔除或未引用的冗余文件: " + ", ".join(forbidden[:5]))

    # 顺手验一次不混淆：开源版 canvas.html 里应该能找到原始函数名
    canvas = next(x for x in names if x.endswith("canvas.html"))
    html = zf.read(canvas).decode("utf-8", "replace")
    if "applyPackLang" not in html:
        raise SystemExit("canvas.html 疑似混淆版（找不到 applyPackLang），与开源方向冲突")

    # 验随包 LICENSE 为 MITNC-1.0（含 Anthropic 排除声明）
    lic = next(x for x in names if x.endswith("LICENSE"))
    lic_text = zf.read(lic).decode("utf-8", "replace")
    if "MITNC-1.0" not in lic_text or "Anthropic" not in lic_text:
        raise SystemExit("随包 LICENSE 缺少 MITNC-1.0 或 Anthropic 排除条款")

    # 验版本清单与 exe 版本一致
    manifest = next(x for x in names if x.endswith("update.json"))
    import json
    ver = json.loads(zf.read(manifest)).get("latest")
    server = (ROOT / "proto" / "server.py").read_text(encoding="utf-8")
    import re
    m = re.search(r'^APP_VERSION\s*=\s*"([^"]+)"', server, re.M)
    app_ver = m.group(1) if m else "?"
    if ver != app_ver:
        raise SystemExit("版本清单 %s 与 APP_VERSION %s 不一致" % (ver, app_ver))

    print("安装包自检通过：%d 个文件，%.1f MB，版本 %s，关键资源齐全且不混淆"
          % (len(names), len(data) / 1048576, ver))
    return 0


if __name__ == "__main__":
    sys.exit(main())
