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
        "--include-data-files=canvas.html=canvas.html",
        "--include-data-files=app.ico=app.ico",
        "--include-data-files=mark.png=mark.png",
        # v3.12.5 · MIT 要求分发时附许可证声明，装完在程序目录就能读到
        "--include-data-files=LICENSE=LICENSE",
        # v3.12.12 · 第三方组件与免责声明（MIT 开源化后替代 EULA）
        "--include-data-files=NOTICE.md=NOTICE.md",
        "--include-data-files=PRIVACY.md=PRIVACY.md",
        "--include-data-files=splash.dat=splash.dat",
        "--include-data-dir=art=art",
        # v3.9.5 · 实验区三个文件：Nuitka 只带显式声明的数据文件，
        # 漏一条就是「装完点实验白屏」（和 esrgan 那个坑同一类）。
        "--include-data-files=lab/index.html=lab/index.html",
        "--include-data-files=lab/style.css=lab/style.css",
        "--include-data-files=lab/app.js=lab/app.js",
        # v3.12.11 · 实验区多语言字典（漏了就是装完切语言没反应）
        "--include-data-files=lab/i18n.js=lab/i18n.js",
        # v3.13.0 · 共享基础样式与旧实验区音频脚本（主画布与实验区均引用）
        "--include-data-files=tokens.css=tokens.css",
        "--include-data-files=audio.js=audio.js",
        # v3.12.12 · P4 多语言提示词包（漏了就是装完切繁体/英文技能名不变）
        # 由 tools/gen_pack_i18n.py 在构建期生成，运行时只读，不依赖 opencc。
        "--include-data-files=pack-zh-TW.json=pack-zh-TW.json",
        "--include-data-files=pack-i18n.json=pack-i18n.json",
        # v3.8.32 · 本地无损超分（Real-ESRGAN）：exe + models + 运行时 DLL 一起带进产物。
        # 注意不能用 --include-data-dir=esrgan=esrgan：Nuitka 会把 .exe/.dll/.bin 当
        # 二进制跳过，只把 .param 打进去。这里逐文件显式声明，强制全部带走。
        "--include-data-files=esrgan/realesrgan-ncnn-vulkan.exe=esrgan/realesrgan-ncnn-vulkan.exe",
        "--include-data-files=esrgan/vcomp140.dll=esrgan/vcomp140.dll",
        "--include-data-files=esrgan/models/realesrgan-x4plus.bin=esrgan/models/realesrgan-x4plus.bin",
        "--include-data-files=esrgan/models/realesrgan-x4plus.param=esrgan/models/realesrgan-x4plus.param",
        # pywebview 的 WebView2 互操作 DLL、pythonnet 的 Python.Runtime.dll、
        # clr_loader 的 ClrLoader.dll 都是包内数据，不显式带上运行时会找不到。
        "--include-package-data=webview",
        "--include-package-data=pythonnet",
        "--include-package-data=clr_loader",
        "--include-package=vtracer",
        "--include-module=storage",
        "--include-module=clr",
        "--output-filename=无限画布.exe",
        "--output-dir=dist_nuitka",
        "server.py",
    ]
    # v3.17 · 离线星穹昼宵首页（proto/home/**）：
    # 含 156 张古版塔罗原画后总计 300+ 文件，逐文件传 --include-data-files 会超 Windows 32KB CreateProcess 上限 (WinError 206)。
    # 改用 --include-data-dir=home=home，并在编译完成后对 proto/home/** 做 100% 逐文件核对与缺失补齐（零遗漏且兼容 CI）。
    home_dir = PROTO / "home"
    if not home_dir.is_dir():
        raise SystemExit("缺少离线首页目录：%s" % home_dir)
    if (home_dir / "tiangong").exists():
        raise SystemExit("检测到已废弃的天工主题目录，请先清理：%s" % (home_dir / "tiangong"))
    home_files = sorted(p for p in home_dir.rglob("*") if p.is_file())
    if not home_files:
        raise SystemExit("离线首页目录为空：%s" % home_dir)
    args = args[:-1] + ["--include-data-dir=home=home"] + [args[-1]]
    log("已挂载离线星穹昼宵首页目录：%d 个文件（含 156 张古版原画 / .woff2 / 贴图）" % len(home_files))
    # v3.12.12 · LICENSE / NOTICE.md 以根目录为准，编译前同步进 proto/，
    # 避免 proto 下的副本改着改着就和根目录分叉（include-data-files 的 cwd 是 proto）。
    for _name in ("LICENSE", "NOTICE.md", "PRIVACY.md"):
        _src = ROOT / _name
        if not _src.is_file():
            raise SystemExit("缺少 %s（根目录）" % _src)
        shutil.copyfile(str(_src), str(PROTO / _name))
    log("已同步 LICENSE / NOTICE.md / PRIVACY.md 到 proto/（数据文件源）")
    log("Nuitka 编译中（首次会下载 MinGW，之后走缓存）…")
    r = subprocess.run(args, cwd=str(PROTO))
    if r.returncode != 0:
        raise SystemExit("Nuitka 编译失败（退出码 %d）" % r.returncode)

    built = OUT_DIR / "server.dist"
    if not (built / "无限画布.exe").is_file():
        raise SystemExit("没有找到编译产物：%s" % (built / "无限画布.exe"))

    # 逐文件核对 proto/home/** 100% 落位到 built/home/**（防止 Nuitka 跳过任何特殊后缀资源）
    synced = 0
    for hf in home_files:
        rel = hf.relative_to(PROTO)
        dst = built / rel
        if not dst.is_file() or dst.stat().st_size != hf.stat().st_size:
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(str(hf), str(dst))
            synced += 1
    log("已核对离线首页资源：%d / %d 个文件完整就绪（补齐 %d 个）" % (len(home_files), len(home_files), synced))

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
