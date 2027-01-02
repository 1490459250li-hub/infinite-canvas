# -*- coding: utf-8 -*-
"""《无限画布》跨平台 OS 抽象层（纯 Python 3.12 标准库）。

集中封装所有操作系统相关行为：
  - 平台 / 架构 / Linux 安装形态 / 多平台更新资产键；
  - 标准化 per-user 数据目录解析与历史目录无损迁移；
  - POSIX 原生密钥保护（oskey:v1: = 0o600 .master.key + 硬件/机器 ID + uid）；
  - 系统「另存为」对话框（pywebview / osascript / zenity / kdialog）；
  - Real-ESRGAN 与 Chromium/Snap 浏览器探测；
  - 目录打开、信息弹窗、已有实例窗口置前。
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import pathlib
import platform
import re
import secrets
import shutil
import stat
import subprocess
import sys
import threading

OSKEY_PREFIX = "oskey:v1:"
DIALOG_UNAVAILABLE = object()

_MACHINE_ID_CACHE: dict[str, str] = {}
_MACHINE_ID_LOCK = threading.Lock()
_MASTER_KEY_LOCK = threading.Lock()

_LINUX_CHROMIUM_CANDIDATES = (
    "google-chrome",
    "google-chrome-stable",
    "microsoft-edge",
    "brave-browser",
    "chromium",
    "chromium-browser",
    "vivaldi",
)

_MACOS_CHROMIUM_CANDIDATES = (
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
)


def platform_id() -> str:
    """返回规范化平台标识：'win' | 'darwin' | 'linux'。"""
    p = (sys.platform or "").lower()
    if p.startswith("win"):
        return "win"
    if p == "darwin":
        return "darwin"
    return "linux"


def arch_id() -> str:
    """返回规范化 CPU 架构标识：'x64' | 'arm64'。"""
    m = (platform.machine() or "").strip().lower()
    if m in ("arm64", "aarch64") or m.startswith(("arm64", "aarch64")):
        return "arm64"
    return "x64"


def linux_install_kind(exe_path: str | None = None, env: dict | None = None) -> str:
    """判断 Linux 运行形态：'appimage' | 'deb' | 'portable'。"""
    env_map = os.environ if env is None else env
    if str(env_map.get("APPIMAGE") or "").strip():
        return "appimage"

    exe = exe_path if exe_path is not None else sys.executable
    candidate_dirs: list[str] = []
    if exe:
        raw_norm = str(exe).replace("\\", "/")
        if raw_norm == "/opt/infinite-canvas" or raw_norm.startswith("/opt/infinite-canvas/"):
            return "deb"
        raw_paths = [os.path.abspath(exe)]
        try:
            real_exe = os.path.realpath(exe)
            if real_exe not in raw_paths:
                raw_paths.append(real_exe)
        except OSError:
            pass
        for p in raw_paths:
            norm = p.replace("\\", "/")
            if norm == "/opt/infinite-canvas" or norm.startswith("/opt/infinite-canvas/"):
                return "deb"
            d = p if os.path.isdir(p) else os.path.dirname(p)
            if d and d not in candidate_dirs:
                candidate_dirs.append(d)

    for d in candidate_dirs:
        if os.path.isfile(os.path.join(d, ".deb-install")):
            return "deb"
    return "portable"


def update_asset_key(
    plat: str | None = None,
    arch: str | None = None,
    install_kind: str | None = None,
) -> str:
    """返回 update.json assets 键：win-x64 / darwin-arm64 / darwin-x64 / linux-x64 / linux-x64-deb。"""
    p = (plat or platform_id()).strip().lower()
    if p.startswith("win"):
        return "win-x64"
    if p == "darwin":
        a = (arch or arch_id()).strip().lower()
        return "darwin-arm64" if a in ("arm64", "aarch64") else "darwin-x64"
    kind = (install_kind or linux_install_kind()).strip().lower()
    if kind == "deb":
        return "linux-x64-deb"
    return "linux-x64"


def _merge_missing_files(src: str, dst: str) -> None:
    """将 src 中缺失的文件无损复制到 dst，绝不覆盖 dst 已有文件。"""
    if not os.path.isdir(src):
        return
    try:
        src_real = os.path.realpath(src)
        dst_real = os.path.realpath(dst)
    except OSError:
        src_real = os.path.abspath(src)
        dst_real = os.path.abspath(dst)
    if src_real == dst_real or dst_real.startswith(src_real + os.sep):
        return
    try:
        os.makedirs(dst, exist_ok=True)
    except OSError:
        return
    for root, _dirs, files in os.walk(src):
        rel = os.path.relpath(root, src)
        dst_root = dst if rel == "." else os.path.join(dst, rel)
        try:
            os.makedirs(dst_root, exist_ok=True)
        except OSError:
            continue
        for fn in files:
            src_f = os.path.join(root, fn)
            dst_f = os.path.join(dst_root, fn)
            if os.path.exists(dst_f):
                continue
            try:
                shutil.copy2(src_f, dst_f)
            except OSError:
                pass


def _migrate_dir(src: str, dst: str, *, allow_rename: bool) -> None:
    """将旧目录内容迁入目标目录：allow_rename=True 且目标尚不存在时尝试 rename，否则无损合并。"""
    if not os.path.isdir(src):
        return
    try:
        src_real = os.path.realpath(src)
        dst_real = os.path.realpath(dst)
    except OSError:
        src_real = os.path.abspath(src)
        dst_real = os.path.abspath(dst)
    if src_real == dst_real or dst_real.startswith(src_real + os.sep):
        return
    if allow_rename and not os.path.exists(dst):
        parent = os.path.dirname(dst)
        try:
            if parent:
                os.makedirs(parent, exist_ok=True)
            os.rename(src, dst)
            return
        except OSError:
            pass
    _merge_missing_files(src, dst)


def resolve_data_dir(
    app_dir_name: str = "InfiniteCanvas",
    legacy_names: tuple[str, ...] = ("SenseNovaCanvas",),
    plat: str | None = None,
    env: dict | None = None,
    home: str | None = None,
) -> str:
    """解析并确保 per-user 可写数据目录，自动无损迁移历史目录，POSIX 强制 0o700。

    兼容性约定：若 env 中显式设置了非空 LOCALAPPDATA（Windows 真实环境，或 Linux/macOS CI
    中既有单测用于隔离数据目录），优先在 LOCALAPPDATA 下建立目录并迁移 legacy_names。
    """
    p = (plat or platform_id()).strip().lower()
    env_map = os.environ if env is None else env
    home_dir = home if home is not None else os.path.expanduser("~")
    local_app = str(env_map.get("LOCALAPPDATA") or "").strip()

    legacy_sources: list[tuple[str, bool]] = []
    if local_app or p.startswith("win"):
        base = local_app or home_dir
        target = os.path.join(base, app_dir_name)
        for name in legacy_names:
            if name:
                legacy_sources.append((os.path.join(base, name), True))
    elif p == "darwin":
        base = os.path.join(home_dir, "Library", "Application Support")
        target = os.path.join(base, app_dir_name)
        legacy_sources.append((os.path.join(home_dir, app_dir_name), False))
        for name in legacy_names:
            if name:
                legacy_sources.append((os.path.join(home_dir, name), False))
                legacy_sources.append((os.path.join(base, name), False))
    else:
        xdg = str(env_map.get("XDG_DATA_HOME") or "").strip()
        if xdg:
            base = os.path.expanduser(xdg)
        else:
            base = os.path.join(home_dir, ".local", "share")
        target = os.path.join(base, app_dir_name)
        legacy_sources.append((os.path.join(home_dir, app_dir_name), False))
        for name in legacy_names:
            if name:
                legacy_sources.append((os.path.join(home_dir, name), False))
                legacy_sources.append((os.path.join(base, name), False))

    try:
        seen: set[str] = set()
        for src, allow_rename in legacy_sources:
            key = os.path.abspath(src)
            if key in seen:
                continue
            seen.add(key)
            _migrate_dir(src, target, allow_rename=allow_rename)
        os.makedirs(target, exist_ok=True)
        if os.name != "nt" and os.path.abspath(target) != os.path.abspath(home_dir):
            try:
                os.chmod(target, 0o700)
            except OSError:
                pass
    except OSError:
        target = home_dir
    return target


def posix_machine_id(plat: str | None = None) -> str:
    """获取并缓存 POSIX 宿主机稳定标识（macOS IOPlatformUUID / Linux machine-id / 主机名兜底）。"""
    p = (plat or platform_id()).strip().lower()
    with _MACHINE_ID_LOCK:
        hit = _MACHINE_ID_CACHE.get(p)
        if hit:
            return hit

    val = ""
    if p == "darwin":
        try:
            proc = subprocess.run(
                ["ioreg", "-rd1", "-c", "IOPlatformExpertDevice"],
                capture_output=True,
                text=True,
                timeout=5,
            )
            if proc.returncode == 0 and proc.stdout:
                m = re.search(r'"IOPlatformUUID"\s*=\s*"([^"]+)"', proc.stdout)
                if m:
                    val = m.group(1).strip()
        except Exception:
            val = ""
    elif p == "linux":
        for path in ("/etc/machine-id", "/var/lib/dbus/machine-id"):
            try:
                txt = pathlib.Path(path).read_text(encoding="utf-8", errors="ignore").strip()
                if txt:
                    val = txt.splitlines()[0].strip()
                    break
            except OSError:
                continue

    if not val:
        val = (platform.node() or os.environ.get("HOSTNAME") or "posix-host").strip() or "posix-host"

    with _MACHINE_ID_LOCK:
        _MACHINE_ID_CACHE[p] = val
    return val


def _stream_mask(key: bytes, nonce: bytes, length: int) -> bytes:
    """HMAC-SHA256 计数器模式伪随机流掩码（与 server._stream_mask 同构）。"""
    out = bytearray()
    counter = 0
    while len(out) < length:
        block = hmac.new(key, nonce + counter.to_bytes(4, "big"), hashlib.sha256).digest()
        out.extend(block)
        counter += 1
    return bytes(out[:length])


def _derive_oskey(master_key: bytes, salt: bytes, machine_id: str, uid: int) -> bytes:
    msg = (
        b"oskey:v1|"
        + salt
        + b"|"
        + str(machine_id).encode("utf-8")
        + b"|"
        + str(int(uid)).encode("ascii")
    )
    return hmac.new(master_key, msg, hashlib.sha256).digest()


def _read_master_key(data_dir_path: str) -> bytes | None:
    if not data_dir_path:
        return None
    key_path = os.path.join(data_dir_path, ".master.key")
    try:
        with open(key_path, "rb") as fh:
            raw = fh.read(64)
    except OSError:
        return None
    if len(raw) != 32:
        return None
    return raw


def _get_or_create_master_key(data_dir_path: str) -> bytes:
    if not data_dir_path:
        raise ValueError("data_dir_path is required")
    os.makedirs(data_dir_path, exist_ok=True)
    if os.name != "nt":
        try:
            os.chmod(data_dir_path, 0o700)
        except OSError:
            pass
    key_path = os.path.join(data_dir_path, ".master.key")
    with _MASTER_KEY_LOCK:
        try:
            fd = os.open(key_path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        except FileExistsError:
            with open(key_path, "rb") as fh:
                raw = fh.read(64)
            if len(raw) != 32:
                raise ValueError(
                    "corrupted .master.key (expected 32 bytes, got %d)" % len(raw)
                )
            if os.name != "nt":
                try:
                    os.chmod(key_path, 0o600)
                except OSError:
                    pass
            return raw

        new_key = secrets.token_bytes(32)
        try:
            fh = os.fdopen(fd, "wb")
        except Exception:
            try:
                os.close(fd)
            except OSError:
                pass
            raise
        with fh:
            fh.write(new_key)
            fh.flush()
        if os.name != "nt":
            try:
                os.chmod(key_path, 0o600)
            except OSError:
                pass
        return new_key


def encrypt_oskey_secret(
    plaintext: str,
    data_dir_path: str,
    machine_id: str | None = None,
    uid: int | None = None,
) -> str:
    """使用 oskey:v1: 方案加密密钥（0o600 .master.key + machine_id + uid + 16B HMAC 认证）。"""
    master_key = _get_or_create_master_key(data_dir_path)
    mid = posix_machine_id() if machine_id is None else str(machine_id)
    eff_uid = (os.getuid() if hasattr(os, "getuid") else 0) if uid is None else int(uid)
    salt = secrets.token_bytes(16)
    nonce = secrets.token_bytes(16)
    key = _derive_oskey(master_key, salt, mid, eff_uid)
    data = plaintext.encode("utf-8")
    mask = _stream_mask(key, nonce, len(data))
    body = bytes(a ^ b for a, b in zip(data, mask))
    tag = hmac.new(key, nonce + body, hashlib.sha256).digest()[:16]
    return OSKEY_PREFIX + base64.urlsafe_b64encode(salt + nonce + tag + body).decode("ascii")


def decrypt_oskey_secret(
    payload: str,
    data_dir_path: str,
    machine_id: str | None = None,
    uid: int | None = None,
) -> str | None:
    """解密 oskey:v1: 密文；密钥文件缺失/损坏、跨机/跨用户或密文被篡改均安全返回 None。"""
    s = str(payload or "").strip()
    if not s.startswith(OSKEY_PREFIX):
        return None
    master_key = _read_master_key(data_dir_path)
    if master_key is None:
        return None
    try:
        raw = base64.urlsafe_b64decode(s[len(OSKEY_PREFIX):].encode("ascii"))
    except Exception:
        return None
    if len(raw) < 48:
        return None
    salt, nonce, tag, body = raw[:16], raw[16:32], raw[32:48], raw[48:]
    mid = posix_machine_id() if machine_id is None else str(machine_id)
    eff_uid = (os.getuid() if hasattr(os, "getuid") else 0) if uid is None else int(uid)
    key = _derive_oskey(master_key, salt, mid, eff_uid)
    expected = hmac.new(key, nonce + body, hashlib.sha256).digest()[:16]
    if not hmac.compare_digest(expected, tag):
        return None
    mask = _stream_mask(key, nonce, len(body))
    try:
        return bytes(a ^ b for a, b in zip(body, mask)).decode("utf-8")
    except UnicodeDecodeError:
        return None


def native_dialog_available(window=None, plat: str | None = None) -> bool:
    """探测当前运行环境是否存在可用的系统原生「另存为」对话框后端。"""
    p = (plat or platform_id()).strip().lower()
    if p.startswith("win"):
        return True
    if window is not None and hasattr(window, "create_file_dialog"):
        return True
    if p == "darwin":
        return bool(shutil.which("osascript"))
    if p == "linux":
        return bool(shutil.which("zenity") or shutil.which("kdialog"))
    return False


def _ensure_ext(path: str, ext: str) -> str:
    if not path or not ext:
        return path
    base = os.path.basename(path)
    if "." not in base:
        return "%s.%s" % (path, ext)
    return path


def save_file_dialog(
    window,
    default_name: str,
    ext: str,
    label: str = "文件",
) -> str | None | object:
    """跨平台系统「另存为」对话框。

    返回：
      - 非空 str：用户选择的完整保存路径；
      - ""：用户取消；
      - DIALOG_UNAVAILABLE：当前环境无可用原生对话框后端（调用方回退浏览器 Blob 下载）。
    """
    clean_ext = (ext or "png").strip().lstrip(".").lower() or "png"
    clean_label = (label or "文件").strip() or "文件"
    fname = (default_name or ("导出." + clean_ext)).strip() or ("导出." + clean_ext)
    if clean_ext and not fname.lower().endswith("." + clean_ext):
        fname = "%s.%s" % (fname, clean_ext)

    # 1. 活跃 pywebview 窗口优先（macOS Cocoa NSSavePanel / Linux GTK GtkFileChooserNative）
    if window is not None and hasattr(window, "create_file_dialog"):
        try:
            save_kind = 20
            try:
                import webview  # type: ignore[import-not-found]
                save_kind = getattr(
                    webview,
                    "SAVE_DIALOG",
                    getattr(getattr(webview, "FileDialog", None), "SAVE", 20),
                )
            except Exception:
                pass
            file_types = (
                "%s (*.%s)" % (clean_label, clean_ext),
                "All files (*.*)",
            )
            res = window.create_file_dialog(
                save_kind,
                directory="",
                save_filename=fname,
                file_types=file_types,
            )
            if res is None:
                return ""
            if isinstance(res, (tuple, list)):
                chosen = str(res[0]).strip() if res and res[0] else ""
            else:
                chosen = str(res).strip()
            return _ensure_ext(chosen, clean_ext) if chosen else ""
        except Exception:
            pass

    p = platform_id()
    if p == "darwin":
        osa = shutil.which("osascript")
        if not osa:
            return DIALOG_UNAVAILABLE
        script = (
            "on run argv\n"
            "  set p to item 1 of argv\n"
            "  set d to item 2 of argv\n"
            "  return POSIX path of (choose file name with prompt p default name d)\n"
            "end run"
        )
        try:
            proc = subprocess.run(
                [osa, "-e", script, "--", "选择保存位置", fname],
                capture_output=True,
                text=True,
                timeout=300,
            )
        except Exception:
            return DIALOG_UNAVAILABLE
        if proc.returncode == 0:
            chosen = (proc.stdout or "").strip()
            return _ensure_ext(chosen, clean_ext) if chosen else ""
        err = proc.stderr or ""
        if "-128" in err or "User canceled" in err:
            return ""
        return DIALOG_UNAVAILABLE

    if p == "linux":
        zenity = shutil.which("zenity")
        if zenity:
            cmd = [
                zenity,
                "--file-selection",
                "--save",
                "--confirm-overwrite",
                "--title=选择保存位置",
                "--filename=%s" % fname,
                "--file-filter=%s (*.%s) | *.%s" % (clean_label, clean_ext, clean_ext),
                "--file-filter=All files | *",
            ]
            try:
                proc = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
                if proc.returncode == 0:
                    chosen = (proc.stdout or "").strip()
                    return _ensure_ext(chosen, clean_ext) if chosen else ""
                if proc.returncode in (1, 5):
                    return ""
            except Exception:
                pass

        kdialog = shutil.which("kdialog")
        if kdialog:
            flt = "*.%s | %s (*.%s)" % (clean_ext, clean_label, clean_ext)
            cmd = [kdialog, "--getsavefilename", fname, flt, "--title", "选择保存位置"]
            try:
                proc = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
                if proc.returncode == 0:
                    chosen = (proc.stdout or "").strip()
                    return _ensure_ext(chosen, clean_ext) if chosen else ""
                if proc.returncode == 1:
                    return ""
            except Exception:
                pass
        return DIALOG_UNAVAILABLE

    return DIALOG_UNAVAILABLE


def find_esrgan_binary(asset_fn, plat: str | None = None) -> tuple[str, str]:
    """定位 realesrgan-ncnn-vulkan 可执行文件与 models 目录；POSIX 自动补齐 0o111 执行位。"""
    p = (plat or platform_id()).strip().lower()
    bin_name = "realesrgan-ncnn-vulkan.exe" if p.startswith("win") else "realesrgan-ncnn-vulkan"
    exe = asset_fn(os.path.join("esrgan", bin_name)) or ""
    if not exe:
        return "", ""

    if not p.startswith("win") and os.name != "nt" and os.path.isfile(exe):
        try:
            mode = stat.S_IMODE(os.stat(exe).st_mode)
            if (mode & 0o111) != 0o111:
                os.chmod(exe, mode | 0o111)
        except OSError:
            pass

    models_dir = ""
    sibling = os.path.join(os.path.dirname(exe), "models")
    if os.path.isdir(sibling):
        models_dir = sibling
    else:
        cand = asset_fn(os.path.join("esrgan", "models")) or ""
        if cand and os.path.isdir(cand):
            models_dir = cand
    return exe, models_dir


def _is_snap_binary(path: str) -> bool:
    if not path:
        return False
    norm = path.replace("\\", "/")
    if norm.startswith("/snap/") or "/snap/" in norm:
        return True
    try:
        real = os.path.realpath(path).replace("\\", "/")
    except OSError:
        real = norm
    return (
        real.startswith("/snap/")
        or "/snap/" in real
        or real == "/usr/bin/snap"
        or os.path.basename(real) == "snap"
    )


def find_chromium_binary(plat: str | None = None) -> tuple[str, bool]:
    """查找系统 Chromium 系浏览器，返回 (exe_path, is_snap)；Linux 优先非 Snap 二进制。"""
    p = (plat or platform_id()).strip().lower()
    if p == "linux":
        snap_fallback = ""
        for name in _LINUX_CHROMIUM_CANDIDATES:
            found = shutil.which(name)
            if not found:
                continue
            if _is_snap_binary(found):
                if not snap_fallback:
                    snap_fallback = found
            else:
                return found, False
        if snap_fallback:
            return snap_fallback, True
        return "", False

    if p == "darwin":
        home_apps = os.path.expanduser("~/Applications")
        candidates = list(_MACOS_CHROMIUM_CANDIDATES) + [
            os.path.join(home_apps, "Google Chrome.app/Contents/MacOS/Google Chrome"),
            os.path.join(home_apps, "Microsoft Edge.app/Contents/MacOS/Microsoft Edge"),
            os.path.join(home_apps, "Brave Browser.app/Contents/MacOS/Brave Browser"),
            os.path.join(home_apps, "Chromium.app/Contents/MacOS/Chromium"),
        ]
        for cand in candidates:
            if os.path.isfile(cand):
                return cand, False
        return "", False

    # Windows fallback
    win_candidates: list[str] = []
    for root_var in ("PROGRAMFILES(X86)", "PROGRAMFILES", "LOCALAPPDATA"):
        root = os.environ.get(root_var)
        if not root:
            continue
        win_candidates.extend([
            os.path.join(root, "Microsoft", "Edge", "Application", "msedge.exe"),
            os.path.join(root, "Google", "Chrome", "Application", "chrome.exe"),
        ])
    for cand in win_candidates:
        if os.path.isfile(cand):
            return cand, False
    for name in ("msedge", "chrome"):
        found = shutil.which(name)
        if found:
            return found, False
    return "", False


def open_path(target: str) -> None:
    """用系统默认文件管理器或关联程序打开目录/文件。"""
    p = platform_id()
    if p == "win":
        os.startfile(target)  # type: ignore[attr-defined]
    elif p == "darwin":
        subprocess.Popen(["open", target])
    else:
        subprocess.Popen(["xdg-open", target])


def notify_dialog(title: str, message: str) -> bool:
    """跨平台轻量信息提示框；无 GUI 环境时回落到 stderr 并返回 False。"""
    if os.environ.get("SNC_NO_MSG"):
        return False
    p = platform_id()
    if p == "win":
        try:
            import ctypes
            ctypes.windll.user32.MessageBoxW(0, str(message), str(title), 0x40)
            return True
        except Exception:
            return False

    if p == "darwin":
        osa = shutil.which("osascript")
        if osa:
            script = (
                "on run argv\n"
                "  set t to item 1 of argv\n"
                "  set m to item 2 of argv\n"
                '  display dialog m with title t buttons {"OK"} default button "OK"\n'
                "end run"
            )
            try:
                proc = subprocess.run(
                    [osa, "-e", script, "--", str(title), str(message)],
                    capture_output=True,
                    text=True,
                    timeout=30,
                )
                return proc.returncode == 0
            except Exception:
                return False
        return False

    # Linux: zenity -> kdialog -> notify-send -> stderr
    zenity = shutil.which("zenity")
    if zenity:
        try:
            proc = subprocess.run(
                [zenity, "--info", "--title=%s" % title, "--text=%s" % message],
                capture_output=True,
                text=True,
                timeout=30,
            )
            if proc.returncode == 0:
                return True
        except Exception:
            pass

    kdialog = shutil.which("kdialog")
    if kdialog:
        try:
            proc = subprocess.run(
                [kdialog, "--title", str(title), "--msgbox", str(message)],
                capture_output=True,
                text=True,
                timeout=30,
            )
            if proc.returncode == 0:
                return True
        except Exception:
            pass

    notify_send = shutil.which("notify-send")
    if notify_send:
        try:
            proc = subprocess.run(
                [notify_send, str(title), str(message)],
                capture_output=True,
                text=True,
                timeout=10,
            )
            if proc.returncode == 0:
                return True
        except Exception:
            pass

    try:
        sys.stderr.write("[%s] %s\n" % (title, message))
    except Exception:
        pass
    return False


def focus_existing_instance(app_name: str) -> bool:
    """尽力将已运行的同应用窗口提到前台（macOS AppleScript / Linux wmctrl|xdotool）。"""
    p = platform_id()
    if p == "darwin":
        osa = shutil.which("osascript")
        if not osa:
            return False
        script = (
            "on run argv\n"
            "  tell application (item 1 of argv) to activate\n"
            "end run"
        )
        try:
            proc = subprocess.run(
                [osa, "-e", script, "--", str(app_name)],
                capture_output=True,
                text=True,
                timeout=5,
            )
            return proc.returncode == 0
        except Exception:
            return False

    if p == "linux":
        wmctrl = shutil.which("wmctrl")
        if wmctrl:
            try:
                proc = subprocess.run(
                    [wmctrl, "-a", str(app_name)],
                    capture_output=True,
                    text=True,
                    timeout=5,
                )
                if proc.returncode == 0:
                    return True
            except Exception:
                pass
        xdotool = shutil.which("xdotool")
        if xdotool:
            try:
                proc = subprocess.run(
                    [xdotool, "search", "--name", str(app_name), "windowactivate"],
                    capture_output=True,
                    text=True,
                    timeout=5,
                )
                if proc.returncode == 0:
                    return True
            except Exception:
                pass
        return False

    return False
