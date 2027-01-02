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
VENV_PY = VENV / "Scripts" / "python.exe"
OUT_DIR = PROTO / "dist_nuitka"
DIST = PROTO / "dist" / "无限画布"

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))
import bundle_manifest  # noqa: E402


def resolve_python() -> str:
    """本地优先用 build/py312；CI 上没有这个 venv，就用当前解释器。

    v3.12.12 · GitHub Actions 里 setup-python 装好依赖后直接跑本脚本，
    它不可能有本机那个 build/py312 目录（该目录在 .gitignore 里）。
    本地行为不变：只要 venv 在，仍然用它，避免污染系统 Python。
    """
    if VENV_PY.is_file():
        return str(VENV_PY)
    return sys.executable


def log(msg: str) -> None:
    print("[build_nuitka] " + msg, flush=True)


def main() -> int:
    py = resolve_python()
    log("用 Python：%s" % py)

    # 共享数据文件清单来自 tools/bundle_manifest.py（Windows / macOS / Linux 同源）
    home_dir = PROTO / "home"
    if not home_dir.is_dir():
        raise SystemExit("缺少离线首页目录：%s" % home_dir)
    if (home_dir / "tiangong").exists():
        raise SystemExit("检测到已废弃的天工主题目录，请先清理：%s" % (home_dir / "tiangong"))
    home_files = sorted(p for p in home_dir.rglob("*") if p.is_file())
    if not home_files:
        raise SystemExit("离线首页目录为空：%s" % home_dir)

    args = [
        py, "-m", "nuitka",
        "--standalone",
        "--mingw64",
        "--assume-yes-for-downloads",
        "--remove-output",
        # ccache 的临时文件在并行 gcc 下会抢写报 Permission denied，禁用更稳
        "--disable-cache=ccache",
        "--enable-plugin=pywebview",
        "--windows-console-mode=disable",
        "--windows-icon-from-ico=app.ico",
        "--include-data-files=app.ico=app.ico",
        "--include-data-files=splash.dat=splash.dat",
        *bundle_manifest.nuitka_common_data_args(),
        # Windows 专属 Real-ESRGAN 可执行文件与运行时 DLL（公共模型文件已由 bundle_manifest 带入）
        "--include-data-files=esrgan/realesrgan-ncnn-vulkan.exe=esrgan/realesrgan-ncnn-vulkan.exe",
        "--include-data-files=esrgan/vcomp140.dll=esrgan/vcomp140.dll",
        # pywebview 的 WebView2 互操作 DLL、pythonnet 的 Python.Runtime.dll、
        # clr_loader 的 ClrLoader.dll 都是包内数据，不显式带上运行时会找不到。
        "--include-package-data=webview",
        "--include-package-data=pythonnet",
        "--include-package-data=clr_loader",
        "--include-package=vtracer",
        "--include-module=storage",
        "--include-module=platform_os",
        "--include-module=clr",
        "--output-filename=无限画布.exe",
        "--output-dir=dist_nuitka",
        "server.py",
    ]
    log("已挂载离线星穹昼宵首页目录：%d 个文件（含 156 张古版原画 / .woff2 / 贴图）" % len(home_files))
    # v3.12.12 · LICENSE / NOTICE.md / PRIVACY.md 以根目录为准，编译前同步进 proto/
    bundle_manifest.sync_root_docs(ROOT, PROTO)
    log("已同步 LICENSE / NOTICE.md / PRIVACY.md 到 proto/（数据文件源）")
    log("Nuitka 编译中（首次会下载 MinGW，之后走缓存）…")
    r = subprocess.run(args, cwd=str(PROTO))
    if r.returncode != 0:
        raise SystemExit("Nuitka 编译失败（退出码 %d）" % r.returncode)

    built = OUT_DIR / "server.dist"
    if not (built / "无限画布.exe").is_file():
        raise SystemExit("没有找到编译产物：%s" % (built / "无限画布.exe"))

    # 逐文件核对 proto/home/** 100% 落位到 built/home/**（防止 Nuitka 跳过任何特殊后缀资源）
    total_home, synced = bundle_manifest.sync_home_tree(PROTO, built)
    log("已核对离线首页资源：%d / %d 个文件完整就绪（补齐 %d 个）" % (total_home, total_home, synced))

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
