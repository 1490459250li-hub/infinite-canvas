# Infinite Canvas — macOS & Linux Cross-Platform Desktop Port Design

- **Date**: 2027-01-01
- **Status**: Ready for User Approval (Builder-Checked & User Decisions Applied)
- **Target Release**: `v3.19.0` (after `v3.18.1` baseline `821e5df`)
- **Repository**: `1490459250li-hub/infinite-canvas`
- **Selected Approach**: **Approach A** — Native Python 3.12 + Nuitka cross-platform backend with a dedicated `proto/platform_os.py` abstraction layer, `pywebview` (`WKWebView`) on macOS, Chromium `--app` standalone window primary shell on packaged Linux (plus `WebKitGTK` for source runs & default-browser fallback), glibc 2.35 Linux build container, and a 5-job GitHub Actions CI pipeline producing a Draft GitHub Release with unified `update.json`.

---

## 1. Intent & Why

Infinite Canvas (`无限画布`) is currently a Windows-only local-first desktop app, even though ~90% of its architecture—HTML/CSS/JS frontend (`proto/canvas.html`, `proto/home/**`), Python 3.12 local HTTP bridge (`proto/server.py`), and SQLite WAL storage (`proto/storage.py`)—is already inherently cross-platform.

Adding first-class **macOS** and **Linux** desktop releases unlocks Apple Silicon / Intel creative users and Linux workstation users while keeping **one unified Python + Web codebase**, **zero regressions on Windows**, and **automated CI packaging** (including macOS ad-hoc signing without an Apple Developer account and one-click Draft GitHub Releases with real multi-platform SHA-256 manifests).

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Zero Windows regression**: Windows 10/11 behavior (`edgechromium`, Win32 frameless shell + rounded region, Win32 tray + GDI splash, DPAPI `dpapi:v1:`, Nuitka + `make_setup.py` `.exe`, `apply.ps1` updater) remains functionally identical.
2. **Clean platform boundary (`proto/platform_os.py`)**: Centralize all OS-specific responsibilities (paths, secret encryption, native file dialogs, single-instance focus/notice, window shell selection, Real-ESRGAN binary lookup, install-kind detection, update asset selection/apply) behind explicit cross-platform functions with full unit tests.
3. **First-class macOS desktop experience (`darwin-arm64` + `darwin-x64`)**:
   - Native `WKWebView` via `pywebview` (`cocoa` backend) with native macOS titlebar/traffic lights (`frameless=False`, Retina HiDPI, standard macOS Edit menu so `Cmd+C/V/X/A/Z` work natively in inputs and canvas).
   - Standard macOS data path (`~/Library/Application Support/InfiniteCanvas`), per-user protected secrets (`0600` keyfile + `IOPlatformUUID`, zero Keychain prompt loops on ad-hoc updates), native `NSSavePanel`, native-arch `realesrgan-ncnn-vulkan` (thinned via `lipo` from verified Universal2 upstream archive — zero Rosetta 2 required on Apple Silicon), and `vtracer`.
   - Automated `.app` + `.dmg` builds on active GitHub Actions runners (`macos-15` arm64 + `macos-15-intel` x64) with **ad-hoc signing** + bilingual Gatekeeper first-launch ReadMe (plus drop-in optional Apple Developer ID signing/notarization via CI secrets).
4. **First-class Linux desktop experience (`linux-x64` `.AppImage` + `.deb`)**:
   - **Packaged Linux shell (User Decision)**: Launches system Chrome / Chromium / Edge / Brave in `--app=` standalone app-window mode (no tab bar/address bar, 100% Chromium rendering fidelity matching Windows WebView2 for Three.js 3D Home, `backdrop-filter` Liquid Glass, and 4-season canvas effects, with Ubuntu Snap Chromium AppArmor profile handling), falling back cleanly to the default browser (`xdg-open`) if no Chromium-family browser is installed. From-source runs additionally support `pywebview` (`gtk` / WebKitGTK) when `gi` + `WebKit2` are installed in the host Python environment.
   - **Broad distro compatibility (User Decision)**: Compiled in an **`ubuntu:22.04` (glibc 2.35) Docker container** on the `ubuntu-24.04` CI runner so `.AppImage` and `.deb` run across **Ubuntu 22.04 / 24.04 / 26.04, Debian 12+, Fedora, and Arch**.
   - Standard XDG data path (`${XDG_DATA_HOME:-~/.local/share}/InfiniteCanvas`), `0600` protected secrets (machine-id + per-user random keyfile), native save dialog (`zenity`/`kdialog` → browser download fallback; plus `pywebview` GTK dialog in source mode), bundled Vulkan `realesrgan-ncnn-vulkan`, and `vtracer`.
5. **End-to-end multi-platform updates & Draft Release automation (User Decision)**:
   - Backward-compatible `update.json` preserving Windows top-level `url`/`sha256` while adding all 5 platform entries in `assets` (`win-x64`, `darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-x64-deb`).
   - 5th fan-in CI job (`assemble-release`) merges all 3 OS outputs into one unified `update.json` with verified SHA-256 digests and, on `v*` tag pushes (with `contents: write` scoped exclusively to this job), creates/updates a **Draft GitHub Release** attaching all 5 installers + unified `update.json`.

### Non-Goals
- **No enterprise licensing/monetization work** in this milestone (deferred to a separate follow-up project after macOS & Linux ship).
- **No rewrite of the desktop shell in Rust/Tauri or Electron**.
- **No bundling `PyGObject` / `WebKitGTK` inside Linux Nuitka packages** (explicitly rejected to avoid cross-distro GLib/GI/WebKit2 ABI fragility and Nvidia/Wayland rendering bugs).
- **No custom frameless window chrome on macOS/Linux**: native OS window frames are intentional so macOS traffic lights/Stage Manager/full-screen and Linux X11/Wayland WMs work reliably.
- **No Win32-style animated splash video or system tray minimize-to-tray on macOS/Linux** in v1.
- **No Snap / Flatpak / `.rpm` / Homebrew Cask** in this initial release (can be layered on later).
- **No committing large macOS/Linux Real-ESRGAN binaries into Git**: CI downloads & SHA-256 verifies pinned upstream archives at build time.

### Anti-Goals (Failure Conditions)
- Breaking Windows `dpapi:v1:` migration, Windows installer (`make_setup.py`), or existing Windows `update.json` auto-update flow.
- Silently falling back to a hardcoded constant machine ID (`"C:"`) for API key encryption on macOS or Linux.
- Triggering repeated macOS Keychain password prompts after every ad-hoc-signed app upgrade.
- Rendering a broken double-titlebar (`html.snc-shell` Windows custom buttons + macOS/Linux native titlebar simultaneously).
- Passing `--user-data-dir=~/.local/share/...` to Ubuntu Snap Chromium (which fails under Snap `home` AppArmor confinement) or prematurely shutting down `server.py` when Chromium delegates a tab/window to an already-running browser instance.
- Linking the packaged Linux binary against glibc 2.39 and breaking Ubuntu 22.04 / Debian 12 users.
- Having `.deb` installs download an `.AppImage` or auto-quit before showing the `sudo apt install` instruction.

---

## 3. Approaches Considered

| Approach | Summary | Tradeoffs | Verdict |
|---|---|---|---|
| **Approach A (Selected)** | Keep Python 3.12 + Nuitka, extract `proto/platform_os.py`, use native `pywebview` (`WKWebView`) on macOS, use system Chromium `--app` primary shell on packaged Linux (plus source-mode `WebKitGTK` & browser fallback), build Linux in an `ubuntu:22.04` glibc 2.35 container, add 5-job CI with Draft Release fan-in. | ~95% code reuse, zero Windows risk, small bundles (macOS ~65 MB, Linux ~55 MB), 100% Chromium fidelity on Linux with zero GTK/GI ABI fragility, broad Ubuntu 22.04+/Debian 12+ portability. | **Picked** (User approved) |
| **Approach B** | Tauri v2 (Rust shell) + compiled Python server as sidecar across all 3 OSes. | Uniform shell/tray/updater across 3 OSes, but introduces Rust toolchain, duplicates existing Windows frameless shell & newly redesigned Windows installer, 2–2.5× effort, and Linux Tauri still uses `WebKitGTK`. | Rejected |
| **Approach C** | macOS via `pywebview` (`WKWebView`), Linux via bundled Chromium (`QtWebEngine` or Electron) or bundled `PyGObject`+`WebKitGTK`. | Zero system-browser dependency on Linux, but inflates Linux bundle to ~180–240 MB (Qt/Electron) or introduces brittle cross-distro GLib/GI/WebKit2 ABI & Nvidia/Wayland GPU bugs (`PyGObject`). | Rejected |

---

## 4. Architecture & Detailed Design

### 4.1 New Module: `proto/platform_os.py`

All OS-conditional behavior currently scattered across `proto/server.py` and `proto/storage.py` is centralized in a single pure-stdlib Python module `proto/platform_os.py` (bundled via `--include-module=platform_os` in all Nuitka builds).

#### Public Surface of `proto/platform_os.py`

1. **Platform, Architecture & Linux Install-Kind Identifiers**
   - `platform_id() -> str`: returns `"win"`, `"darwin"`, or `"linux"`.
   - `arch_id() -> str`: normalizes `platform.machine()` into `"x64"` (`amd64`/`x86_64`) or `"arm64"` (`arm64`/`aarch64`).
   - `linux_install_kind() -> str`: returns `"appimage"` (when `os.environ.get("APPIMAGE")` is non-empty), `"deb"` (when `/opt/infinite-canvas/.deb-install` marker exists alongside the running binary or `sys.executable` resolves under `/opt/infinite-canvas`), or `"source"` / `"portable"` otherwise.
   - `update_asset_key() -> str`: returns `"win-x64"`, `"darwin-arm64"`, `"darwin-x64"`, `"linux-x64-deb"` (when Linux + `linux_install_kind() == "deb"`), or `"linux-x64"` (Linux AppImage / portable / source).

2. **Standard Per-User Data Directory (`resolve_data_dir(app_dir_name="InfiniteCanvas", legacy_names=...)`)**
   - **Windows**: `%LOCALAPPDATA%\InfiniteCanvas` (migrates legacy `%LOCALAPPDATA%\SenseNovaCanvas` — unchanged).
   - **macOS**: `~/Library/Application Support/InfiniteCanvas` (non-destructively migrates legacy `~/InfiniteCanvas` if present and target does not yet exist).
   - **Linux**: `${XDG_DATA_HOME:-~/.local/share}/InfiniteCanvas` (non-destructively migrates legacy `~/InfiniteCanvas` if present).
   - POSIX directory creation enforces `0o700` owner-only permissions.
   - `proto/storage.py` calls `platform_os.resolve_data_dir()` instead of hardcoding `LOCALAPPDATA`.

3. **Cross-Platform Secret Protection (`oskey:v1:` for macOS/Linux, `dpapi:v1:` preserved on Windows)**
   - **Critical bug fixed**: Today, `_machine_id()` falls back to the constant string `"C:"` on macOS/Linux, leaving encrypted `.env` keys trivially decryptable across machines.
   - **Windows**: Keeps existing `dpapi:v1:` (`CryptProtectData`) untouched; `migrate_secrets_to_dpapi()` unchanged.
   - **macOS & Linux (`oskey:v1:` scheme)**:
     - Uses a dedicated 32-byte random per-install secret file `<data_dir>/.master.key` created atomically with `0o600` (`os.open(..., O_CREAT | O_EXCL | O_WRONLY, 0o600)`), mixed via HKDF/HMAC-SHA256 with the host's hardware/OS machine ID + current POSIX `uid`:
       - **macOS hardware ID**: `ioreg -rd1 -c IOPlatformExpertDevice` → `IOPlatformUUID` (cached once per process; fallback `platform.node()`).
       - **Linux machine ID**: `/etc/machine-id` or `/var/lib/dbus/machine-id` (cached once; fallback `platform.node()`).
     - Encrypts with authenticated stream cipher (random 16B salt + 16B nonce + HMAC-SHA256 16B tag, prefixed `oskey:v1:`).
     - **Why keyfile + hardware UUID instead of macOS Keychain for ad-hoc signed builds**: Without an Apple Developer ID certificate, every upgrade changes the `.app` CDHash, causing macOS Keychain ACL checks to prompt users for their login password on every update. `0600` keyfile + `IOPlatformUUID` + `uid` gives strong machine-and-user binding with zero popup friction and zero external packages.
     - **File permissions**: `env_write()` enforces `os.chmod(path, 0o600)` on POSIX.
     - **Silent migration**: On macOS/Linux startup, `migrate_secrets_to_native()` (generalizing `migrate_secrets_to_dpapi()`) automatically upgrades any legacy PBKDF2 `*_ENC` slots in `.env` to `oskey:v1:`.
     - **Backward-compatible decrypt**: `_decrypt_secret()` dispatches by prefix (`dpapi:v1:` on Windows, `oskey:v1:` on POSIX, legacy PBKDF2 fallback everywhere).

4. **Native Save Dialog (`save_file_dialog(window, default_name, ext, label)`)**
   - **Windows**: Existing `comdlg32.GetSaveFileNameW` preserved unchanged.
   - **macOS / Linux inside active `pywebview` window**: Calls `window.create_file_dialog(webview.SAVE_DIALOG, directory=..., save_filename=default_name, file_types=(f"{label} (*.{ext})", "All files (*.*)"))` (runs on native UI thread via Cocoa `NSSavePanel` / GTK `GtkFileChooserNative`, normalizing `str` vs `tuple`/`list` vs `None`).
   - **macOS outside `pywebview` (`--window browser` / `app`)**: Uses `osascript` `POSIX path of (choose file name with prompt ... default name ...)` (canceled returns `None`).
   - **Linux (`--window app` / `browser` / packaged default)**: Probes `zenity --file-selection --save --confirm-overwrite` then `kdialog --getsavefilename`; if neither is installed, returns a sentinel (`DIALOG_UNAVAILABLE`) so the HTTP endpoint returns `{"ok": False, "fallback": True}` and the frontend triggers standard browser `Blob` download cleanly. `/api/health` exposes accurate `nativeDialog` capability per session.

5. **Real-ESRGAN Binary Discovery (`find_esrgan_binary(asset_fn)`)**
   - **Windows**: `esrgan/realesrgan-ncnn-vulkan.exe` (unchanged).
   - **macOS & Linux**: `esrgan/realesrgan-ncnn-vulkan` (ensures executable bit `0o111` if missing, and passes explicit `-m <models_dir>` pointing to `esrgan/models` so `.app` bundle or AppImage FUSE mount layouts never break relative model lookup).
   - Includes clear diagnostic handling if binary is absent, Vulkan/Metal initialization fails, or `OSError` `Errno 86` occurs.

6. **Desktop & Browser Discovery Utilities**
   - `open_path(target)`: `os.startfile` (Win) / `open` (macOS) / `xdg-open` (Linux).
   - `notify_dialog(title, message)`: Win32 `MessageBoxW` (Win) / `osascript display dialog` (macOS) / `zenity --info` → `kdialog --msgbox` → `notify-send` → stderr log (Linux).
   - `focus_existing_instance()`: Win32 `EnumWindows` (Win) / `osascript -e 'tell application "无限画布" to activate'` (macOS) / `wmctrl -a` or `xdotool search --name` best-effort (Linux).
   - `find_chromium_binary() -> tuple[str, bool]` returning `(path, is_snap)`:
     - **Windows**: existing `_edge_exe()` (Edge) unchanged.
     - **macOS**: probes `/Applications/Google Chrome.app/...`, `/Applications/Microsoft Edge.app/...`, `/Applications/Brave Browser.app/...`, `/Applications/Chromium.app/...`.
     - **Linux**: probes `google-chrome`, `google-chrome-stable`, `microsoft-edge`, `brave-browser`, `chromium`, `chromium-browser`, `vivaldi` (preferring non-Snap binaries before Snap binaries so isolated `--user-data-dir` works cleanly when both exist!). Detects Snap confinement when resolved path starts with `/snap/` or points to `/usr/bin/snap`.

---

### 4.2 Native Window Shell, Linux Chromium Lifecycle & Frontend `snc-shell` Decoupling

#### Current Coupling Fixed
In `proto/server.py` (`run_native`) and `proto/canvas.src.html` (L28054):
- `run_native()` previously hardcoded `gui="edgechromium"`, defaulted `frameless=True`, and omitted `js_api=api` when `frameless=False`.
- `proto/canvas.src.html` added `html.snc-shell` (custom Windows titlebar with min/max/close buttons) whenever `window.pywebview.api` existed.

#### Cross-Platform Behavior
1. **Default `frameless` per OS**:
   - **Windows**: `frameless = not args.classic_window` (default `True` — unchanged).
   - **macOS & Linux**: `frameless = False` (always uses native OS window titlebar / traffic lights / WM decorations).
2. **Always attach `js_api=api`** in `webview.create_window(APP_NAME, url, js_api=api, ...)` even when `frameless=False`, so native close/save confirmation (`__sncRequestQuit`), save dialogs, and `WindowApi.win_state()` work on macOS and source-mode Linux.
3. **`WindowApi.win_state()`**:
   - Returns `{"ok": True, "frameless": bool(_WIN["frameless"]), "platform": platform_os.platform_id(), "maximized": ..., "hwnd": hwnd, "tray": ...}`.
   - On macOS/Linux (`frameless=False`), `ok` is `True` even without a Win32 `hwnd`.
4. **Frontend `canvas.src.html` shell guard**:
   - Only add `document.documentElement.classList.add("snc-shell")` when `st && st.frameless === true` (or `?shell=1` on Windows). When `frameless === false`, keep `html.snc-shell` removed so there is **never a double titlebar**, while keeping `window.pywebview.api` hooks active for quit-save confirmation.
5. **Per-OS Runtime Dispatch**:
   - **Windows (`--window native`)**: `pywebview` with `gui="edgechromium"` + `_patch_webview_mic_permission()` (unchanged).
   - **macOS (`--window native`)**: `pywebview` with `gui="cocoa"` (`WKWebView`), `private_mode=False`, `storage_path=store`.
     - **macOS Native Edit Menu Patch**: Verifies/registers standard Cocoa `Edit` menu (`Cut/Copy/Paste/Select All/Undo/Redo`) on `pywebview` startup so `Cmd+C/V/X/A/Z` work inside `<textarea>` and canvas.
     - **macOS `closing` event**: Hooks `window.events.closing` cleanly so clicking the red close button or `Cmd+Q` flushes unsaved state and exits cleanly without hanging the HTTP server.
   - **Linux (`--window native` / default)**:
     - Respects `SNC_LINUX_BACKEND` env override (`auto` | `chromium` | `gtk` | `browser`).
     - **Packaged Linux (`getattr(sys, "frozen", False)` or `__compiled__` present in Nuitka) in `auto` mode**:
       1. Launches **`run_chromium_app(url)`** directly (primary packaged Linux shell).
       2. If no Chromium-family browser is installed, gracefully opens the default browser (`xdg-open`) and keeps the local server alive until closed/interrupted.
     - **From-source Linux in `auto` mode**:
       1. If `SNC_LINUX_BACKEND=gtk` (or `auto` and `gi` + `WebKit2` are importable with `DISPLAY`/`WAYLAND_DISPLAY`), launches `pywebview` with `gui="gtk"`, falling back automatically to `run_chromium_app(url)` → default browser if GTK/WebKit fails.
       2. Otherwise launches `run_chromium_app(url)` → default browser.
   - **Linux `run_chromium_app(url)` Snap & Process Lifecycle Handling**:
     - **Non-Snap Chromium/Chrome/Edge/Brave**: Spawns with dedicated `--user-data-dir=<data_dir>/chromium_app --app=<url> --window-size=1440,920 --class=infinite-canvas`. Because the profile directory is isolated to Infinite Canvas, Chromium runs as an owned foreground process whose exit cleanly terminates `server.py`.
     - **Ubuntu Snap Chromium (`is_snap=True`)**: Never passes `--user-data-dir=~/.local/share/...` (blocked by Snap `home` AppArmor). Uses `--user-data-dir=~/snap/chromium/common/infinite-canvas` if `~/snap/chromium/common` is writable; otherwise omits `--user-data-dir` and launches `--app=<url>`.
     - **Fast-exit delegation guard**: If the browser launcher exits within < 3 seconds with exit code 0 (meaning it handed the window off to an existing browser process sharing the same profile), `server.py` does **not** terminate immediately; it stays alive serving `127.0.0.1:<port>` until the user closes the app (via `SIGINT`/`SIGTERM`, or an optional clean shutdown call on update) instead of dying and leaving a dead localhost page!
6. **Win32-only hooks guarded cleanly**:
   - `splash_show()` / `splash_text()` / `splash_close()`, `TrayIcon`, `_patch_webview_mic_permission()`, and Win32 `ctypes.windll` calls are cleanly no-op / gated behind `os.name == "nt"`.
   - `_icon_path()` returns `app.ico` (Win), `mark.png` (Linux), or `app.icns`/bundle icon (macOS).

---

### 4.3 Multi-Platform Update Manifest & Self-Update Flow

#### `update.json` Schema (100% Backward Compatible, All 5 Targets)
```json
{
  "latest": "3.19.0",
  "notes": "...",
  "url": "https://github.com/1490459250li-hub/infinite-canvas/releases/download/v3.19.0/Infinite-Canvas-Setup-3.19.0.exe",
  "sha256": "<win-x64-sha256>",
  "size": 123456789,
  "notesByLocale": { "zh-CN": "...", "...": "..." },
  "assets": {
    "win-x64": {
      "url": "https://github.com/1490459250li-hub/infinite-canvas/releases/download/v3.19.0/Infinite-Canvas-Setup-3.19.0.exe",
      "sha256": "<64-hex>",
      "size": 123456789,
      "kind": "setup"
    },
    "darwin-arm64": {
      "url": "https://github.com/1490459250li-hub/infinite-canvas/releases/download/v3.19.0/Infinite-Canvas-3.19.0-macos-arm64.dmg",
      "sha256": "<64-hex>",
      "size": 70000000,
      "kind": "dmg"
    },
    "darwin-x64": {
      "url": "https://github.com/1490459250li-hub/infinite-canvas/releases/download/v3.19.0/Infinite-Canvas-3.19.0-macos-x64.dmg",
      "sha256": "<64-hex>",
      "size": 70000000,
      "kind": "dmg"
    },
    "linux-x64": {
      "url": "https://github.com/1490459250li-hub/infinite-canvas/releases/download/v3.19.0/Infinite-Canvas-3.19.0-linux-x86_64.AppImage",
      "sha256": "<64-hex>",
      "size": 65000000,
      "kind": "appimage"
    },
    "linux-x64-deb": {
      "url": "https://github.com/1490459250li-hub/infinite-canvas/releases/download/v3.19.0/infinite-canvas_3.19.0_amd64.deb",
      "sha256": "<64-hex>",
      "size": 65000000,
      "kind": "deb"
    }
  }
}
```

#### Behavior by Platform & Install Kind
1. **Asset resolution**:
   - `_select_update_asset(manifest)` resolves `platform_os.update_asset_key()` inside `manifest["assets"]` first; on `win-x64`, falls back to legacy top-level `url`/`sha256`; on GitHub Releases API fallback, matches asset suffixes (`.exe`, `-macos-arm64.dmg`, `-macos-x64.dmg`, `-linux-x86_64.AppImage`, `_amd64.deb`).
   - `_validate_remote_update_url()` allows extensions `(.exe, .zip, .dmg, .appimage, .deb)` while enforcing the existing HTTPS GitHub host allowlist, anti-HTML-interception check, and strict 64-hex SHA-256 verification.
2. **Apply update (`update_apply()`) & Frontend `should_quit` Contract**:
   - **Windows (`setup`/`zip`)**: Unchanged (`apply.ps1` silent `/S` setup or zip swap), returns `{"ok": True, "should_quit": True}`.
   - **macOS (`dmg`)**: Mounts/opens the verified `<data_dir>/update/v<ver>.dmg` in Finder via `open <dmg>` so the user drags `无限画布.app` into `/Applications`, and returns `{"ok": True, "should_quit": True}` so the running app quits cleanly and Finder does not report "app is in use".
   - **Linux AppImage (`appimage`)**: When `$APPIMAGE` exists and is writable, spawns a detached `/bin/sh` helper that waits for PID exit, atomically replaces `$APPIMAGE` (`chmod +x`), and relaunches it; returns `{"ok": True, "should_quit": True}`. (If `$APPIMAGE` is read-only, opens the downloaded AppImage directory and returns `should_quit: False` with instructions.)
   - **Linux `.deb` (`deb`)**: Downloads and SHA-256 verifies `infinite-canvas_<ver>_amd64.deb` into `<data_dir>/update/`, opens the directory in the file manager, and returns `{"ok": True, "should_quit": False, "manual": True, "message": "sudo apt install <path>"}`.
   - **Frontend (`proto/canvas.src.html` L25398–25405)**: Only auto-quits after 600 ms when `a.should_quit !== false`; when `a.should_quit === false` (e.g. Linux `.deb`), re-enables the button and displays `a.message` right in the About panel so the user can copy-run the `sudo apt install` command cleanly!

---

### 4.4 Packaging, Build Tooling & 5-Job CI Pipeline

#### Shared Packaging Manifest (`tools/bundle_manifest.py`) & Verifier (`tools/check_bundle.py`)
- Single source of truth for all bundled data files/dirs (`canvas.html`, `mark.png`, `LICENSE`, `NOTICE.md`, `PRIVACY.md`, `art/`, `lab/`, `tokens.css`, `audio.js`, `pack-zh-TW.json`, `pack-i18n.json`, `home/**` including `ag-seasons.{css,js}`, `esrgan/models/*`) shared by `tools/build_nuitka.py`, `tools/build_macos.py`, `tools/build_linux.py`, and `tools/check_bundle.py` (which verifies required resources exist inside Windows dist, macOS `.app`, Linux `AppDir`, and `.deb` staging).

#### Pinned & Empirically Verified Upstream Real-ESRGAN Archives
- **macOS (`v0.2.5.0`)**: `realesrgan-ncnn-vulkan-20220424-macos.zip`
  - Verified SHA-256: `e0ad05580abfeb25f8d8fb55aaf7bedf552c375b5b4d9bd3c8d59764d2cc333a`
  - Verified Mach-O Universal2 fat binary (`0xcafebabe`) with **both native `arm64` and `x86_64` slices**.
- **Linux (`v0.2.5.0`)**: `realesrgan-ncnn-vulkan-20220424-ubuntu.zip`
  - Verified SHA-256: `e5aa6eb131234b87c0c51f82b89390f5e3e642b7b70f2b9bbe95b6a285a40c96`
  - Verified Linux x86_64 ELF binary.

#### macOS Build Script (`tools/build_macos.py`)
1. Generates `proto/app.icns` from `tools/icon-src.png` via macOS `sips` + `iconutil` (16–1024px retina iconset).
2. Downloads pinned `realesrgan-ncnn-vulkan-20220424-macos.zip`, verifies SHA-256, extracts `realesrgan-ncnn-vulkan`, thins to target arch via `lipo -thin <arm64|x86_64>` (saves ~13 MB and ensures clean native single-arch binary), and sets `0755`.
3. Runs Nuitka on macOS:
   - `--standalone --macos-create-app-bundle`
   - `--macos-app-name=无限画布 --macos-app-icon=app.icns --macos-app-version=<APP_VERSION> --macos-signed-app-name=com.infinitecanvas.app`
   - `--include-module=storage --include-module=platform_os --include-package=vtracer --include-package-data=webview`
   - Syncs `proto/home/**` and shared manifest assets into `.app/Contents/MacOS/`.
4. Patches `.app/Contents/Info.plist`:
   - `CFBundleIdentifier = com.infinitecanvas.app`
   - `CFBundleDisplayName = 无限画布`
   - `NSHighResolutionCapable = true`
   - `NSMicrophoneUsageDescription = 用于画布助手的本地语音输入功能（默认关闭，仅在设置中手动开启后使用）。`
   - `LSMinimumSystemVersion = 12.0`
5. Code signing:
   - **Default (no Apple Developer account)**: `codesign --force --deep --sign - "无限画布.app"` (required on Apple Silicon `arm64` to prevent `SIGKILL (Code Signature Invalid)`).
   - **Optional future upgrade**: If `APPLE_SIGN_IDENTITY` env var is present, uses Developer ID hardened runtime + optional `xcrun notarytool` stapling automatically.
6. DMG creation:
   - Stages `无限画布.app`, `/Applications` symlink, and concise bilingual `首次打开说明-ReadMe.txt` (explaining macOS Gatekeeper right-click → Open or `xattr -cr /Applications/无限画布.app`).
   - Builds compressed UDZO DMG via `hdiutil create`: `Infinite-Canvas-<ver>-macos-<arch>.dmg` + `.sha256` metadata JSON.

#### Linux Build Script (`tools/build_linux.py`)
1. Runs inside an **`ubuntu:22.04` (glibc 2.35) Docker container** (with Python 3.12 installed) on the `ubuntu-24.04` CI runner so compiled binaries link against `GLIBC <= 2.35`.
2. Downloads pinned `realesrgan-ncnn-vulkan-20220424-ubuntu.zip`, verifies SHA-256, extracts `realesrgan-ncnn-vulkan`, sets `0755`.
3. Runs Nuitka on Linux (`--standalone --assume-yes-for-downloads --include-module=storage --include-module=platform_os --include-package=vtracer`), intentionally **excluding `pywebview`/GTK** from packaged Linux builds, and syncs `proto/home/**` + shared manifest assets.
4. Verifies max `GLIBC_` symbol version in compiled binary is `<= 2.35` via `readelf`/`objdump`.
5. Builds **two** native Linux artifacts:
   - **AppImage** (`Infinite-Canvas-<ver>-linux-x86_64.AppImage`):
     - Standard `AppDir` (`AppRun`, `infinite-canvas.desktop`, `infinite-canvas.png`, `usr/bin/infinite-canvas/`).
     - Packed with pinned SHA-256-verified `appimagetool-x86_64.AppImage` (`ARCH=x86_64 --appimage-extract-and-run`, zero FUSE needed in CI).
   - **Debian package** (`infinite-canvas_<ver>_amd64.deb`):
     - Built via `dpkg-deb --build` installing to `/opt/infinite-canvas/` (including `.deb-install` marker file), `/usr/bin/infinite-canvas` symlink, `/usr/share/applications/infinite-canvas.desktop`, `/usr/share/icons/hicolor/256x256/apps/infinite-canvas.png`.
     - Declares gentle `Recommends: chromium | google-chrome-stable | chromium-browser, zenity | kdialog, libvulkan1` (zero hard GTK/GI dependencies).
6. Emits `.sha256` metadata JSON for both `.AppImage` and `.deb`.

#### Unified Release Manifest Tool (`tools/merge_update_manifest.py`)
- Reads `proto/update.json` (version, `notes`, `notesByLocale`) + all 5 built installer files (`win-x64`, `darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-x64-deb`), computes real SHA-256 digests and exact byte sizes, normalizes the Windows release copy to `Infinite-Canvas-Setup-<ver>.exe`, and writes the unified `update.json`.

#### GitHub Actions 5-Job CI Pipeline (`.github/workflows/main.yml`)
Top-level remains `permissions: contents: read`!
1. **`fast-checks`** (matrix: `windows-latest` + `ubuntu-24.04`): i18n strict, `test_pack_i18n`, `test_v318_frontend_safety`, `canvas.html` parity, `py_compile`, and ALL `tests/test_v318_*.py` + `tests/test_v319_platform.py`.
2. **`build-windows-setup`** (`windows-latest`, `needs: fast-checks`): unchanged Windows Nuitka + `make_setup.py` + `check_installer.py`; uploads `infinite-canvas-setup-win64`.
3. **`build-macos-dmg`** (`needs: fast-checks`, matrix: `macos-15` [`arm64`] + `macos-15-intel` [`x64`]): runs `tools/build_macos.py`, `tools/check_bundle.py`, `codesign --verify --deep --strict`, headless `--window browser --no-open` `/api/health` smoke test; uploads `infinite-canvas-macos-<arch>`.
4. **`build-linux-packages`** (`needs: fast-checks`, `runs-on: ubuntu-24.04` executing build inside `ubuntu:22.04` container with Python 3.12): runs `tools/build_linux.py`, `tools/check_bundle.py`, glibc `<= 2.35` check, headless `--window browser --no-open` `/api/health` smoke test; uploads `infinite-canvas-linux-x64` (`.AppImage` + `.deb`).
5. **`assemble-release`** (`needs: [build-windows-setup, build-macos-dmg, build-linux-packages]`, `runs-on: ubuntu-24.04`, job-scoped `permissions: contents: write`):
   - Downloads all 4 build artifacts, ensures Windows installer is named `Infinite-Canvas-Setup-<ver>.exe` for Release URL parity, runs `tools/merge_update_manifest.py` to produce the unified `update.json`, and uploads `infinite-canvas-release-bundle` artifact on every push/manual dispatch.
   - **On `refs/tags/v*` only**: Uses `gh release create "$TAG" --draft` (or updates existing draft) to attach all 5 installers + unified `update.json` with release notes, ready for 1-click publish!

---

## 5. Testing & Verification Strategy

1. **Cross-platform unit tests (`tests/test_v319_platform.py`)**:
   - `resolve_data_dir()` on mocked `win` / `darwin` / `linux` (including `XDG_DATA_HOME` override and legacy `~/InfiniteCanvas` migration).
   - `oskey:v1:` secret encrypt/decrypt round-trip, wrong-machine-ID rejection, `0600` file permissions enforcement on POSIX, and silent legacy-to-`oskey:v1:` migration.
   - `WindowApi.win_state()` returning `frameless: False` on non-Windows and frontend `snc-shell` guard assertion.
   - `linux_install_kind()` & `_select_update_asset()` across all 5 asset keys (`win-x64`, `darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-x64-deb`) plus backward compatibility with legacy Windows-only `update.json` and `should_quit: False` for `.deb`.
   - `find_chromium_binary()` Snap detection and `find_esrgan_binary()` filename resolution.
   - `tools/merge_update_manifest.py` round-trip test verifying all 5 SHA-256 hashes & legacy top-level Windows fields.
2. **Real Linux end-to-end verification (in Ubuntu 24.04 devbox)**:
   - Run `python3 proto/server.py --window browser --no-open` and verify `/api/health`, SQLite storage creation under `~/.local/share/InfiniteCanvas/storage/canvas.db`, `.env` `0600` + `oskey:v1:` encryption/decryption, `vtracer` SVG conversion, and headless Chrome UI check (`0` console errors, no double titlebar).
   - Validate `.deb` & AppDir packaging structure, `tools/check_bundle.py`, and CI workflow YAML syntax.
3. **Real Windows regression checks**:
   - All existing `tests/test_v318_*.py` (60 tests) and `tests/test_v318_frontend_safety.mjs` must stay 100% green on both Windows and Linux `fast-checks`.
4. **Live macOS & Linux CI smoke tests**:
   - On `macos-15`, `macos-15-intel`, and `ubuntu-24.04`, launch the freshly built standalone binaries with `--window browser --no-open` and assert `GET /api/health` returns `200 OK` with exact `APP_VERSION`!

---

## 6. Decisions Locked, Calls Made & Items Left to the Builder

### Decisions Locked With User
- **Approach A** (`Python 3.12 + Nuitka` + `platform_os.py`, `pywebview` on macOS, Chromium `--app` primary on packaged Linux).
- **No Apple Developer account** → ad-hoc signing (`codesign --force --deep --sign -`) + bilingual Gatekeeper first-launch ReadMe + drop-in env hooks for future Developer ID signing.
- **Packaged Linux shell** → System Chrome/Chromium/Edge/Brave `--app=` primary window (with Snap Chromium AppArmor handling & default-browser fallback; `WebKitGTK` supported for from-source runs).
- **Linux compatibility floor** → Built in `ubuntu:22.04` (glibc 2.35) Docker container on `ubuntu-24.04` CI runner to cover Ubuntu 22.04/24.04/26.04, Debian 12+, Fedora, and Arch.
- **CI Release automation** → 5th fan-in job (`assemble-release`) merges unified `update.json` and creates a **Draft GitHub Release** on `v*` tag pushes (`contents: write` scoped strictly to that job).
- **Enterprise monetization** → Deferred to a separate follow-up project after macOS & Linux ship.

### Engineering Calls Made During Design & Review
- **Dedicated `linux-x64-deb` asset + `should_quit: false` contract**: Added `linux-x64-deb` alongside `linux-x64` (AppImage) in `update.json`, with `/opt/infinite-canvas/.deb-install` marker detection and frontend `should_quit` handling so `.deb` users download & SHA-256-verify the real `.deb` and see `sudo apt install` guidance without the window auto-closing.
- **Native macOS `arm64`/`x64` Real-ESRGAN thinning**: Verified upstream `realesrgan-ncnn-vulkan-20220424-macos.zip` is a Universal2 fat binary (`arm64` + `x86_64`); `build_macos.py` runs `lipo -thin` per arch to save ~13 MB per DMG with zero Rosetta 2 dependency.
- **Active 2027 GitHub Actions macOS runners**: Updated from retired `macos-14`/`macos-13` to active `macos-15` (arm64) and `macos-15-intel` (x64).
- **macOS Keychain avoidance for ad-hoc builds**: Used `0600` `.master.key` + `IOPlatformUUID` + POSIX `uid` (`oskey:v1:`) instead of macOS Keychain to avoid password-prompt loops on every ad-hoc-signed upgrade.
- **Snap Chromium & fast-exit launcher guard**: Explicitly avoid `~/.local/share/...` `--user-data-dir` on Snap Chromium and keep `server.py` alive when Chromium hands off a window to an existing browser process.

### Decisions Left to the Builder
- Exact internal helper decomposition inside `proto/platform_os.py`, `tools/bundle_manifest.py`, and `tools/merge_update_manifest.py`.
- Exact pinned SHA-256 for `appimagetool-x86_64.AppImage` (verified live from upstream AppImageKit release during implementation).
- Exact i18n copy for any new Linux `.deb` / macOS Gatekeeper update hints (must pass `node tools/i18n-check.mjs --strict` across all 8 locales).
