# -*- coding: utf-8 -*-
"""用 Nuitka 把后端编译成机器码（v3.8.31 起）。

为什么换掉 PyInstaller：
  PyInstaller 只把 Python 编译成 .pyc，拆包后能还原出接近源码的结构；
  PyArmor 能把字节码加密，但免费版只允许几 KB 的脚本，server.py 约 330KB，
  必须买授权。Nuitka 直接把 Python 编译成 C，再交给 C 编译器生成机器码，
  发布目录里没有 .pyc，逆向门槛比 .pyc 高一个量级，且不需要付费授权。

构建环境（已装好，不污染系统 PATH）：
  Python 3.12：C:\\Users\\Flish\\.workbuddy\\binaries\\python\\312
  虚拟环境  ：<repo>\\build\\py312（pywebview 6.2.1 / pythonnet 3.2.1 / requests / nuitka）
  编译器    ：Nuitka 自动下载的 MinGW64（Python 3.13 上 Nuitka 禁用了 MinGW，所以用 3.12）

用法：
  python tools/build_nuitka.py
产物：
  proto/dist/无限画布/无限画布.exe（目录结构与 PyInstaller 版一致）
后续：
  python installer/make_setup.py
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PROTO = ROOT / "proto"
VENV = ROOT / "build" / "py312"
PY = VENV / "Scripts" / "python.exe"
OUT_DIR = PROTO / "dist_nuitka"
DIST = PROTO / "dist" / "无限画布"


def log(msg: str) -> None:
    print("[build_nuitka] " + msg, flush=True)


def main() -> int:
    if not PY.is_file():
        raise SystemExit(
            "缺少 Python 3.12 构建环境：%s\n"
            "先按 README「编译发行版」一节创建 build/py312 并安装依赖。" % PY
        )

    args = [
        str(PY), "-m", "nuitka",
        "--standalone",
        "--mingw64",
        "--assume-yes-for-downloads",
        "--remove-output",
        "--enable-plugin=pywebview",
        "--windows-console-mode=disable",
        "--windows-icon-from-ico=app.ico",
        "--include-data-files=canvas.html=canvas.html",
        "--include-data-files=app.ico=app.ico",
        "--include-data-files=mark.png=mark.png",
        "--include-data-files=splash.dat=splash.dat",
        "--include-data-dir=art=art",
        # pywebview 的 WebView2 互操作 DLL、pythonnet 的 Python.Runtime.dll、
        # clr_loader 的 ClrLoader.dll 都是包内数据，不显式带上运行时会找不到。
        "--include-package-data=webview",
        "--include-package-data=pythonnet",
        "--include-package-data=clr_loader",
        "--include-module=clr",
        "--output-filename=无限画布.exe",
        "--output-dir=dist_nuitka",
        "server.py",
    ]
    log("Nuitka 编译中（首次会下载 MinGW，之后走缓存）…")
    r = subprocess.run(args, cwd=str(PROTO))
    if r.returncode != 0:
        raise SystemExit("Nuitka 编译失败（退出码 %d）" % r.returncode)

    built = OUT_DIR / "server.dist"
    if not (built / "无限画布.exe").is_file():
        raise SystemExit("没有找到编译产物：%s" % (built / "无限画布.exe"))

    if DIST.exists():
        # 不删旧目录（78 个文件，删起来慢且容易误伤）：改名留档，人工定期清理
        stamp = time.strftime("%m%d-%H%M%S")
        prev = PROTO / "dist" / ("_prev-nuitka-" + stamp)
        DIST.rename(prev)
        log("旧产物移到 %s" % prev)
    shutil.move(str(built), str(DIST))
    try:
        OUT_DIR.rmdir()
    except OSError:
        pass

    exe = DIST / "无限画布.exe"
    log("完成：%s（%.1f MB）" % (exe, exe.stat().st_size / 1048576))
    log("下一步：python installer/make_setup.py")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
