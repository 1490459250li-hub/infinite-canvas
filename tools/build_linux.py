# -*- coding: utf-8 -*-
"""Linux 桌面包构建脚本（Nuitka standalone + GLIBC <= 2.35 门禁 + .AppImage + .deb）。

推荐在 ubuntu:22.04（glibc 2.35）容器内运行，确保产物兼容 Ubuntu 22.04/24.04/26.04、Debian 12+、Fedora 与 Arch。

用法：
    python3 tools/build_linux.py
    python3 tools/build_linux.py --skip-appimage
"""

from __future__ import annotations

import argparse
import json
import os
import re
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

_GLIBC_RE = re.compile(r"GLIBC_(\d+)\.(\d+)(?:\.(\d+))?")


def log(msg: str) -> None:
    print("[build_linux] " + msg, flush=True)


def parse_max_glibc_version(readelf_output: str) -> tuple[int, int]:
    """从 readelf -V 输出中解析最高所需的 GLIBC_(major, minor) 版本。"""
    best = (0, 0)
    for m in _GLIBC_RE.finditer(readelf_output or ""):
        ver = (int(m.group(1)), int(m.group(2)))
        if ver > best:
            best = ver
    return best


def assert_glibc_floor(elf_path: Path, max_allowed: tuple[int, int] = (2, 35)) -> tuple[int, int]:
    """校验 ELF 二进制所需的最高 GLIBC 版本不超过 max_allowed（默认 2.35）。"""
    elf_path = Path(elf_path)
    if not elf_path.is_file():
        raise FileNotFoundError("找不到待检测 ELF 文件：%s" % elf_path)
    proc = subprocess.run(
        ["readelf", "-V", str(elf_path)],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError("readelf 执行失败（rc=%s）：%s" % (proc.returncode, proc.stderr))
    found = parse_max_glibc_version(proc.stdout)
    if found > max_allowed:
        raise RuntimeError(
            "ELF %s 依赖 GLIBC_%d.%d，超过允许基线 GLIBC_%d.%d（请改用 ubuntu:22.04 容器编译）"
            % (elf_path.name, found[0], found[1], max_allowed[0], max_allowed[1])
        )
    return found


def nuitka_linux_cmd(py: str) -> list[str]:
    """构造 Linux 打包版 Nuitka 命令（明确排除 pywebview / PyGObject，走 Chromium --app 主壳）。"""
    return [
        py,
        "-m",
        "nuitka",
        "--standalone",
        "--assume-yes-for-downloads",
        "--remove-output",
        "--disable-cache=ccache",
        *bundle_manifest.nuitka_common_data_args(),
        "--include-package=vtracer",
        "--include-module=storage",
        "--include-module=platform_os",
        "--output-filename=infinite-canvas",
        "--output-dir=dist_linux",
        "server.py",
    ]


def _desktop_entry_text(exec_cmd: str, version: str) -> str:
    return (
        "[Desktop Entry]\n"
        "Type=Application\n"
        "Name=无限画布\n"
        "Name[en]=Infinite Canvas\n"
        "GenericName=AI Creative Canvas\n"
        "Comment=Local-first AI creative canvas workspace\n"
        "Exec=%s %%U\n"
        "Icon=infinite-canvas\n"
        "Terminal=false\n"
        "Categories=Graphics;2DGraphics;Development;\n"
        "StartupWMClass=infinite-canvas\n"
        "X-AppImage-Version=%s\n"
    ) % (exec_cmd, version)


def stage_appdir(dist_dir: Path, appdir: Path, icon_src: Path, version: str) -> Path:
    """按 AppImage 标准布局组装 AppDir。"""
    dist_dir = Path(dist_dir)
    appdir = Path(appdir)
    if appdir.exists():
        shutil.rmtree(appdir)
    payload_dst = appdir / "usr" / "bin" / "infinite-canvas"
    payload_dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(str(dist_dir), str(payload_dst), symlinks=True)

    apprun = appdir / "AppRun"
    apprun.write_text(
        "#!/bin/sh\n"
        'HERE="$(dirname "$(readlink -f "$0")")"\n'
        'export APPDIR="$HERE"\n'
        'export PATH="$HERE/usr/bin/infinite-canvas:$PATH"\n'
        'exec "$HERE/usr/bin/infinite-canvas/infinite-canvas" "$@"\n',
        encoding="utf-8",
        newline="\n",
    )
    os.chmod(apprun, 0o755)

    (appdir / "infinite-canvas.desktop").write_text(
        _desktop_entry_text("infinite-canvas", version),
        encoding="utf-8",
        newline="\n",
    )
    icon_dst = appdir / "infinite-canvas.png"
    shutil.copy2(str(icon_src), str(icon_dst))
    shutil.copy2(str(icon_src), str(appdir / ".DirIcon"))
    return appdir


def build_deb_package(dist_dir: Path, out_deb: Path, icon_src: Path, version: str) -> Path:
    """使用 dpkg-deb 打包标准 Debian/Ubuntu .deb 安装包（含 /opt/infinite-canvas/.deb-install 标记）。"""
    dist_dir = Path(dist_dir)
    out_deb = Path(out_deb)
    out_deb.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="ic-deb-stage-") as td:
        stage = Path(td) / "pkg"
        opt_dst = stage / "opt" / "infinite-canvas"
        opt_dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(str(dist_dir), str(opt_dst), symlinks=True)

        # 供运行时 platform_os.linux_install_kind() 识别 .deb 安装来源
        (opt_dst / ".deb-install").write_text("deb\n", encoding="utf-8", newline="\n")

        usr_bin = stage / "usr" / "bin"
        usr_bin.mkdir(parents=True, exist_ok=True)
        os.symlink("/opt/infinite-canvas/infinite-canvas", str(usr_bin / "infinite-canvas"))

        apps_dir = stage / "usr" / "share" / "applications"
        apps_dir.mkdir(parents=True, exist_ok=True)
        (apps_dir / "infinite-canvas.desktop").write_text(
            _desktop_entry_text("/usr/bin/infinite-canvas", version),
            encoding="utf-8",
            newline="\n",
        )

        icon_dir = stage / "usr" / "share" / "icons" / "hicolor" / "256x256" / "apps"
        icon_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(str(icon_src), str(icon_dir / "infinite-canvas.png"))

        total_bytes = sum(p.stat().st_size for p in stage.rglob("*") if p.is_file() and not p.is_symlink())
        installed_kb = max(1, (total_bytes + 1023) // 1024)

        debian_dir = stage / "DEBIAN"
        debian_dir.mkdir(parents=True, exist_ok=True)
        control = (
            "Package: infinite-canvas\n"
            "Version: %s\n"
            "Section: graphics\n"
            "Priority: optional\n"
            "Architecture: amd64\n"
            "Installed-Size: %d\n"
            "Maintainer: Infinite Canvas Contributors <noreply@github.com>\n"
            "Recommends: chromium | google-chrome-stable | chromium-browser, zenity | kdialog, libvulkan1\n"
            "Description: Infinite Canvas - local-first AI creative workspace\n"
            " Infinite Canvas is a local-first AI image and creative canvas desktop app\n"
            " with offline SQLite storage, vectorization (vtracer), and Real-ESRGAN upscaling.\n"
        ) % (version, installed_kb)
        (debian_dir / "control").write_text(control, encoding="utf-8", newline="\n")

        subprocess.run(
            ["dpkg-deb", "--build", "--root-owner-group", str(stage), str(out_deb)],
            check=True,
        )
    return out_deb


def _prepare_esrgan_linux(cache_dir: Path) -> Path:
    spec = bundle_manifest.UPSTREAM_ARCHIVES["esrgan-linux"]
    zip_path = bundle_manifest.download_verified(
        spec["url"],
        spec["sha256"],
        cache_dir / "realesrgan-ncnn-vulkan-20220424-ubuntu.zip",
    )
    out_bin = PROTO / "esrgan" / "realesrgan-ncnn-vulkan"
    out_bin.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path) as zf:
        member = next(
            (i.filename for i in zf.infolist()
             if i.filename.endswith("realesrgan-ncnn-vulkan") and not i.is_dir()),
            None,
        )
        if not member:
            raise RuntimeError("Linux Real-ESRGAN 压缩包缺少可执行文件")
        out_bin.write_bytes(zf.read(member))
    os.chmod(out_bin, 0o755)
    log("已就绪 Linux Real-ESRGAN：%s (%.1f MB)" % (out_bin, out_bin.stat().st_size / 1048576))
    return out_bin


def _build_appimage(appdir: Path, out_appimage: Path, cache_dir: Path) -> Path:
    spec = bundle_manifest.UPSTREAM_ARCHIVES["appimagetool-x86_64"]
    tool = bundle_manifest.download_verified(
        spec["url"],
        spec["sha256"],
        cache_dir / "appimagetool-x86_64.AppImage",
    )
    os.chmod(tool, 0o755)
    out_appimage.parent.mkdir(parents=True, exist_ok=True)
    if out_appimage.exists():
        out_appimage.unlink()
    env = dict(os.environ, ARCH="x86_64")
    subprocess.run(
        [str(tool), "--appimage-extract-and-run", str(appdir), str(out_appimage)],
        env=env,
        check=True,
    )
    os.chmod(out_appimage, 0o755)
    return out_appimage


def _write_sha_meta(out_dir: Path, artifact: Path, version: str, kind: str) -> None:
    sha = bundle_manifest.sha256_file(artifact)
    meta = {
        "file": artifact.name,
        "version": version,
        "kind": kind,
        "sha256": sha,
        "size": artifact.stat().st_size,
    }
    (out_dir / (artifact.name + ".sha256.json")).write_text(
        json.dumps(meta, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="构建无限画布 Linux .AppImage 与 .deb")
    ap.add_argument("--skip-nuitka", action="store_true", help="跳过 Nuitka 编译（复用已有 dist）")
    ap.add_argument("--skip-appimage", action="store_true", help="跳过 AppImage 打包（仅构建 .deb）")
    ap.add_argument("--max-glibc", default="2.35", help="允许的最高 GLIBC 版本（默认 2.35）")
    args = ap.parse_args(argv)

    parts = [int(x) for x in args.max_glibc.split(".")[:2]]
    max_glibc = (parts[0], parts[1])
    version = bundle_manifest.read_app_version(ROOT)
    out_dir = PROTO / "dist" / "linux"
    out_dir.mkdir(parents=True, exist_ok=True)
    cache_dir = ROOT / "build" / "cache"
    dist_dir = out_dir / "infinite-canvas"
    icon_src = ROOT / "tools" / "icon-src.png"

    bundle_manifest.sync_root_docs(ROOT, PROTO)
    esrgan_bin = _prepare_esrgan_linux(cache_dir)

    if not args.skip_nuitka:
        cmd = nuitka_linux_cmd(sys.executable)
        log("Nuitka 编译 Linux standalone（version=%s）…" % version)
        subprocess.run(cmd, cwd=str(PROTO), check=True)
        built = PROTO / "dist_linux" / "server.dist"
        if not (built / "infinite-canvas").is_file():
            raise SystemExit("未找到 Nuitka Linux 编译产物：%s" % built)
        if dist_dir.exists():
            shutil.rmtree(dist_dir)
        shutil.move(str(built), str(dist_dir))

    if not (dist_dir / "infinite-canvas").is_file():
        raise SystemExit("缺少 Linux dist 主程序：%s" % dist_dir)

    total_home, synced = bundle_manifest.sync_home_tree(PROTO, dist_dir)
    log("已核对离线首页资源：%d / %d（补齐 %d）" % (total_home, total_home, synced))

    shutil.copy2(str(PROTO / "update.json"), str(dist_dir / "update.json"))
    dst_esrgan = dist_dir / "esrgan" / "realesrgan-ncnn-vulkan"
    dst_esrgan.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(str(esrgan_bin), str(dst_esrgan))
    os.chmod(dst_esrgan, 0o755)
    os.chmod(dist_dir / "infinite-canvas", 0o755)

    glibc_ver = assert_glibc_floor(dist_dir / "infinite-canvas", max_allowed=max_glibc)
    log("GLIBC 门禁通过：最高依赖 GLIBC_%d.%d <= %d.%d" % (glibc_ver[0], glibc_ver[1], max_glibc[0], max_glibc[1]))

    check_bundle.verify_bundle_dir(dist_dir, ROOT, "linux", require_esrgan=True)

    appdir = out_dir / "InfiniteCanvas.AppDir"
    stage_appdir(dist_dir, appdir, icon_src, version)
    if not args.skip_appimage:
        out_appimg = out_dir / ("Infinite-Canvas-%s-linux-x86_64.AppImage" % version)
        _build_appimage(appdir, out_appimg, cache_dir)
        _write_sha_meta(out_dir, out_appimg, version, "appimage")
        log("完成 AppImage：%s (%.1f MB)" % (out_appimg, out_appimg.stat().st_size / 1048576))

    out_deb = out_dir / ("infinite-canvas_%s_amd64.deb" % version)
    build_deb_package(dist_dir, out_deb, icon_src, version)
    _write_sha_meta(out_dir, out_deb, version, "deb")
    log("完成 .deb：%s (%.1f MB)" % (out_deb, out_deb.stat().st_size / 1048576))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
