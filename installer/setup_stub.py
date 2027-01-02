# -*- coding: utf-8 -*-
"""无限画布 · 自解压安装器与独立卸载器（stub）

本文件不会单独分发：make_setup.py 会把它与 ui.html 一起打成单文件 exe，
然后在尾部附加程序本体 zip 与 40 字节尾标记（SNCSETUP）。
安装完成后，会将剥离尾部 zip 载荷的纯净 stub 写入安装目录作为 Uninstall.exe，
双击或从系统「应用和功能」卸载时启动同一套图形化卸载向导，彻底告别黑框批处理。

运行方式：
    无限画布-Setup-3.18.0.exe                 图形界面安装 / 就地升级
    无限画布-Setup-3.18.0.exe /S              静默安装（程序内一键更新用）
    无限画布-Setup-3.18.0.exe /S /D=路径      静默装到指定目录
    Uninstall.exe                             图形界面卸载（自动经临时副本执行，零目录残留）
    Uninstall.exe --uninstall /S              静默卸载（保留用户数据）
    python installer/setup_stub.py --preview  开发期预览向导界面（不写磁盘）

三条硬约束：
  1. **程序与用户数据分离**。画布存档与加密密钥在 %LOCALAPPDATA%\\InfiniteCanvas，
     升级或默认卸载均不删除；老版本 SenseNovaCanvas 目录会自动平滑迁入。
  2. **覆盖安装即升级**。payload 不含 .env，解压写入也跳过 .env，不会冲掉配置。
  3. **不留半截**。先解压至临时目录确认主程序完备，再写入目标目录；
     卸载经临时副本运行，确保程序目录完整清除不留空壳。
"""

from __future__ import annotations

import json
import locale
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import time
import zipfile

TAIL_MAGIC = b"SNCSETUP"
# magic(8) + 版本号(16, ASCII \0 补齐) + zip 起始偏移(8) + zip 字节数(8)
TAIL = struct.Struct("<8s16sQQ")

APP_NAME = "无限画布"
APP_EN_NAME = "Infinite Canvas"
APP_EXE = "无限画布.exe"
UNINSTALL_EXE = "Uninstall.exe"
LEGACY_UNINSTALL_CMD = "卸载无限画布.cmd"

DATA_DIR_NAME = "InfiniteCanvas"
LEGACY_DATA_DIR_NAME = "SenseNovaCanvas"
UNINSTALL_KEY = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\InfiniteCanvas"
LEGACY_UNINSTALL_KEY = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\SenseNovaCanvas"

SKIP_NAMES = {".env", ".env.bak"}


# ---------------------------------------------------------------- 路径与资源
def _self_path() -> str:
    if getattr(sys, "frozen", False):
        return os.path.abspath(sys.executable)
    return os.path.abspath(__file__)


def _bundle_dir() -> str:
    if getattr(sys, "frozen", False):
        return getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(sys.executable)))
    return os.path.dirname(os.path.abspath(__file__))


def _bundled_file(name: str) -> str:
    cands = [
        os.path.join(_bundle_dir(), name),
        os.path.join(os.path.dirname(os.path.abspath(__file__)), name),
        os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "proto", name),
        os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), name),
    ]
    for path in cands:
        if path and os.path.isfile(path):
            return path
    return ""


def _fmt_bytes(num: int) -> str:
    if num <= 0:
        return "0 B"
    val = float(num)
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if val < 1024.0 or unit == "TB":
            if unit in ("B", "KB"):
                return "%d %s" % (int(round(val)), unit)
            return "%.1f %s" % (val, unit)
        val /= 1024.0
    return "%d B" % num


def _dir_size(path: str, limit_files: int = 12000) -> int:
    if not path or not os.path.isdir(path):
        return 0
    total = 0
    count = 0
    for base, _dirs, files in os.walk(path):
        for fn in files:
            count += 1
            if count > limit_files:
                return total
            try:
                total += os.path.getsize(os.path.join(base, fn))
            except OSError:
                pass
    return total


# ---------------------------------------------------------------- 载荷解析
def payload_span(exe_path: str = "") -> tuple:
    """返回 (exe 路径, zip 起始偏移, zip 长度, 版本号)。"""
    exe = os.path.abspath(exe_path) if exe_path else _self_path()
    size_total = os.path.getsize(exe)
    if size_total < TAIL.size:
        raise RuntimeError("安装包文件不完整")
    with open(exe, "rb") as fh:
        fh.seek(-TAIL.size, os.SEEK_END)
        magic, ver, off, size = TAIL.unpack(fh.read(TAIL.size))
    if magic != TAIL_MAGIC:
        raise RuntimeError("当前文件不包含安装包载荷")
    if off <= 0 or size <= 0 or off + size > size_total:
        raise RuntimeError("安装包已损坏（载荷越界）")
    return exe, off, size, ver.rstrip(b"\0").decode("ascii", "replace")


def has_payload(exe_path: str = "") -> bool:
    try:
        payload_span(exe_path)
        return True
    except Exception:
        return False


def app_version() -> str:
    try:
        return payload_span()[3] or ""
    except Exception:
        return ""


def extract_payload(dest_zip: str, exe_path: str = "", progress_cb=None) -> None:
    """把尾部 zip 抽成独立文件 —— 直接让 zipfile 读 exe 会在 EOCD 偏移上踩坑。"""
    exe, off, size, _ver = payload_span(exe_path)
    done = 0
    with open(exe, "rb") as src, open(dest_zip, "wb") as dst:
        src.seek(off)
        left = size
        while left > 0:
            block = src.read(min(1 << 20, left))
            if not block:
                break
            dst.write(block)
            done += len(block)
            left -= len(block)
            if progress_cb and size > 0:
                progress_cb(done, size)
    if left != 0:
        raise RuntimeError("读取安装包载荷不完整")


def write_standalone_uninstaller(target: str, source_exe: str = "") -> str:
    """将安装包剥离尾部 zip 载荷后的纯净 stub 写入安装目录作为 Uninstall.exe。"""
    out_path = os.path.join(target, UNINSTALL_EXE)
    exe, off, _size, _ver = payload_span(source_exe)
    tmp_path = out_path + ".part"
    with open(exe, "rb") as src, open(tmp_path, "wb") as dst:
        left = off
        while left > 0:
            block = src.read(min(1 << 20, left))
            if not block:
                break
            dst.write(block)
            left -= len(block)
    if left != 0:
        try:
            os.remove(tmp_path)
        except OSError:
            pass
        raise RuntimeError("写入独立卸载程序失败")
    os.replace(tmp_path, out_path)
    return out_path


# ---------------------------------------------------------------- 环境与目录
def local_appdata() -> str:
    return os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")


def data_home() -> str:
    return os.path.join(local_appdata(), DATA_DIR_NAME)


def legacy_data_home() -> str:
    return os.path.join(local_appdata(), LEGACY_DATA_DIR_NAME)


def default_dir() -> str:
    """默认装到 %LOCALAPPDATA%\\Programs\\无限画布（不需要管理员权限）。"""
    return os.path.join(local_appdata(), "Programs", APP_NAME)


def migrate_legacy_data_dir() -> bool:
    """将旧版 SenseNovaCanvas 数据目录平滑迁入 InfiniteCanvas，绝不覆盖新目录已有文件。"""
    old_dir = legacy_data_home()
    new_dir = data_home()
    if not os.path.isdir(old_dir):
        return False
    if not os.path.exists(new_dir):
        try:
            os.rename(old_dir, new_dir)
            return True
        except OSError:
            pass
    try:
        os.makedirs(new_dir, exist_ok=True)
    except OSError:
        return False
    copied = False
    for root, _dirs, files in os.walk(old_dir):
        rel = os.path.relpath(root, old_dir)
        dst_root = new_dir if rel == "." else os.path.join(new_dir, rel)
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
                copied = True
            except OSError:
                pass
    return copied


def detect_install_info() -> tuple:
    """返回 (已检测或默认安装目录, 是否为已安装目录, 已安装版本号)。"""
    cands = [
        default_dir(),
        os.path.join(os.environ.get("ProgramFiles", r"C:\Program Files"), APP_NAME),
        os.path.join(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"), APP_NAME),
    ]
    reg_ver = ""
    try:
        import winreg
        for sub in (UNINSTALL_KEY, LEGACY_UNINSTALL_KEY):
            for root in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
                try:
                    with winreg.OpenKey(root, sub) as key:
                        loc = winreg.QueryValueEx(key, "InstallLocation")[0]
                        if loc:
                            cands.insert(0, loc)
                        if not reg_ver:
                            try:
                                reg_ver = str(winreg.QueryValueEx(key, "DisplayVersion")[0] or "")
                            except OSError:
                                pass
                except OSError:
                    pass
    except Exception:
        pass
    for path in cands:
        if path and os.path.isfile(os.path.join(path, APP_EXE)):
            return path, True, reg_ver
    return default_dir(), False, ""


def detect_install_dir() -> str:
    """升级时尽量装回原来那个目录，避免出现两份程序。"""
    return detect_install_info()[0]


def path_needs_admin(target: str) -> bool:
    norm = os.path.normcase(os.path.abspath(target or default_dir()))
    for env_key in ("ProgramFiles", "ProgramFiles(x86)", "SystemRoot"):
        base = os.environ.get(env_key)
        if base:
            b_norm = os.path.normcase(os.path.abspath(base))
            if norm == b_norm or norm.startswith(b_norm + os.sep):
                return True
    return False


def disk_free_text(target: str) -> str:
    probe = os.path.abspath(target or default_dir())
    while probe and not os.path.exists(probe):
        parent = os.path.dirname(probe)
        if parent == probe:
            break
        probe = parent
    try:
        usage = shutil.disk_usage(probe or os.path.expanduser("~"))
        return _fmt_bytes(usage.free)
    except OSError:
        return ""


def detect_system_theme() -> str:
    if os.name == "nt":
        try:
            import winreg
            key_path = r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key_path) as key:
                val = winreg.QueryValueEx(key, "AppsUseLightTheme")[0]
                return "light" if int(val) != 0 else "dark"
        except Exception:
            pass
    return "light"


def detect_system_lang() -> str:
    try:
        loc = locale.getlocale()[0] or locale.getdefaultlocale()[0] or ""
        if loc and not loc.lower().startswith(("zh", "chinese")):
            return "en"
    except Exception:
        pass
    return "zh"


def load_release_notes() -> tuple:
    """从随 stub 打包的 update.json 读取中英文更新要点（最多 3 条）。"""
    path = _bundled_file("update.json")
    if not path:
        return [], []
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
        nbl = data.get("notesByLocale") if isinstance(data.get("notesByLocale"), dict) else {}
        zh_raw = str(nbl.get("zh-CN") or data.get("notes") or "").strip()
        en_raw = str(nbl.get("en-US") or "").strip()

        def split_bullets(raw: str) -> list:
            if not raw:
                return []
            # 去掉版本前缀如 "v3.18.0："
            if "：" in raw[:40]:
                raw = raw.split("：", 1)[1]
            elif ": " in raw[:24]:
                raw = raw.split(": ", 1)[1]
            parts = [p.strip(" ；;。\t\r\n") for p in raw.replace("；", ";").split(";")]
            out = [p for p in parts if p]
            return out[:3]

        return split_bullets(zh_raw), split_bullets(en_raw)
    except Exception:
        return [], []


def load_license_summary() -> str:
    path = _bundled_file("LICENSE")
    if not path:
        return ""
    try:
        with open(path, encoding="utf-8", errors="replace") as fh:
            return fh.read(16000).strip()
    except OSError:
        return ""


# ---------------------------------------------------------------- 进程管理
def running_pids() -> list:
    """查找正在运行的 无限画布.exe（安装或卸载前必须先关闭）。"""
    if os.name != "nt":
        return []
    pids = []
    try:
        out = subprocess.run(
            ["tasklist", "/FI", "IMAGENAME eq " + APP_EXE, "/FO", "CSV", "/NH"],
            capture_output=True, text=True, timeout=15,
            creationflags=0x08000000,
        ).stdout or ""
        for line in out.splitlines():
            parts = [p.strip('"') for p in line.split('","')]
            if len(parts) >= 2 and parts[0].strip('"') == APP_EXE:
                try:
                    pids.append(int(parts[1]))
                except ValueError:
                    pass
    except Exception:
        pass
    return pids


def close_app(timeout: float = 8.0) -> bool:
    """先平滑关闭，超时再强制结束。返回是否已彻底退出。"""
    if not running_pids():
        return True
    subprocess.run(["taskkill", "/IM", APP_EXE, "/T"], capture_output=True,
                   creationflags=0x08000000)
    deadline = time.time() + timeout
    while time.time() < deadline:
        if not running_pids():
            return True
        time.sleep(0.3)
    subprocess.run(["taskkill", "/F", "/IM", APP_EXE, "/T"], capture_output=True,
                   creationflags=0x08000000)
    time.sleep(0.6)
    return not running_pids()


# ---------------------------------------------------------------- 安装流程
def _emit_progress(progress, pct: int, step: int, zh: str, en: str,
                   files_done: int = 0, files_total: int = 0) -> None:
    if progress:
        try:
            progress(int(pct), int(step), zh, en, int(files_done), int(files_total))
        except Exception:
            pass


def install(payload_zip: str, target: str, log=None, progress=None) -> None:
    """临时目录预解压并覆盖写入目标目录，始终跳过 .env 与日志文件。"""
    say = log or (lambda _m: None)
    tmp = tempfile.mkdtemp(prefix="ic-setup-")
    try:
        say("正在解压程序文件…")
        _emit_progress(progress, 28, 2, "正在解压程序文件…", "Extracting application files…")
        with zipfile.ZipFile(payload_zip) as zf:
            members = zf.infolist()
            total_m = max(1, len(members))
            for idx, info in enumerate(members, 1):
                zf.extract(info, tmp)
                if idx == total_m or idx % 8 == 0:
                    pct = 28 + int((idx / total_m) * 26)
                    _emit_progress(progress, pct, 2, "正在解压程序文件…", "Extracting application files…", idx, total_m)

        root = tmp
        if not os.path.isfile(os.path.join(root, APP_EXE)):
            hits = []
            for base, _dirs, files in os.walk(tmp):
                if APP_EXE in files:
                    hits.append(base)
            if not hits:
                raise RuntimeError("安装包里找不到 %s" % APP_EXE)
            hits.sort(key=len)
            root = hits[0]

        os.makedirs(target, exist_ok=True)
        probe = os.path.join(target, ".ic_write_test")
        try:
            with open(probe, "w", encoding="utf-8") as fh:
                fh.write("ok")
            os.remove(probe)
        except OSError as exc:
            raise PermissionError("目标目录不可写：%s" % exc)

        # 先统计文件列表以汇报精准进度
        plan = []
        for base, _dirs, files in os.walk(root):
            rel = os.path.relpath(base, root)
            out_dir = target if rel == "." else os.path.join(target, rel)
            for fn in files:
                if fn in SKIP_NAMES or fn.endswith(".log"):
                    continue
                plan.append((os.path.join(base, fn), os.path.join(out_dir, fn), fn))

        say("正在写入 %s …" % target)
        total_f = max(1, len(plan))
        for idx, (src_f, dst_f, fn) in enumerate(plan, 1):
            os.makedirs(os.path.dirname(dst_f), exist_ok=True)
            shutil.copy2(src_f, dst_f)
            if idx == total_f or idx % 4 == 0:
                pct = 54 + int((idx / total_f) * 32)
                _emit_progress(
                    progress, pct, 2,
                    "正在写入 %s…" % fn,
                    "Writing %s…" % fn,
                    idx, total_f,
                )
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def migrate_env(target: str) -> bool:
    """若程序目录中存在旧版 .env，迁入 %LOCALAPPDATA%\\InfiniteCanvas\\.env。"""
    src = os.path.join(target, ".env")
    dst = os.path.join(data_home(), ".env")
    if not os.path.isfile(src) or os.path.isfile(dst):
        return False
    try:
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copy2(src, dst)
        return True
    except OSError:
        return False


def make_shortcut(link: str, exe: str, workdir: str) -> bool:
    """用 WScript.Shell 创建 .lnk 快捷方式（无需 pywin32）。"""
    if os.name != "nt":
        return False
    ps = os.path.join(os.environ.get("SystemRoot", r"C:\Windows"),
                      "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
    script = (
        "$s=(New-Object -ComObject WScript.Shell).CreateShortcut('%s');"
        "$s.TargetPath='%s';$s.WorkingDirectory='%s';"
        "$s.IconLocation='%s,0';$s.Description='%s';$s.Save()"
    ) % (link.replace("'", "''"), exe.replace("'", "''"),
         workdir.replace("'", "''"), exe.replace("'", "''"), APP_NAME)
    try:
        subprocess.run([ps, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
                        "-Command", script],
                       capture_output=True, timeout=25, creationflags=0x08000000)
        return os.path.isfile(link)
    except Exception:
        return False


def _remove_legacy_uninstall_artifacts(target: str) -> None:
    """移除老版本遗留的 .cmd 卸载脚本与旧注册表键。"""
    legacy_cmd = os.path.join(target, LEGACY_UNINSTALL_CMD)
    if os.path.isfile(legacy_cmd):
        try:
            os.remove(legacy_cmd)
        except OSError:
            pass
    if os.name == "nt":
        try:
            import winreg
            winreg.DeleteKey(winreg.HKEY_CURRENT_USER, LEGACY_UNINSTALL_KEY)
        except OSError:
            pass


def write_uninstall(target: str, version: str, source_exe: str = "") -> str:
    """部署独立 Uninstall.exe 并注册 Windows「应用和功能」卸载项（保留用户数据，未删除）。"""
    uninst_path = ""
    try:
        uninst_path = write_standalone_uninstaller(target, source_exe=source_exe)
    except Exception:
        uninst_path = os.path.join(target, UNINSTALL_EXE)

    _remove_legacy_uninstall_artifacts(target)

    if os.name == "nt" and not os.environ.get("SNC_SETUP_NOREG"):
        try:
            import winreg
            est_kb = max(1, _dir_size(target) // 1024)
            with winreg.CreateKey(winreg.HKEY_CURRENT_USER, UNINSTALL_KEY) as key:
                winreg.SetValueEx(key, "DisplayName", 0, winreg.REG_SZ, APP_NAME)
                winreg.SetValueEx(key, "DisplayVersion", 0, winreg.REG_SZ, version)
                winreg.SetValueEx(key, "InstallLocation", 0, winreg.REG_SZ, target)
                winreg.SetValueEx(key, "DisplayIcon", 0, winreg.REG_SZ,
                                  os.path.join(target, APP_EXE))
                winreg.SetValueEx(key, "Publisher", 0, winreg.REG_SZ, APP_NAME)
                winreg.SetValueEx(key, "UninstallString", 0, winreg.REG_SZ,
                                  '"%s" --uninstall --target="%s"' % (uninst_path, target))
                winreg.SetValueEx(key, "QuietUninstallString", 0, winreg.REG_SZ,
                                  '"%s" --uninstall /S --target="%s"' % (uninst_path, target))
                winreg.SetValueEx(key, "EstimatedSize", 0, winreg.REG_DWORD, int(est_kb))
                winreg.SetValueEx(key, "NoModify", 0, winreg.REG_DWORD, 1)
                winreg.SetValueEx(key, "NoRepair", 0, winreg.REG_DWORD, 1)
        except Exception:
            pass
    return uninst_path


def do_install(
    target: str,
    version: str,
    log=None,
    shortcuts: bool = True,
    desktop_shortcut=None,
    start_menu_shortcut=None,
    progress=None,
) -> str:
    """完整安装 / 覆盖升级流程。返回最终安装目录。"""
    say = log or (lambda _m: None)
    allow_sc = not os.environ.get("SNC_SETUP_NOSHORTCUT")
    want_desktop = (shortcuts if desktop_shortcut is None else bool(desktop_shortcut)) and allow_sc
    want_start = (shortcuts if start_menu_shortcut is None else bool(start_menu_shortcut)) and allow_sc

    say("正在校验安装包完整性…")
    _emit_progress(progress, 8, 0, "正在校验安装包完整性…", "Verifying installer package…")
    payload_span()

    say("正在检查并关闭运行中的无限画布…")
    _emit_progress(progress, 16, 1, "正在检查并关闭运行中的程序…", "Closing running instances…")
    if not close_app():
        raise RuntimeError("无限画布仍在运行，无法覆盖写入。请先从右下角托盘退出后再试。")

    tmp_zip = os.path.join(tempfile.gettempdir(), "ic-payload-%d.zip" % os.getpid())
    try:
        say("正在读取安装包载荷…")
        extract_payload(
            tmp_zip,
            progress_cb=lambda d, tot: _emit_progress(
                progress, 16 + int((d / max(1, tot)) * 12), 2,
                "正在读取安装包载荷…", "Reading installer payload…"
            ),
        )
        install(tmp_zip, target, say, progress=progress)
    finally:
        try:
            os.remove(tmp_zip)
        except OSError:
            pass

    if migrate_legacy_data_dir():
        say("已自动迁移历史数据目录至 %s。" % data_home())
    if migrate_env(target):
        say("已迁移程序目录中的密钥配置至用户数据目录。")

    _emit_progress(progress, 90, 3, "正在创建快捷方式与卸载入口…", "Creating shortcuts and uninstaller…")
    exe = os.path.join(target, APP_EXE)
    if want_desktop:
        say("正在创建桌面快捷方式…")
        desk = os.path.join(os.environ.get("USERPROFILE", ""), "Desktop")
        if desk and os.path.isdir(desk):
            make_shortcut(os.path.join(desk, APP_NAME + ".lnk"), exe, target)
    if want_start:
        say("正在创建开始菜单快捷方式…")
        start = os.path.join(os.environ.get("APPDATA", ""),
                             r"Microsoft\Windows\Start Menu\Programs")
        if start and os.path.isdir(start):
            make_shortcut(os.path.join(start, APP_NAME + ".lnk"), exe, target)

    say("正在写入独立卸载程序…")
    write_uninstall(target, version)

    _emit_progress(progress, 100, 4, "安装完成。", "Installation complete.")
    say("安装完成。")
    return target


# ---------------------------------------------------------------- 卸载流程
def is_safe_uninstall_target(target: str) -> bool:
    """安全防线：禁止删除根目录、系统目录、用户主目录或非无限画布目录。"""
    if not target:
        return False
    norm = os.path.normcase(os.path.abspath(target))
    # 拒绝根目录
    if os.path.dirname(norm) == norm:
        return False
    protected = set()
    for p in (
        os.path.expanduser("~"),
        local_appdata(),
        os.path.join(local_appdata(), "Programs"),
        os.environ.get("USERPROFILE", ""),
        os.environ.get("APPDATA", ""),
        os.environ.get("ProgramFiles", ""),
        os.environ.get("ProgramFiles(x86)", ""),
        os.environ.get("SystemRoot", ""),
    ):
        if p:
            protected.add(os.path.normcase(os.path.abspath(p)))
    if norm in protected:
        return False
    if not os.path.isdir(target):
        return False
    markers = (APP_EXE, UNINSTALL_EXE, LEGACY_UNINSTALL_CMD)
    return any(os.path.isfile(os.path.join(target, m)) for m in markers)


def _remove_shortcuts() -> None:
    if os.name != "nt" or os.environ.get("SNC_SETUP_NOSHORTCUT"):
        return
    links = [
        os.path.join(os.environ.get("USERPROFILE", ""), "Desktop", APP_NAME + ".lnk"),
        os.path.join(os.environ.get("APPDATA", ""),
                     r"Microsoft\Windows\Start Menu\Programs", APP_NAME + ".lnk"),
    ]
    for lnk in links:
        if lnk and os.path.isfile(lnk):
            try:
                os.remove(lnk)
            except OSError:
                pass


def _remove_registry_entries() -> None:
    if os.name != "nt" or os.environ.get("SNC_SETUP_NOREG"):
        return
    try:
        import winreg
        for sub in (UNINSTALL_KEY, LEGACY_UNINSTALL_KEY):
            try:
                winreg.DeleteKey(winreg.HKEY_CURRENT_USER, sub)
            except OSError:
                pass
    except Exception:
        pass


def _rmtree_retry(path: str, retries: int = 16, delay: float = 0.25) -> None:
    """带重试的目录删除，避免父卸载进程退出瞬间文件句柄尚未释放导致误报失败。"""
    last_err = None
    for attempt in range(max(1, retries)):
        if not os.path.exists(path):
            return
        try:
            shutil.rmtree(path)
            return
        except OSError as exc:
            last_err = exc
            if attempt + 1 < retries:
                time.sleep(delay)
    if last_err is not None and os.path.exists(path):
        raise last_err


def do_uninstall(
    target: str,
    remove_user_data: bool = False,
    log=None,
    progress=None,
) -> dict:
    """安全执行卸载。默认只删程序本体与快捷方式，保留用户数据（未删除）。"""
    say = log or (lambda _m: None)
    if not is_safe_uninstall_target(target):
        raise RuntimeError("目标目录不是有效的无限画布安装目录，已拒绝卸载操作：%s" % target)

    say("正在停止运行中的无限画布…")
    _emit_progress(progress, 15, 0, "正在停止运行中的无限画布…", "Stopping running instances…")
    if not close_app():
        raise RuntimeError("无限画布仍在运行，请先退出程序后再卸载。")

    say("正在移除桌面与开始菜单快捷方式…")
    _emit_progress(progress, 38, 1, "正在移除快捷方式…", "Removing shortcuts…")
    _remove_shortcuts()

    say("正在清理程序安装目录…")
    _emit_progress(progress, 66, 2, "正在清理程序安装目录…", "Removing install directory…")
    if os.path.isdir(target):
        _rmtree_retry(target)

    say("正在注销系统卸载记录…")
    _emit_progress(
        progress, 86, 3,
        "正在清理本地数据与系统记录…" if remove_user_data else "正在注销系统应用卸载记录…",
        "Cleaning local data & registry…" if remove_user_data else "Unregistering app entry…",
    )
    _remove_registry_entries()

    if remove_user_data:
        for d in (data_home(), legacy_data_home()):
            if d and os.path.isdir(d):
                shutil.rmtree(d, ignore_errors=True)
        say("已清除本地用户数据目录。")
    else:
        say("用户画布存档与加密密钥保留在 %s，未删除。" % data_home())

    _emit_progress(progress, 100, 4, "卸载完成。", "Uninstall complete.")
    return {
        "ok": True,
        "target": target,
        "removedUserData": bool(remove_user_data),
        "dataDir": data_home(),
    }


def _is_inside_dir(child: str, parent: str) -> bool:
    try:
        c = os.path.normcase(os.path.abspath(child))
        p = os.path.normcase(os.path.abspath(parent))
        return c == p or c.startswith(p + os.sep)
    except Exception:
        return False


def relaunch_uninstaller_from_temp(target: str, argv: list) -> bool:
    """若 Uninstall.exe 正从目标目录内启动，先复制到 %TEMP% 再拉起，确保目标目录可完整删除零残留。"""
    me = _self_path()
    if not getattr(sys, "frozen", False) or not _is_inside_dir(me, target):
        return False
    tmp_exe = os.path.join(tempfile.gettempdir(), "ic-uninst-%d.exe" % os.getpid())
    try:
        shutil.copy2(me, tmp_exe)
        clean_args = [a for a in argv if not a.lower().startswith(("--target=", "--self-cleanup=", "--wait-pid="))]
        if "--uninstall" not in [a.lower() for a in clean_args]:
            clean_args.insert(0, "--uninstall")
        clean_args.append("--target=%s" % target)
        clean_args.append("--self-cleanup=%s" % tmp_exe)
        clean_args.append("--wait-pid=%d" % os.getpid())
        flags = 0x00000008 | 0x00000200 if os.name == "nt" else 0
        subprocess.Popen([tmp_exe] + clean_args, cwd=tempfile.gettempdir(),
                         close_fds=True, creationflags=flags)
        return True
    except Exception:
        return False


def schedule_self_cleanup(temp_exe: str, extra_dir: str = "") -> None:
    """退出后延迟删除位于 %TEMP% 的临时卸载器副本与临时 WebView 缓存目录。"""
    if os.name != "nt":
        if extra_dir:
            shutil.rmtree(extra_dir, ignore_errors=True)
        return
    parts = ["ping -n 2 127.0.0.1 >nul"]
    if temp_exe and os.path.isfile(temp_exe):
        parts.append('del /f /q "%s" >nul 2>nul' % temp_exe)
    if extra_dir and os.path.isdir(extra_dir):
        parts.append('rd /s /q "%s" >nul 2>nul' % extra_dir)
    if len(parts) <= 1:
        return
    try:
        subprocess.Popen(
            ["cmd.exe", "/c", " & ".join(parts)],
            cwd=tempfile.gettempdir(),
            creationflags=0x08000000,
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
    except Exception:
        pass


# ---------------------------------------------------------------- WebView2 图形界面
def _classify_error(exc: Exception) -> str:
    msg = str(exc)
    if isinstance(exc, PermissionError) or "WinError 5" in msg or "不可写" in msg or "拒绝访问" in msg:
        if "WinError 32" in msg or "占用" in msg or "仍在运行" in msg:
            return "locked"
        return "permission"
    if "WinError 32" in msg or "仍在运行" in msg or "占用" in msg:
        return "locked"
    return "generic"


class InstallerApi:
    """供 ui.html 通过 window.pywebview.api 调用的桥接接口。"""

    def __init__(self, mode: str, version: str, target_dir: str,
                 installed_ver: str = "", preview: bool = False):
        self._window = None
        self._mode = mode
        self._version = version or "3.19.0"
        self._installed_ver = installed_ver
        self._target_dir = target_dir
        self._preview = preview
        self._lock = threading.Lock()
        self._state = {
            "phase": "idle",
            "percent": 0,
            "stepIndex": 0,
            "statusZh": "",
            "statusEn": "",
            "filesDone": 0,
            "filesTotal": 0,
            "logs": [],
            "errorCode": "",
            "errorDetail": "",
            "targetDir": target_dir,
            "removedUserData": False,
        }

    def _update_progress(self, pct: int, step: int, zh: str, en: str,
                         files_done: int = 0, files_total: int = 0) -> None:
        with self._lock:
            self._state["percent"] = pct
            self._state["stepIndex"] = step
            self._state["statusZh"] = zh
            self._state["statusEn"] = en
            if files_total > 0:
                self._state["filesDone"] = files_done
                self._state["filesTotal"] = files_total

    def _append_log(self, line: str) -> None:
        ts = time.strftime("%H:%M:%S")
        with self._lock:
            self._state["logs"].append("[%s] %s" % (ts, line))
            if len(self._state["logs"]) > 200:
                self._state["logs"] = self._state["logs"][-200:]

    def get_init_state(self) -> dict:
        dd = data_home()
        if not os.path.isdir(dd) and os.path.isdir(legacy_data_home()):
            data_sz = _dir_size(legacy_data_home())
            data_exists = True
        else:
            data_exists = os.path.isdir(dd)
            data_sz = _dir_size(dd) if data_exists else 0

        payload_sz = "约 186 MB"
        try:
            _e, _o, psize, _v = payload_span()
            # 解压后体积约为压缩载荷的 2.4 倍
            payload_sz = "约 %s" % _fmt_bytes(int(psize * 2.4))
        except Exception:
            pass

        notes_zh, notes_en = load_release_notes()
        return {
            "mode": self._mode,
            "version": self._version,
            "installedVersion": self._installed_ver,
            "targetDir": self._target_dir,
            "dataDir": dd,
            "dataSizeText": _fmt_bytes(data_sz) if data_sz > 0 else "",
            "dataExists": data_exists,
            "payloadSizeText": payload_sz,
            "needsAdmin": path_needs_admin(self._target_dir),
            "freeSpaceText": disk_free_text(self._target_dir),
            "running": bool(running_pids()),
            "theme": detect_system_theme(),
            "lang": detect_system_lang(),
            "notesZh": notes_zh,
            "notesEn": notes_en,
            "licenseText": load_license_summary(),
            "preview": self._preview,
        }

    def browse_dir(self, current_path: str = "") -> dict:
        if not self._window:
            return {"ok": False}
        try:
            import webview
            start = current_path if current_path and os.path.isdir(current_path) else os.path.dirname(self._target_dir)
            picked = self._window.create_file_dialog(webview.FOLDER_DIALOG, directory=start)
            if not picked:
                return {"ok": False}
            chosen = picked[0] if isinstance(picked, (list, tuple)) else str(picked)
            if not chosen:
                return {"ok": False}
            # 若选的是空上级目录且目录名不含「无限画布」，自动追加应用子目录，防止误把文件散落到 D:\
            base = os.path.basename(os.path.normpath(chosen))
            if base.lower() not in (APP_NAME.lower(), "infinitecanvas", "infinite-canvas"):
                if not os.path.isfile(os.path.join(chosen, APP_EXE)):
                    chosen = os.path.join(chosen, APP_NAME)
            self._target_dir = chosen
            return {
                "ok": True,
                "path": chosen,
                "needsAdmin": path_needs_admin(chosen),
                "freeSpaceText": disk_free_text(chosen),
            }
        except Exception:
            return {"ok": False}

    def start_install(self, opts: dict) -> dict:
        with self._lock:
            if self._state["phase"] == "running":
                return {"ok": False}
            target = str((opts or {}).get("targetDir") or self._target_dir).strip() or self._target_dir
            self._target_dir = target
            self._state.update({
                "phase": "running",
                "percent": 4,
                "stepIndex": 0,
                "statusZh": "正在准备安装…",
                "statusEn": "Preparing installation…",
                "filesDone": 0,
                "filesTotal": 0,
                "logs": [],
                "errorCode": "",
                "errorDetail": "",
                "targetDir": target,
            })

        want_desk = bool((opts or {}).get("desktopShortcut", True))
        want_start = bool((opts or {}).get("startMenuShortcut", True))

        def worker():
            try:
                if self._preview:
                    for pct, st, zh, en in (
                        (20, 0, "正在校验安装包完整性…", "Verifying package…"),
                        (42, 1, "正在检查运行中的程序…", "Checking running apps…"),
                        (78, 2, "正在写入程序文件…", "Writing program files…"),
                        (100, 4, "安装完成。", "Installation complete."),
                    ):
                        self._update_progress(pct, st, zh, en, int(pct * 2), 200)
                        self._append_log(zh)
                        time.sleep(0.35)
                else:
                    do_install(
                        target,
                        self._version,
                        log=self._append_log,
                        desktop_shortcut=want_desk,
                        start_menu_shortcut=want_start,
                        progress=self._update_progress,
                    )
                with self._lock:
                    self._state["phase"] = "done"
                    self._state["percent"] = 100
            except Exception as exc:
                self._append_log("ERROR: %s" % exc)
                with self._lock:
                    self._state["phase"] = "error"
                    self._state["errorCode"] = _classify_error(exc)
                    self._state["errorDetail"] = str(exc)

        threading.Thread(target=worker, daemon=True, name="ic-install").start()
        return {"ok": True}

    def start_uninstall(self, opts: dict) -> dict:
        with self._lock:
            if self._state["phase"] == "running":
                return {"ok": False}
            remove_data = bool((opts or {}).get("removeUserData", False))
            self._state.update({
                "phase": "running",
                "percent": 6,
                "stepIndex": 0,
                "statusZh": "正在准备卸载…",
                "statusEn": "Preparing uninstall…",
                "logs": [],
                "errorCode": "",
                "errorDetail": "",
                "removedUserData": remove_data,
            })

        def worker():
            try:
                if self._preview:
                    for pct, st, zh, en in (
                        (25, 0, "正在停止运行中的程序…", "Stopping running app…"),
                        (55, 1, "正在移除快捷方式…", "Removing shortcuts…"),
                        (85, 2, "正在清理程序目录…", "Removing program files…"),
                        (100, 4, "卸载完成。", "Uninstall complete."),
                    ):
                        self._update_progress(pct, st, zh, en)
                        self._append_log(zh)
                        time.sleep(0.32)
                else:
                    do_uninstall(
                        self._target_dir,
                        remove_user_data=remove_data,
                        log=self._append_log,
                        progress=self._update_progress,
                    )
                with self._lock:
                    self._state["phase"] = "done"
                    self._state["percent"] = 100
            except Exception as exc:
                self._append_log("ERROR: %s" % exc)
                with self._lock:
                    self._state["phase"] = "error"
                    self._state["errorCode"] = _classify_error(exc)
                    self._state["errorDetail"] = str(exc)

        threading.Thread(target=worker, daemon=True, name="ic-uninstall").start()
        return {"ok": True}

    def poll_progress(self) -> dict:
        with self._lock:
            return dict(self._state, logs=list(self._state["logs"]))

    def open_dir(self, kind: str) -> dict:
        path = self._target_dir if kind == "target" else data_home()
        if kind != "target" and not os.path.isdir(path) and os.path.isdir(legacy_data_home()):
            path = legacy_data_home()
        try:
            if os.name == "nt" and os.path.isdir(path):
                os.startfile(path)
                return {"ok": True}
        except Exception:
            pass
        return {"ok": False}

    def copy_text(self, text: str) -> dict:
        if os.name == "nt":
            try:
                subprocess.run(["clip"], input=str(text or "").encode("utf-16-le"),
                               check=False, creationflags=0x08000000)
                return {"ok": True}
            except Exception:
                pass
        return {"ok": False}

    def launch_and_close(self, launch_app: bool = True) -> dict:
        if launch_app and not self._preview:
            exe = os.path.join(self._target_dir, APP_EXE)
            if os.path.isfile(exe):
                try:
                    subprocess.Popen([exe], cwd=self._target_dir)
                except Exception:
                    pass
        return self.close()

    def minimize(self) -> dict:
        try:
            if self._window:
                self._window.minimize()
        except Exception:
            pass
        return {"ok": True}

    def close(self) -> dict:
        with self._lock:
            if self._state["phase"] == "running":
                return {"ok": False}
        try:
            if self._window:
                self._window.destroy()
        except Exception:
            pass
        return {"ok": True}


def run_webview_ui(mode: str, version: str, target_dir: str,
                   installed_ver: str = "", preview: bool = False) -> bool:
    """使用 Edge WebView2 无边框窗体运行图形化安装/卸载向导。失败返回 False 以触发原生降级。"""
    ui_path = _bundled_file("ui.html")
    if not ui_path:
        return False
    try:
        with open(ui_path, encoding="utf-8") as fh:
            html_content = fh.read()
        import webview
    except Exception:
        return False

    api = InstallerApi(mode=mode, version=version, target_dir=target_dir,
                       installed_ver=installed_ver, preview=preview)
    wv_tmp = tempfile.mkdtemp(prefix="ic-setup-wv-")
    title = ("%s 卸载" if mode == "uninstall" else "%s 安装") % APP_NAME
    try:
        try:
            win = webview.create_window(
                title,
                html=html_content,
                js_api=api,
                width=760,
                height=500,
                resizable=False,
                frameless=True,
                transparent=True,
                easy_drag=False,
                shadow=True,
            )
        except Exception:
            win = webview.create_window(
                title,
                html=html_content,
                js_api=api,
                width=760,
                height=500,
                resizable=False,
            )
        api._window = win
        if os.name == "nt":
            try:
                webview.start(gui="edgechromium", storage_path=wv_tmp, private_mode=True)
            except Exception:
                webview.start(storage_path=wv_tmp)
        else:
            webview.start()
        return True
    except Exception:
        return False
    finally:
        shutil.rmtree(wv_tmp, ignore_errors=True)


# ---------------------------------------------------------------- 原生降级弹窗
MB_YESNO = 0x00000004
MB_OK = 0x00000000
MB_ICONQUESTION = 0x00000020
MB_ICONINFORMATION = 0x00000040
MB_ICONERROR = 0x00000010
MB_SETFOREGROUND = 0x00010000
IDYES = 6


def msgbox(text: str, title: str, flags: int = MB_OK | MB_ICONINFORMATION) -> int:
    if os.name != "nt":
        print(text)
        return IDYES
    try:
        import ctypes
        return int(ctypes.windll.user32.MessageBoxW(0, text, title, flags | MB_SETFOREGROUND))
    except Exception:
        print(text)
        return IDYES


def run_fallback_install_dialog(version: str) -> int:
    """极端缺少 WebView2 时的原生降级安装引导。"""
    target, upgrading, _old = detect_install_info()
    head = ("检测到已安装的版本，将就地升级到 %s：\n\n%s\n\n" % (version, target)
            if upgrading else "将安装 %s %s 到：\n\n%s\n\n" % (APP_NAME, version, target))
    tail = "画布存档与加密密钥独立保存在 %s，本次安装不会改动。\n\n继续安装吗？" % data_home()
    if msgbox(head + tail, APP_NAME + " 安装", MB_YESNO | MB_ICONQUESTION) != IDYES:
        return 0
    try:
        do_install(target, version)
    except Exception as exc:
        msgbox("安装失败：\n\n%s" % exc, APP_NAME + " 安装失败", MB_OK | MB_ICONERROR)
        return 1
    if msgbox("安装完成（%s）。\n\n现在启动吗？" % target, APP_NAME,
              MB_YESNO | MB_ICONINFORMATION) == IDYES:
        try:
            subprocess.Popen([os.path.join(target, APP_EXE)], cwd=target)
        except Exception:
            pass
    return 0


def run_fallback_uninstall_dialog(target: str) -> int:
    """极端缺少 WebView2 时的原生降级卸载确认。"""
    prompt = ("确定要卸载 %s 吗？\n\n安装目录：%s\n\n"
              "画布存档、技能与加密密钥保留在 %s，未删除。" % (APP_NAME, target, data_home()))
    if msgbox(prompt, APP_NAME + " 卸载", MB_YESNO | MB_ICONQUESTION) != IDYES:
        return 0
    try:
        do_uninstall(target, remove_user_data=False)
    except Exception as exc:
        msgbox("卸载失败：\n\n%s" % exc, APP_NAME + " 卸载失败", MB_OK | MB_ICONERROR)
        return 1
    msgbox("已卸载 %s。用户数据保留在 %s，未删除。" % (APP_NAME, data_home()),
           APP_NAME + " 卸载完成", MB_OK | MB_ICONINFORMATION)
    return 0


# ---------------------------------------------------------------- 静默与入口
def run_silent_install(argv: list) -> int:
    version = app_version()
    dest = detect_install_dir()
    for item in argv:
        if item.upper().startswith("/D="):
            dest = item[3:].strip('"')
    try:
        target = do_install(dest, version or "?", log=lambda m: print(m, flush=True),
                            shortcuts=False)
        print("OK %s" % target, flush=True)
        return 0
    except Exception as exc:
        print("FAIL %s" % exc, flush=True)
        return 1


def run_silent_uninstall(target: str, remove_user_data: bool) -> int:
    try:
        res = do_uninstall(target, remove_user_data=remove_user_data,
                           log=lambda m: print(m, flush=True))
        print("OK %s" % res["target"], flush=True)
        return 0
    except Exception as exc:
        print("FAIL %s" % exc, flush=True)
        return 1


def _parse_arg_value(argv: list, prefix: str) -> str:
    low = prefix.lower()
    for item in argv:
        if item.lower().startswith(low):
            return item[len(prefix):].strip('"')
    return ""


def _wait_pid_exit(pid_text: str, timeout: float = 5.0) -> None:
    try:
        pid = int(pid_text)
    except (TypeError, ValueError):
        return
    if pid <= 0 or pid == os.getpid():
        return
    deadline = time.time() + timeout
    if os.name == "nt":
        try:
            import ctypes
            SYNCHRONIZE = 0x00100000
            h = ctypes.windll.kernel32.OpenProcess(SYNCHRONIZE, False, pid)
            if h:
                try:
                    ctypes.windll.kernel32.WaitForSingleObject(h, int(timeout * 1000))
                finally:
                    ctypes.windll.kernel32.CloseHandle(h)
                return
        except Exception:
            pass
    while time.time() < deadline:
        try:
            os.kill(pid, 0)
        except OSError:
            return
        time.sleep(0.15)


def main(argv=None) -> int:
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

    argv = list(sys.argv[1:] if argv is None else argv)
    upper = [a.upper() for a in argv]
    lower = [a.lower() for a in argv]

    silent = any(a in ("/S", "--SILENT", "-S", "/SILENT") for a in upper)
    self_cleanup = _parse_arg_value(argv, "--self-cleanup=")
    explicit_target = _parse_arg_value(argv, "--target=")
    wait_pid = _parse_arg_value(argv, "--wait-pid=")
    remove_data = "--remove-data" in lower

    # 开发者 UI 预览模式：--preview / --preview=upgrade / --preview=uninstall
    preview_arg = next((a for a in lower if a == "--preview" or a.startswith("--preview=")), "")
    if preview_arg:
        pmode = preview_arg.split("=", 1)[1] if "=" in preview_arg else "install"
        if pmode not in ("install", "upgrade", "uninstall"):
            pmode = "install"
        ok = run_webview_ui(pmode, "3.19.0", default_dir(), installed_ver="3.18.1", preview=True)
        return 0 if ok else 1

    # 判断是否为卸载模式（显式 --uninstall，或作为剥离载荷后的 Uninstall.exe 被双击）
    me_name = os.path.basename(_self_path()).lower()
    is_uninstall = ("--uninstall" in lower) or (
        getattr(sys, "frozen", False) and (not has_payload()) and ("uninst" in me_name)
    )

    try:
        if is_uninstall:
            target = explicit_target or (
                os.path.dirname(_self_path()) if getattr(sys, "frozen", False) and not self_cleanup
                else detect_install_dir()
            )
            if not self_cleanup and relaunch_uninstaller_from_temp(target, argv):
                return 0
            if wait_pid:
                _wait_pid_exit(wait_pid)
            if silent:
                return run_silent_uninstall(target, remove_data)
            _dir, _exists, inst_ver = detect_install_info()
            if run_webview_ui("uninstall", inst_ver or "3.19.0", target, installed_ver=inst_ver):
                return 0
            return run_fallback_uninstall_dialog(target)

        if silent:
            return run_silent_install(argv)

        ver = app_version() or "3.19.0"
        target, upgrading, inst_ver = detect_install_info()
        mode = "upgrade" if upgrading else "install"
        if run_webview_ui(mode, ver, target, installed_ver=inst_ver):
            return 0
        return run_fallback_install_dialog(ver)
    except Exception as exc:
        msgbox("安装程序出错：\n\n%s" % exc, APP_NAME, MB_OK | MB_ICONERROR)
        return 1
    finally:
        if self_cleanup:
            schedule_self_cleanup(self_cleanup)


if __name__ == "__main__":
    sys.exit(main())
