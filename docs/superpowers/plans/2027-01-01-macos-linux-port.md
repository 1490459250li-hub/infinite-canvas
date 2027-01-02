# Infinite Canvas — macOS & Linux Cross-Platform Desktop Port Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver first-class macOS (`arm64`/`x64` `.dmg`) and Linux (`x86_64` `.AppImage` + `.deb`) desktop builds, cross-platform runtime primitives, 5-asset auto-update support, and a 5-job GitHub Actions Draft Release pipeline with zero Windows regressions.

**Architecture:** Extract all OS-specific behavior from `proto/server.py` into pure-stdlib `proto/platform_os.py`, decouple Windows custom titlebar chrome (`html.snc-shell`) from `window.pywebview.api`, use `pywebview` (`WKWebView`) on macOS and system Chromium `--app=` (with Snap AppArmor + delegation guards and default-browser fallback) on packaged Linux, share one asset manifest across all 3 packagers, and compile Linux inside an `ubuntu:22.04` (glibc 2.35) container on GitHub Actions.

**Tech Stack:** Python 3.12 (stdlib + `pywebview==6.2.1` + `vtracer==1.0.0` + `requests==2.34.2` + `Nuitka==4.4.1`), HTML/CSS/JS (`proto/canvas.src.html` → `proto/canvas.html` via `node tools/obfuscate.mjs`), `hdiutil`/`codesign`/`lipo` (macOS), `appimagetool 1.9.1` & `dpkg-deb` (Linux), GitHub Actions (`windows-latest`, `macos-15`, `macos-15-intel`, `ubuntu-24.04` + `ubuntu:22.04` container).

**Spec:** `docs/superpowers/specs/2027-01-01-macos-linux-port-design.md`

## Global Constraints

- **Zero Windows regressions**: Windows `dpapi:v1:`, Win32 frameless shell (`edgechromium`), Win32 tray/splash, `tools/build_nuitka.py`, `installer/make_setup.py`, `apply.ps1`, and legacy Windows-only `update.json` compatibility must remain functionally identical; all existing `tests/test_v318_*.py` and `tests/test_v318_frontend_safety.mjs` must stay 100% green on both Windows and Linux.
- **No Apple Developer account**: macOS `.app` uses ad-hoc signing (`codesign --force --deep --sign -`), includes bilingual Gatekeeper ReadMe (`首次打开说明-ReadMe.txt`), and uses `0600` `.master.key` + `IOPlatformUUID` (`oskey:v1:`) instead of macOS Keychain; optional `APPLE_SIGN_IDENTITY` / `notarytool` hooks activate only when env vars are set.
- **Packaged Linux shell & glibc floor**: Packaged Linux excludes `pywebview`/`PyGObject`, launches system Chromium/Chrome/Edge/Brave `--app=` (falling back to `xdg-open`), and is compiled in an `ubuntu:22.04` container verifying required `GLIBC_` symbol versions `<= 2.35`.
- **Pinned & verified upstream binaries (never committed to Git)**:
  - `realesrgan-ncnn-vulkan-20220424-macos.zip`: SHA-256 `e0ad05580abfeb25f8d8fb55aaf7bedf552c375b5b4d9bd3c8d59764d2cc333a` (Universal2 fat Mach-O; thinned via `lipo -thin <arch>`).
  - `realesrgan-ncnn-vulkan-20220424-ubuntu.zip`: SHA-256 `e5aa6eb131234b87c0c51f82b89390f5e3e642b7b70f2b9bbe95b6a285a40c96` (x86_64 ELF).
  - `appimagetool-x86_64.AppImage` (`v1.9.1`): URL `https://github.com/AppImage/appimagetool/releases/download/1.9.1/appimagetool-x86_64.AppImage`, SHA-256 `ed4ce84f0d9caff66f50bcca6ff6f35aae54ce8135408b3fa33abfc3cb384eb0`.
- **Active GitHub Actions runners (2027)**: `windows-latest`, `macos-15` (arm64), `macos-15-intel` (x64), `ubuntu-24.04` (with `ubuntu:22.04` container for Linux Nuitka build); workflow top-level stays `permissions: contents: read`, with `permissions: contents: write` scoped strictly to `assemble-release` (creating Draft GitHub Release only on `refs/tags/v*`).
- **Frontend build & i18n integrity**: After any edit to `proto/canvas.src.html`, rebuild `proto/canvas.html` via `SNC_MINIFY=0 node tools/obfuscate.mjs` (byte-identical) and pass `node tools/i18n-check.mjs --strict`, `node tools/test_pack_i18n.mjs`, and `node tests/test_v318_frontend_safety.mjs`.
- **Enterprise monetization deferred**: Do not add any licensing/paywall logic in this milestone; keep `APP_VERSION` unchanged until release bump.

## Review Focus

1. **Corrupted/missing `.master.key` or cross-machine `.env` copy on POSIX**: `_decrypt_secret()` must return `None` without raising, and `migrate_secrets_to_native()` must skip unreadable slots without erasing valid keys — pinned in Task 1.
2. **Legacy `~/InfiniteCanvas` coexisting with a non-empty target data dir**: `resolve_data_dir()` must copy only missing files without overwriting newer files in target and enforce `0o700` on POSIX — pinned in Task 1.
3. **Ubuntu Snap Chromium + fast-exit delegation to an already-running browser**: `find_chromium_binary()` must prefer non-Snap binaries, never pass `~/.local/share/...` to Snap Chromium, and `run_chromium_app()` must keep `server.py` alive when the launcher exits in `< 3s` with code `0` — pinned in Task 2.
4. **Legacy Windows-only `update.json`/GitHub Release queried on Linux/macOS + read-only `$APPIMAGE`**: `_select_update_asset()` and `_parse_github_release()` must fall back cleanly to legacy top-level/Windows assets when no platform match exists, and `update_apply()` on a read-only `$APPIMAGE` must degrade to `should_quit: False` + folder open — pinned in Task 3.
5. **Accidental `GLIBC > 2.35` linkage or missing/drifted bundled files (`ag-seasons.js`, `LICENSE`, `canvas.html`)**: `tools/check_bundle.py` must reject missing manifest files, forbidden legacy dirs, or `MITNC-1.0`/`applyPackLang` drift across all 3 platforms, and `tools/build_linux.py` must reject ELF binaries requiring `GLIBC > 2.35` — pinned in Tasks 4 & 5.

---

## File Structure Map

| File | Action | Responsibility |
|---|---|---|
| `proto/platform_os.py` | Create | Pure-stdlib OS boundary: platform/arch/install-kind IDs, data dir + migration, `oskey:v1:` secret crypto, native save dialogs, Real-ESRGAN binary lookup, Chromium/Snap discovery, OS path/dialog/focus helpers |
| `proto/server.py` | Modify | Delegate OS primitives to `platform_os`; cross-platform `WindowApi`, `run_native` (macOS Cocoa Edit menu & `closing`, Linux source GTK), `run_chromium_app`, `main()` dispatch & `--no-open` fix; 5-asset `update_info`/`update_download`/`update_apply` |
| `proto/storage.py` | Modify | Update module docstring path comment to reference cross-platform `data_dir()` |
| `proto/canvas.src.html` + `proto/canvas.html` | Modify | Guard `html.snc-shell` behind `st.frameless === true`; respect `a.should_quit === false` in update apply flow and display `a.message` |
| `tools/bundle_manifest.py` | Create | Single source of truth for bundled data files/dirs, pinned Real-ESRGAN & `appimagetool` URLs/SHA-256 hashes, `home/**` & root license sync helpers |
| `tools/check_bundle.py` | Create | Cross-platform bundle integrity verifier for Windows dist, macOS `.app`, Linux `AppDir`, and `.deb` staging |
| `tools/merge_update_manifest.py` | Create | Fan-in manifest generator merging all 5 platform installers into unified `update.json` + normalizing Windows Release filename |
| `tools/build_nuitka.py` | Modify | Consume shared file list from `tools/bundle_manifest.py` and add `--include-module=platform_os` |
| `tools/check_installer.py` | Modify | Import `REQUIRED_FILES` / `FORBIDDEN_PATTERNS` from `tools/bundle_manifest.py` |
| `tools/build_macos.py` | Create | macOS `.icns`, SHA-256 Real-ESRGAN download + `lipo -thin`, Nuitka `.app`, `Info.plist`, ad-hoc/optional Developer ID codesign, UDZO `.dmg` + bilingual ReadMe |
| `tools/build_linux.py` | Create | Linux SHA-256 Real-ESRGAN download, Nuitka standalone (no `pywebview`), `GLIBC <= 2.35` symbol check, `AppDir` + `appimagetool` `.AppImage`, `dpkg-deb` `.deb` |
| `.github/workflows/main.yml` | Modify | 5-job CI matrix (`fast-checks` Win+Ubuntu, `build-windows-setup`, `build-macos-dmg`, `build-linux-packages` in `ubuntu:22.04` container, `assemble-release` Draft Release) |
| `README.md` | Modify | Document macOS (Apple Silicon / Intel + Gatekeeper) and Linux (`.AppImage` / `.deb`) installation & build steps |
| `tests/test_v319_platform.py` | Create | Unit tests for `platform_os`, `oskey:v1:`, window shell/Snap Chromium lifecycle, and 5-asset update pipeline |
| `tests/test_v319_packaging.py` | Create | Unit tests for `bundle_manifest`, `check_bundle`, `merge_update_manifest`, `build_macos`/`build_linux` helpers, glibc gate, and real `dpkg-deb` packaging check |
| `tests/test_v318_frontend_safety.mjs` | Modify | Add static assertions for `st.frameless` `snc-shell` guard and `should_quit === false` update guard |

---

## Phase 1: Runtime Platform Boundary & Window Shell

### Task 1: Create `proto/platform_os.py` & Wire Core OS Primitives + `oskey:v1:` Secrets

**Files:**
- Create: `proto/platform_os.py`
- Modify: `proto/server.py:1581-1605`, `proto/server.py:1947-1992`, `proto/server.py:2234-2365`, `proto/server.py:3023-3250`, `proto/server.py:10567-10637`, `proto/server.py:11141-11187`, `proto/server.py:12251-12265`
- Modify: `proto/storage.py:1-10`
- Test: `tests/test_v319_platform.py`

**Interfaces:**
- Consumes: Python 3.12 stdlib only (`os`, `sys`, `stat`, `hmac`, `hashlib`, `base64`, `secrets`, `shutil`, `platform`, `subprocess`, `pathlib`).
- Produces (exported from `proto/platform_os.py`):
  - `OSKEY_PREFIX = "oskey:v1:"`, `DIALOG_UNAVAILABLE = object()`
  - `platform_id() -> str` (`"win" | "darwin" | "linux"`)
  - `arch_id() -> str` (`"x64" | "arm64"`)
  - `linux_install_kind(exe_path: str | None = None, env: dict | None = None) -> str` (`"appimage" | "deb" | "portable"`)
  - `update_asset_key(plat: str | None = None, arch: str | None = None, install_kind: str | None = None) -> str` (`"win-x64" | "darwin-arm64" | "darwin-x64" | "linux-x64" | "linux-x64-deb"`)
  - `resolve_data_dir(app_dir_name: str = "InfiniteCanvas", legacy_names: tuple[str, ...] = ("SenseNovaCanvas",), plat: str | None = None, env: dict | None = None, home: str | None = None) -> str`
  - `posix_machine_id(plat: str | None = None) -> str`
  - `encrypt_oskey_secret(plaintext: str, data_dir_path: str, machine_id: str | None = None, uid: int | None = None) -> str`
  - `decrypt_oskey_secret(payload: str, data_dir_path: str, machine_id: str | None = None, uid: int | None = None) -> str | None`
  - `save_file_dialog(window, default_name: str, ext: str, label: str = "文件") -> str | None | object` (returns full path `str`, `""` on cancel, `DIALOG_UNAVAILABLE` if no native dialog backend exists)
  - `native_dialog_available(window=None, plat: str | None = None) -> bool`
  - `find_esrgan_binary(asset_fn) -> tuple[str, str]` (returns `(exe_path, models_dir)`, ensuring `0o111` on POSIX)
  - `find_chromium_binary(plat: str | None = None) -> tuple[str, bool]` (returns `(exe_path, is_snap)`)
  - `open_path(target: str) -> None`
  - `notify_dialog(title: str, message: str) -> bool`
  - `focus_existing_instance(app_name: str) -> bool`
- Produces (in `proto/server.py`): `migrate_secrets_to_native() -> int` (with `migrate_secrets_to_dpapi` retained as backward-compatible alias calling it on Windows).

- [ ] **Step 1: Write failing tests for `platform_os` data paths, `oskey:v1:` secrets, migration, Real-ESRGAN, and Chromium/Snap detection**

Create `tests/test_v319_platform.py` with tests covering:
- `test_platform_and_asset_key_matrix`: asserts `update_asset_key` returns `"win-x64"`, `"darwin-arm64"`, `"darwin-x64"`, `"linux-x64"` (for `"appimage"` / `"portable"`), and `"linux-x64-deb"` (for `"deb"`), and `linux_install_kind` detects `APPIMAGE` env var vs `/opt/infinite-canvas/.deb-install` marker.
- `test_resolve_data_dir_per_os_and_non_destructive_migration`: verifies macOS (`~/Library/Application Support/InfiniteCanvas`), Linux default (`~/.local/share/InfiniteCanvas`), Linux `XDG_DATA_HOME`, POSIX `0o700` mode, and Review Focus #2 (existing `~/InfiniteCanvas` merges missing `old.txt` into non-empty target without overwriting existing `newer.txt`).
- `test_oskey_roundtrip_wrong_machine_corrupt_key_and_permissions`: verifies `oskey:v1:` encrypt/decrypt round-trip, `0o600` mode on `.master.key`, rejection (`None`) when `machine_id` or `uid` changes, and Review Focus #1 (truncated/corrupted `.master.key` or deleted `.master.key` causes `decrypt_oskey_secret` to return `None` without raising).
- `test_server_migrate_secrets_to_native_upgrades_legacy_and_preserves_valid`: seeds a legacy PBKDF2 `*_ENC` slot + one corrupt `*_ENC` slot in temp `.env` on POSIX, runs `server.migrate_secrets_to_native()`, asserts the valid slot now starts with `oskey:v1:` and decrypts cleanly, the corrupt slot did not crash migration, and `.env` permissions are `0o600`.
- `test_find_esrgan_binary_posix_and_models_dir`: verifies POSIX looks up `esrgan/realesrgan-ncnn-vulkan` (no `.exe`), adds executable mode `0o111`, and returns `esrgan/models`; Windows looks up `realesrgan-ncnn-vulkan.exe`.
- `test_find_chromium_prefers_non_snap_and_flags_snap`: mocks `shutil.which` + `os.path.realpath` to verify `/usr/bin/google-chrome` wins over `/snap/bin/chromium` (`is_snap=False`), and when only `/snap/bin/chromium` (or symlink to `/usr/bin/snap`) exists, returns `(path, True)`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `python3 -m unittest tests/test_v319_platform.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'platform_os'`

- [ ] **Step 3: Implement `proto/platform_os.py`**

Implement all functions in the Interfaces block above using Python 3.12 stdlib only:
- `resolve_data_dir`: Windows `%LOCALAPPDATA%\<app_dir_name>` (migrating `%LOCALAPPDATA%\SenseNovaCanvas`), macOS `~/Library/Application Support/<app_dir_name>` (migrating `~/InfiniteCanvas`), Linux `${XDG_DATA_HOME:-~/.local/share}/<app_dir_name>` (migrating `~/InfiniteCanvas`). Enforce `os.chmod(target, 0o700)` on POSIX.
- `oskey:v1:`: create `<data_dir>/.master.key` atomically via `os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)` with 32 random bytes (if file exists, require `len == 32`, else return `None` on decrypt and never overwrite an existing non-empty file silently). Derive per-message 32B key via `HMAC-SHA256(master_key, b"oskey:v1|" + salt + b"|" + machine_id + b"|" + str(uid))`, encrypt via HMAC-SHA256 counter stream mask (same pattern as `server._stream_mask`), authenticate `nonce + ciphertext` with 16B HMAC-SHA256 tag, encode as `oskey:v1:` + urlsafe base64 of `salt(16) + nonce(16) + tag(16) + body`.
- `posix_machine_id`: macOS parses `IOPlatformUUID` from `ioreg -rd1 -c IOPlatformExpertDevice` (cached); Linux reads `/etc/machine-id` then `/var/lib/dbus/machine-id` (cached); fallback `platform.node()`.
- `save_file_dialog`: if `window` has `create_file_dialog` (active `pywebview` window on macOS/Linux), invoke `window.create_file_dialog(webview.SAVE_DIALOG, ...)` normalizing `str`/`tuple`/`list`/`None`; else on macOS call `osascript` `POSIX path of (choose file name ...)` (return `""` on user cancel `-128`); else on Linux probe `zenity --file-selection --save --confirm-overwrite` then `kdialog --getsavefilename` (return `""` on exit code 1 cancel, `DIALOG_UNAVAILABLE` if neither binary is installed).
- `find_chromium_binary`: on Linux check non-Snap paths first (`google-chrome`, `google-chrome-stable`, `microsoft-edge`, `brave-browser`, `chromium`, `chromium-browser`, `vivaldi`), holding any Snap candidate (`/snap/` or `realpath == /usr/bin/snap`) as secondary fallback so native Chromium always beats Snap when both exist.

- [ ] **Step 4: Wire `proto/platform_os.py` into `proto/server.py` and update `proto/storage.py` docstring**

Update `proto/server.py` at the exact locations audited:
- Import `platform_os` near the top alongside `storage`.
- `data_dir()` (`proto/server.py:1981`): delegate to `platform_os.resolve_data_dir(DATA_DIR_NAME, (_LEGACY_DATA_DIR_NAME,))`.
- `open_logs_dir()` (`proto/server.py:2234`): delegate to `platform_os.open_path(target)`.
- `_save_dialog()` (`proto/server.py:2263`) & `save_export()`/`save_zip()`/`backup_export()`/`/api/save-file-raw`: on `os.name == "nt"` keep Win32 `GetSaveFileNameW` untouched; on POSIX delegate to `platform_os.save_file_dialog(_WIN.get("frame"), default_name, ext, label)`; map `platform_os.DIALOG_UNAVAILABLE` to `None` (returning `{"ok": False, "fallback": True, "error": "系统对话框不可用"}` so frontend triggers Blob download cleanly).
- `_encrypt_secret` / `_decrypt_secret` / `migrate_secrets_to_native` (`proto/server.py:3203-3250`): Windows keeps `dpapi:v1:`; POSIX encrypts with `platform_os.encrypt_oskey_secret(plaintext, data_dir())`, decrypts `oskey:v1:` via `platform_os.decrypt_oskey_secret`, falls back to `_decrypt_legacy_machine_secret` for legacy entries; `migrate_secrets_to_native()` upgrades legacy `*_ENC` slots to `dpapi:v1:` on Windows or `oskey:v1:` on POSIX (keep `migrate_secrets_to_dpapi` calling `migrate_secrets_to_native` on Windows for compatibility). Ensure `env_write()` (`proto/server.py:1581`) already `chmod 0o600` on POSIX.
- `_esrgan_exe()` & `run_esrgan()` (`proto/server.py:10567-10637`): use `platform_os.find_esrgan_binary(_asset_path)`, pass explicit `["-m", models_dir]` when `models_dir` exists, and handle `OSError` `errno.ENOEXEC` / `86` (`Bad CPU type`) with a clear diagnostic message.
- `_notice()` (`proto/server.py:11141`), `_focus_existing_window()` (`proto/server.py:11152`), and `__main__` crash dialog (`proto/server.py:12260`): keep Win32 path on `os.name == "nt"`, delegate to `platform_os.notify_dialog` / `platform_os.focus_existing_instance` on POSIX.
- `proto/storage.py:4`: update comment to mention Windows/macOS/Linux standard data dir paths.

- [ ] **Step 5: Run new + existing unit tests**

Run: `python3 -m unittest tests/test_v319_platform.py -v && python3 -m unittest discover -s tests -p "test_v318_*.py" -v`
Expected: ALL PASS (0 failures, 0 errors; existing 60 v3.18 tests green).

- [ ] **Step 6: Commit Task 1**

```bash
git add proto/platform_os.py proto/server.py proto/storage.py tests/test_v319_platform.py
git commit -m "feat(platform): add platform_os abstraction, XDG/macOS paths, and oskey:v1 secrets"
```

---

### Task 2: Cross-Platform Window Shell, Linux Chromium `--app` Lifecycle & Frontend `snc-shell` Decoupling

**Files:**
- Modify: `proto/server.py:8109-8155`, `proto/server.py:10413-10425`, `proto/server.py:11548-11951`, `proto/server.py:12001-12174`
- Modify: `proto/canvas.src.html:27980-28135`
- Rebuild: `proto/canvas.html` (via `SNC_MINIFY=0 node tools/obfuscate.mjs`)
- Test: `tests/test_v319_platform.py`, `tests/test_v318_frontend_safety.mjs`

**Interfaces:**
- Consumes: `platform_os.platform_id`, `platform_os.find_chromium_binary`, `platform_os.native_dialog_available`, `platform_os.resolve_data_dir` from Task 1.
- Produces:
  - `WindowApi.win_state() -> dict` returning `{"ok": True, "frameless": bool, "platform": str, "maximized": bool, "hwnd": int, "tray": bool}` (where `ok` is `True` on macOS/Linux even when `hwnd == 0`).
  - `server._is_packaged_runtime() -> bool` (`getattr(sys, "frozen", False)` or `"__compiled__" in globals()`).
  - `server._build_chromium_app_cmd(exe: str, url: str, is_snap: bool, data_dir_path: str, home: str | None = None) -> tuple[list[str], bool]` returning `(argv, uses_isolated_profile)`.
  - `server.run_chromium_app(url: str, wait_page: float = 20.0) -> bool` (handles Snap profile confinement & `< 3s` fast-exit delegation guard).
  - `server._install_macos_edit_menu() -> bool` (verifies/installs Cocoa Edit menu for `Cmd+C/V/X/A/Z` on macOS `pywebview`, no-op on non-macOS).
  - `/api/health` adds `"platform": platform_os.platform_id()` and `"nativeDialog": bool(NATIVE_DIALOG)`.

- [ ] **Step 1: Write failing tests for `WindowApi.win_state`, Chromium Snap/delegation lifecycle, `main()` dispatch, and frontend `snc-shell` guard**

Add to `tests/test_v319_platform.py`:
- `test_window_api_win_state_non_windows_returns_ok_and_frameless_false`: sets `_WIN["frameless"] = False`, mocks `platform_os.platform_id` to `"darwin"`, asserts `WindowApi().win_state()` returns `ok=True`, `frameless=False`, `platform="darwin"`, `hwnd=0`.
- `test_build_chromium_app_cmd_isolates_native_and_avoids_dotdir_for_snap`: asserts non-Snap command includes `--user-data-dir=<data_dir>/chromium_app`, `--class=infinite-canvas`, `--app=<url>`, `uses_isolated_profile=True`; asserts Snap command NEVER contains `/.local/` in `--user-data-dir` (uses `~/snap/chromium/common/infinite-canvas` if writable, else omits `--user-data-dir` with `uses_isolated_profile=False`) — pins Review Focus #3.
- `test_run_chromium_app_fast_exit_delegation_keeps_server_alive`: mocks `subprocess.Popen` to exit in 0.05s with rc=0 while `LAST_PAGE_PING` becomes truthy and an interrupt event fires cleanly; asserts `run_chromium_app` does NOT return `False` prematurely and enters the alive-wait loop until interrupted — pins Review Focus #3.
- `test_default_frameless_and_linux_backend_resolution`: verifies Windows defaults `frameless=True`, macOS/Linux default `frameless=False`; packaged Linux `auto` mode picks `chromium` first (skipping `pywebview`), source Linux honors `SNC_LINUX_BACKEND=gtk|chromium|browser`.

Add to `tests/test_v318_frontend_safety.mjs`:
- Static assertion verifying the `sncWinFrame` bind script in `proto/canvas.src.html` checks `frameless` (`win_state`) before adding `"snc-shell"` class (never unconditionally calling `document.documentElement.classList.add("snc-shell")` whenever `window.pywebview.api` exists).

- [ ] **Step 2: Run tests to verify they fail**

Run: `python3 -m unittest tests/test_v319_platform.py -v && node tests/test_v318_frontend_safety.mjs`
Expected: FAIL on missing `_build_chromium_app_cmd` / `run_chromium_app` / `snc-shell` guard.

- [ ] **Step 3: Implement cross-platform window shell & Linux Chromium lifecycle in `proto/server.py`**

Update `proto/server.py`:
- `_icon_path()` (`L10413`): return `app.ico` on Windows, `mark.png` on Linux, `app.icns` (fallback `mark.png`) on macOS.
- `WindowApi.win_state()` (`L11567`): return `"ok": bool(hwnd) if os.name == "nt" else True`, `"frameless": bool(_WIN["frameless"])`, `"platform": platform_os.platform_id()`, `"maximized": _is_zoomed(hwnd) if os.name == "nt" else False`, `"hwnd": hwnd`, `"tray": bool(self._tray and self._tray.alive())`.
- `_patch_webview_mic_permission()` (`L11691`): early return immediately when `os.name != "nt"`.
- Add `_install_macos_edit_menu()` (on `sys.platform == "darwin"`, ensures Cocoa `NSApp.mainMenu()` has standard Edit menu items wired to `cut:`, `copy:`, `paste:`, `selectAll:`, `undo:`, `redo:` with `Cmd+X/C/V/A/Z/Shift+Z` when absent; safe no-op if `AppKit` unavailable).
- `run_native()` (`L11735`):
  - Always pass `js_api=api` in BOTH `frameless=True` and `frameless=False` branches of `webview.create_window(...)`.
  - Select `gui`: `"edgechromium"` on Windows, `"cocoa"` on macOS, `"gtk"` on Linux.
  - On macOS: hook `window.events.closing` to invoke `__sncFlushSave` best-effort (with short timeout) and clear tray/server cleanly; pass `func=_install_macos_edit_menu` (or run inside `on_loaded`) on macOS; skip Win32 `TrayIcon` thread when `os.name != "nt"`.
  - On Linux `gtk`: set default `WEBKIT_DISABLE_COMPOSITING_MODE=0` only if unset in `os.environ`.
- Implement `_is_packaged_runtime()`, `_build_chromium_app_cmd(...)`, and `run_chromium_app(url, wait_page=20.0)` (waits for `LAST_PAGE_PING`; if subprocess exits with code 0 in `< 3.0s` after launch — delegation to existing Chromium/Snap instance — stays alive waiting on shutdown event / `KeyboardInterrupt` instead of exiting immediately; otherwise waits for owned Chromium process exit).
- `main()` (`L12056`):
  - Compute `default_frameless = (os.name == "nt") and (not args.classic_window)`.
  - Set `NATIVE_DIALOG = (not _SAVE_DIALOG_DISABLED) and platform_os.native_dialog_available()` (and refresh inside `run_native` once `window` is created).
  - Fix `--no-open` in `args.window == "browser"`: only call `webbrowser.open(url)` when `not args.no_open`.
  - In `args.window == "app"`: call `run_edge_app(url)` on Windows, `run_chromium_app(url)` on macOS/Linux.
  - In `args.window == "native"`:
    - Windows: `run_native(..., frameless=default_frameless)` → `run_edge_app` → default browser (unchanged).
    - macOS: `run_native(..., frameless=False)` → `run_chromium_app` → default browser.
    - Linux: honor `SNC_LINUX_BACKEND` (`auto` | `chromium` | `gtk` | `browser`). In `auto`: packaged runtime runs `run_chromium_app` → default browser; from-source runtime tries `run_native(..., frameless=False)` only if `gi` + `WebKit2` importable with `DISPLAY`/`WAYLAND_DISPLAY`, else `run_chromium_app` → default browser.
- `/api/health` (`L8117`): add `"platform": platform_os.platform_id()` and `"nativeDialog": bool(NATIVE_DIALOG)`.

- [ ] **Step 4: Decouple `html.snc-shell` in `proto/canvas.src.html` and rebuild `proto/canvas.html`**

Update `proto/canvas.src.html` around `bind()` (`L28049-28056`):
- Query `a.win_state()` before adding `document.documentElement.classList.add("snc-shell")` and binding Win32 drag/edge-resize listeners:
  - Only add `"snc-shell"` and bind `.snc-winbar` / `.snc-top` drag / `.snc-edge` resize handlers when `st && st.frameless === true`.
  - When `st && st.frameless === false`, ensure `document.documentElement.classList.remove("snc-shell")` and keep `window.pywebview.api` ready for quit/save hooks without showing custom Windows chrome.
- Rebuild `proto/canvas.html`: `SNC_MINIFY=0 node tools/obfuscate.mjs`.

- [ ] **Step 5: Run full backend + frontend checks**

Run:
```bash
python3 -m unittest tests/test_v319_platform.py -v
python3 -m unittest discover -s tests -p "test_v318_*.py" -v
node tests/test_v318_frontend_safety.mjs
node tools/i18n-check.mjs --strict
cmp -s proto/canvas.src.html proto/canvas.html && echo "PARITY OK"
```
Expected: ALL PASS and `PARITY OK`.

- [ ] **Step 6: Commit Task 2**

```bash
git add proto/server.py proto/canvas.src.html proto/canvas.html tests/test_v319_platform.py tests/test_v318_frontend_safety.mjs
git commit -m "feat(shell): add macOS Cocoa/Linux Chromium shell lifecycle and decouple snc-shell"
```

---

## Phase 2: Cross-Platform Auto-Update Pipeline

### Task 3: Multi-Platform `update.json` Resolution, `update_download` / `update_apply` & Frontend `should_quit` Contract

**Files:**
- Modify: `proto/server.py:2036-2221`, `proto/server.py:2633-2948`
- Modify: `proto/canvas.src.html:25388-25410`
- Rebuild: `proto/canvas.html` (via `SNC_MINIFY=0 node tools/obfuscate.mjs`)
- Test: `tests/test_v319_platform.py`, `tests/test_v318_update.py`, `tests/test_v318_frontend_safety.mjs`

**Interfaces:**
- Consumes: `platform_os.update_asset_key`, `platform_os.platform_id`, `platform_os.linux_install_kind`, `platform_os.open_path` from Task 1.
- Produces:
  - `server._select_update_asset(manifest: dict, asset_key: str | None = None) -> dict` returning `{"url": str, "sha256": str, "size": int, "kind": str}` (resolving `manifest["assets"][asset_key]`, falling back to `linux-x64` for `linux-x64-deb` if absent, and falling back to top-level `url`/`sha256`/`size` when `"assets"` is missing or on `win-x64`).
  - `server._parse_github_release(rel: dict, asset_key: str | None = None) -> dict` returning `latest`, `url`, `sha256`, `size`, `kind`, `notes`, `notesByLocale`, and `assets` map across all recognized release files (`.exe`, `-macos-arm64.dmg`, `-macos-x64.dmg`, `-linux-x86_64.AppImage`, `_amd64.deb`), with legacy `.exe`/`.zip` fallback when a release has no current-platform asset.
  - `server._appimage_update_script(pid: int, staged_path: str, target_appimage: str) -> str` (POSIX `/bin/sh` helper: waits for PID exit, `chmod +x`, atomic `mv -f`, cleans `staged.json` & itself, relaunches `$target_appimage`).
  - `server.update_apply() -> dict` returning `should_quit: True` for Windows `setup`/`zip`, macOS `dmg` (opens DMG via `open`), and writable Linux `appimage`; returning `should_quit: False, manual: True, message: str` for Linux `deb` and read-only Linux `appimage` (opens download folder).

- [ ] **Step 1: Write failing tests for 5-asset selection, legacy fallback, `.dmg`/`.AppImage`/`.deb` staging & apply, and frontend `should_quit` guard**

Add to `tests/test_v319_platform.py`:
- `test_select_update_asset_five_platforms_and_legacy_fallback`: feeds a 5-asset manifest (`win-x64`, `darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-x64-deb`) and asserts each `asset_key` picks its exact URL/SHA/kind; feeds a legacy Windows-only manifest (no `assets` key) with `asset_key="linux-x64"` and asserts top-level `url`/`sha256` fallback succeeds (pins Review Focus #4).
- `test_validate_remote_update_url_accepts_dmg_appimage_deb_and_rejects_html`: asserts `.dmg`, `.AppImage`, `.deb`, `.exe`, `.zip` on allowed GitHub HTTPS hosts pass while `.html` / release tag page / untrusted host fail.
- `test_parse_github_release_matches_each_platform_and_falls_back_to_exe`: tests a multi-asset GitHub Release across all 5 `asset_key` values and verifies a Windows-only release still resolves `.exe` when queried from `linux-x64` (pins Review Focus #4).
- `test_update_download_and_apply_macos_dmg_linux_appimage_and_deb`:
  - Downloads mocked `.dmg`, `.AppImage`, and `.deb` over local `_MockReleaseServer` with valid SHA-256 and verifies `_resolve_staged_update()` validates each kind.
  - Verifies `_appimage_update_script()` waits on `pid`, runs `chmod +x`, moves atomically over target, cleans `staged.json`, and relaunches.
  - Verifies `update_apply()` for staged `deb` opens folder (mocked `platform_os.open_path`), returns `ok=True`, `should_quit=False`, `manual=True`, and `sudo apt install` in `message`.
  - Verifies `update_apply()` for staged `appimage` with read-only `$APPIMAGE` target degrades cleanly to `ok=True`, `should_quit=False`, `manual=True` (pins Review Focus #4).
  - Verifies `update_apply()` for staged `dmg` on mocked `darwin` invokes `open_path(dmg_path)` and returns `ok=True`, `should_quit=True`.

Add to `tests/test_v318_frontend_safety.mjs`:
- Static assertion verifying the `/api/update/apply` handler in `proto/canvas.src.html` checks `should_quit === false` before scheduling `win_quit()` / `window.close()` and displays `a.message`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `python3 -m unittest tests/test_v319_platform.py -v && node tests/test_v318_frontend_safety.mjs`
Expected: FAIL on missing `_select_update_asset`, `_appimage_update_script`, `.dmg`/`.appimage`/`.deb` URL rejection, and frontend `should_quit` check.

- [ ] **Step 3: Implement multi-platform update logic in `proto/server.py`**

Update `proto/server.py`:
- `_validate_remote_update_url()` (`L2036`): expand allowed extensions to `(".exe", ".zip", ".dmg", ".appimage", ".deb")`.
- Add `_select_update_asset(manifest: dict, asset_key: str | None = None) -> dict` and wire it into `update_info()` (`L2139`) for both local and remote manifests (also include `"kind"` and `"assetKey"` in `update_info()` response).
- Update `_parse_github_release()` (`L2058`) to classify every release asset into an `"assets"` map (`win-x64`, `darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-x64-deb`) and select the current `asset_key` first, falling back to legacy `.exe`/`.zip` when no platform match exists.
- Update `_resolve_staged_update()` (`L2633`) and `update_download()` (`L2673`) to support single-file staged artifacts for `kind in ("setup", "dmg", "appimage", "deb")` (validating containment inside `UPDATE_DIR` + SHA-256 + `version > APP_VERSION`), preserving existing `zip` extraction flow untouched.
- Add `_appimage_update_script(pid, staged_path, target_appimage)` and update `update_apply()` (`L2872`):
  - Keep Windows `setup`/`zip` paths unchanged, adding `"should_quit": True` to their return dicts.
  - Handle `darwin` + `dmg`: call `platform_os.open_path(dmg_path)` to mount in Finder, return `{"ok": True, "kind": "dmg", "version": ver, "path": dmg_path, "should_quit": True}`.
  - Handle `linux` + `appimage`: if `os.environ.get("APPIMAGE")` exists and its parent dir + file are writable, write executable `/bin/sh` script (`apply.sh`) inside `UPDATE_DIR`, spawn detached (`start_new_session=True`), return `{"ok": True, "kind": "appimage", "version": ver, "should_quit": True}`; if not writable or `APPIMAGE` unset, open `os.path.dirname(staged_path)` and return `{"ok": True, "kind": "appimage", "version": ver, "should_quit": False, "manual": True, "path": staged_path, "message": ...}`.
  - Handle `linux` + `deb`: open `os.path.dirname(deb_path)` via `platform_os.open_path`, return `{"ok": True, "kind": "deb", "version": ver, "should_quit": False, "manual": True, "path": deb_path, "message": "sudo apt install " + shlex.quote(deb_path)}`.
  - Note: on macOS/Linux, allow `dmg` / `deb` / non-self-replacing manual updates to work cleanly in packaged mode (and reject dev-mode `appimage` self-replace just like Windows dev mode).

- [ ] **Step 4: Update `proto/canvas.src.html` `should_quit` handling & rebuild `proto/canvas.html`**

Update `proto/canvas.src.html` (`L25392-25406`):
- If `a.should_quit === false`: re-enable `upBtn.disabled = false`, render `a.message || T("p4b4.038")` into `v26AboutOut(...)`, and do NOT call `api.win_quit()` or `window.close()`.
- Otherwise preserve existing 600ms quit flow unchanged.
- Rebuild `proto/canvas.html` via `SNC_MINIFY=0 node tools/obfuscate.mjs`.

- [ ] **Step 5: Run all update + frontend + regression tests**

Run:
```bash
python3 -m unittest tests/test_v319_platform.py tests/test_v318_update.py -v
python3 -m unittest discover -s tests -p "test_v318_*.py" -v
node tests/test_v318_frontend_safety.mjs
node tools/i18n-check.mjs --strict
cmp -s proto/canvas.src.html proto/canvas.html && echo "PARITY OK"
```
Expected: ALL PASS and `PARITY OK`.

- [ ] **Step 6: Commit Task 3**

```bash
git add proto/server.py proto/canvas.src.html proto/canvas.html tests/test_v319_platform.py tests/test_v318_frontend_safety.mjs
git commit -m "feat(update): add 5-platform update manifest resolution, DMG/AppImage/deb apply, and should_quit contract"
```

---

## Phase 3: Packaging Tooling, 5-Job CI Matrix & Live Verification

### Task 4: Shared Packaging Manifest, Bundle Verifier & Unified Update Manifest Merger

**Files:**
- Create: `tools/bundle_manifest.py`
- Create: `tools/check_bundle.py`
- Create: `tools/merge_update_manifest.py`
- Modify: `tools/build_nuitka.py:60-155`
- Modify: `tools/check_installer.py:19-66`
- Test: `tests/test_v319_packaging.py`

**Interfaces:**
- Produces (`tools/bundle_manifest.py`):
  - `COMMON_DATA_FILES: tuple[str, ...]` (`canvas.html`, `mark.png`, `LICENSE`, `NOTICE.md`, `PRIVACY.md`, `lab/index.html`, `lab/style.css`, `lab/app.js`, `lab/i18n.js`, `tokens.css`, `audio.js`, `pack-zh-TW.json`, `pack-i18n.json`, `esrgan/models/realesrgan-x4plus.bin`, `esrgan/models/realesrgan-x4plus.param`)
  - `COMMON_DATA_DIRS: tuple[str, ...]` (`art`, `home`)
  - `REQUIRED_BUNDLE_FILES: tuple[str, ...]` (the critical files verified by `check_installer.py` & `check_bundle.py`, including `home/shared/ui/ag-seasons.css`, `home/shared/ui/ag-seasons.js`, `home/index.html`, `update.json`)
  - `FORBIDDEN_BUNDLE_FRAGMENTS: tuple[str, ...]` (`"/home/tiangong/"`, `"tiangong-almanac-data.js"`, `"/three-r170/"`)
  - `UPSTREAM_ARCHIVES: dict[str, dict]` pinning URL + exact SHA-256 for `esrgan-macos`, `esrgan-linux`, and `appimagetool-x86_64`
  - `sync_root_docs(root: Path, proto: Path) -> None`
  - `sync_home_tree(proto: Path, dest_root: Path) -> tuple[int, int]`
  - `download_verified(url: str, sha256_hex: str, dest: Path) -> Path`
  - `read_app_version(root: Path) -> str`
- Produces (`tools/check_bundle.py`):
  - `verify_bundle_dir(bundle_root: Path, root: Path, platform_name: str, require_esrgan: bool = True) -> dict` (validates `REQUIRED_BUNDLE_FILES`, `FORBIDDEN_BUNDLE_FRAGMENTS`, unminified `applyPackLang` in `canvas.html`, `MITNC-1.0` + `Anthropic` in `LICENSE`, `update.json` version == `APP_VERSION`, and platform-appropriate `esrgan` executable + models)
  - CLI: `python3 tools/check_bundle.py --dir <path> --platform <win|darwin|linux> [--no-esrgan]`
- Produces (`tools/merge_update_manifest.py`):
  - `merge_manifests(version: str, base_manifest_path: Path, asset_files: dict[str, Path], out_manifest: Path, repo: str = "1490459250li-hub/infinite-canvas", normalize_win_dir: Path | None = None) -> dict`
  - CLI: `python3 tools/merge_update_manifest.py --version <ver> --base proto/update.json --win <exe> --darwin-arm64 <dmg> --darwin-x64 <dmg> --linux-appimage <AppImage> --linux-deb <deb> --out <update.json> [--release-dir <dir>]`

- [ ] **Step 1: Write failing tests for `bundle_manifest`, `check_bundle`, and `merge_update_manifest`**

Create `tests/test_v319_packaging.py` with tests:
- `test_bundle_manifest_has_required_assets_and_pinned_hashes`: asserts `ag-seasons.css`, `ag-seasons.js`, `canvas.html`, `esrgan/models/realesrgan-x4plus.bin` are listed; all 3 `UPSTREAM_ARCHIVES` entries have valid 64-hex SHA-256 values matching the spec.
- `test_check_bundle_passes_valid_tree_and_catches_drift`: builds a minimal valid temp bundle directory and asserts `verify_bundle_dir` passes; then tests failure on (a) missing `home/shared/ui/ag-seasons.js`, (b) presence of forbidden `home/tiangong/x.js`, (c) minified `canvas.html` missing `applyPackLang`, and (d) `LICENSE` missing `MITNC-1.0` — pins Review Focus #5.
- `test_merge_update_manifest_builds_5_assets_and_normalizes_win_exe`: creates 5 dummy installer files (including Chinese-named `无限画布-Setup-3.19.0.exe`), runs `merge_manifests`, asserts output JSON contains all 5 `assets` keys (`win-x64`, `darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-x64-deb`) with exact SHA-256 & byte sizes, top-level `url`/`sha256`/`size` matching `win-x64`, preserved 8-locale `notesByLocale`, and normalized `Infinite-Canvas-Setup-3.19.0.exe` in `release_dir`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `python3 -m unittest tests/test_v319_packaging.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'bundle_manifest'`

- [ ] **Step 3: Implement `tools/bundle_manifest.py`, `tools/check_bundle.py`, and `tools/merge_update_manifest.py`**

Implement all functions and CLIs defined in the Interfaces block.

- [ ] **Step 4: Refactor `tools/build_nuitka.py` and `tools/check_installer.py` to use `tools/bundle_manifest.py`**

- `tools/build_nuitka.py`: generate common `--include-data-files` / `--include-data-dir` flags from `bundle_manifest.COMMON_DATA_FILES` / `COMMON_DATA_DIRS`, add `--include-module=platform_os`, call `bundle_manifest.sync_root_docs` and `bundle_manifest.sync_home_tree`, keeping all Windows-only flags (`app.ico`, `splash.dat`, `esrgan/*.exe`, `vcomp140.dll`, `pythonnet`, `clr_loader`, `clr`) unchanged.
- `tools/check_installer.py`: import `REQUIRED_BUNDLE_FILES` and `FORBIDDEN_BUNDLE_FRAGMENTS` from `bundle_manifest` (preserving exact existing checks and CLI output).

- [ ] **Step 5: Run packaging tests and `py_compile`**

Run:
```bash
python3 -m py_compile tools/bundle_manifest.py tools/check_bundle.py tools/merge_update_manifest.py tools/build_nuitka.py tools/check_installer.py
python3 -m unittest tests/test_v319_packaging.py tests/test_v318_update.py -v
```
Expected: ALL PASS.

- [ ] **Step 6: Commit Task 4**

```bash
git add tools/bundle_manifest.py tools/check_bundle.py tools/merge_update_manifest.py tools/build_nuitka.py tools/check_installer.py tests/test_v319_packaging.py
git commit -m "build(packaging): add shared bundle_manifest, check_bundle, and 5-asset merge_update_manifest"
```

---

### Task 5: macOS (`.app`/`.dmg`) & Linux (`.AppImage`/`.deb`) Build Scripts

**Files:**
- Create: `tools/build_macos.py`
- Create: `tools/build_linux.py`
- Test: `tests/test_v319_packaging.py`

**Interfaces:**
- Consumes: `bundle_manifest.*`, `check_bundle.verify_bundle_dir` from Task 4.
- Produces (`tools/build_macos.py`):
  - `build_info_plist_updates(version: str) -> dict` (`CFBundleIdentifier="com.infinitecanvas.app"`, `CFBundleDisplayName="无限画布"`, `CFBundleShortVersionString=version`, `NSHighResolutionCapable=True`, `NSMicrophoneUsageDescription`, `LSMinimumSystemVersion="12.0"`)
  - `gatekeeper_readme_text(version: str) -> str` (concise bilingual CN+EN guide for right-click Open / `xattr -cr /Applications/无限画布.app`)
  - `nuitka_macos_cmd(py: str, version: str, arch: str) -> list[str]` (includes `--standalone --macos-create-app-bundle --enable-plugin=pywebview --include-module=storage --include-module=platform_os --include-package=vtracer --include-package-data=webview --include-package=objc --include-package=Cocoa --include-package=Foundation --include-package=AppKit --include-package=WebKit --include-package=PyObjCTools`)
  - CLI: `python3 tools/build_macos.py [--arch arm64|x64] [--skip-nuitka]` → outputs `proto/dist/macos/Infinite-Canvas-<ver>-macos-<arch>.dmg` + `.sha256` JSON, runs `lipo -thin`, ad-hoc `codesign --force --deep --sign -` (or Developer ID + optional `notarytool` when `APPLE_SIGN_IDENTITY` is set), and runs `check_bundle.verify_bundle_dir`.
- Produces (`tools/build_linux.py`):
  - `parse_max_glibc_version(readelf_output: str) -> tuple[int, int]` & `assert_glibc_floor(elf_path: Path, max_allowed: tuple[int, int] = (2, 35)) -> tuple[int, int]`
  - `nuitka_linux_cmd(py: str) -> list[str]` (includes `--standalone --assume-yes-for-downloads --include-module=storage --include-module=platform_os --include-package=vtracer`, excludes `webview`)
  - `stage_appdir(dist_dir: Path, appdir: Path, icon_src: Path, version: str) -> Path` (writes executable `AppRun`, `infinite-canvas.desktop`, icon, and payload under `usr/bin/infinite-canvas/`)
  - `build_deb_package(dist_dir: Path, out_deb: Path, icon_src: Path, version: str) -> Path` (stages `/opt/infinite-canvas/` + `.deb-install` marker, `/usr/bin/infinite-canvas` symlink, `.desktop`, icon, `DEBIAN/control` with `Recommends: chromium | google-chrome-stable | chromium-browser, zenity | kdialog, libvulkan1`, and runs `dpkg-deb --build`)
  - CLI: `python3 tools/build_linux.py [--skip-nuitka] [--skip-appimage]` → outputs `proto/dist/linux/Infinite-Canvas-<ver>-linux-x86_64.AppImage`, `infinite-canvas_<ver>_amd64.deb`, and metadata `.sha256` JSONs.

- [ ] **Step 1: Write failing tests for macOS/Linux build helpers, glibc `<= 2.35` gate, AppDir staging, and real `dpkg-deb` build**

Add to `tests/test_v319_packaging.py`:
- `test_build_macos_helpers_plist_readme_and_nuitka_flags`: asserts `build_info_plist_updates("3.19.0")` sets exact `CFBundleIdentifier`, `CFBundleDisplayName`, `NSMicrophoneUsageDescription`, `LSMinimumSystemVersion="12.0"`; `gatekeeper_readme_text` mentions `xattr -cr /Applications/无限画布.app`; `nuitka_macos_cmd` includes `--macos-create-app-bundle`, `--include-module=platform_os`, `--include-package=vtracer`, `--include-package-data=webview`, and `--include-package=WebKit`.
- `test_build_linux_glibc_parser_and_floor_gate`: feeds mocked `readelf -V` output containing `GLIBC_2.35` (passes) and `GLIBC_2.39` (raises `RuntimeError`), plus checks `nuitka_linux_cmd` includes `--include-module=platform_os` & `--include-package=vtracer` and does NOT include `--include-package-data=webview` — pins Review Focus #5.
- `test_build_linux_stage_appdir_and_real_dpkg_deb`: creates a minimal valid dist tree, runs `stage_appdir` (verifies `AppRun` is executable `0o755` and `.desktop` is valid) and runs `build_deb_package` using real `dpkg-deb` on this Ubuntu VM, then inspects the resulting `.deb` via `dpkg-deb -c` & `dpkg-deb -I` to confirm `/opt/infinite-canvas/.deb-install`, `/usr/bin/infinite-canvas`, `.desktop`, icon, and gentle `Recommends:` (no `python3-gi` / `gir1.2-webkit2`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `python3 -m unittest tests/test_v319_packaging.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'build_macos'` / `'build_linux'`.

- [ ] **Step 3: Implement `tools/build_macos.py` and `tools/build_linux.py`**

Implement both scripts cleanly with every helper and CLI option from the Interfaces block:
- `tools/build_macos.py`: ensure `update.json` is copied into `.app/Contents/MacOS/update.json`, download & verify `esrgan-macos` zip, extract `realesrgan-ncnn-vulkan`, run `lipo -thin <arm64|x86_64>`, set `0o755`, patch `Info.plist` via stdlib `plistlib`, sign ad-hoc (`codesign --force --deep --sign -`) or Developer ID when `APPLE_SIGN_IDENTITY` is set, verify with `codesign --verify --deep --strict`, stage `.dmg` with `/Applications` symlink + `首次打开说明-ReadMe.txt`, create compressed UDZO `.dmg` via `hdiutil create`.
- `tools/build_linux.py`: copy `update.json` into dist, download & verify `esrgan-linux` zip, extract `realesrgan-ncnn-vulkan`, set `0o755`, compile with Nuitka (`--output-filename=infinite-canvas`), run `assert_glibc_floor` (scanning `infinite-canvas` ELF via `readelf -V`), run `check_bundle.verify_bundle_dir`, stage `AppDir` + download verified `appimagetool-x86_64.AppImage` (`v1.9.1`) and build `.AppImage` with `ARCH=x86_64 <tool> --appimage-extract-and-run`, and build `.deb` via `dpkg-deb --build --root-owner-group`.

- [ ] **Step 4: Run packaging tests and syntax verification**

Run:
```bash
python3 -m py_compile tools/build_macos.py tools/build_linux.py
python3 -m unittest tests/test_v319_packaging.py -v
```
Expected: ALL PASS (including real `dpkg-deb` package build & inspection on Ubuntu 24.04!).

- [ ] **Step 5: Commit Task 5**

```bash
git add tools/build_macos.py tools/build_linux.py tests/test_v319_packaging.py
git commit -m "build(macos,linux): add macOS .dmg and Linux .AppImage/.deb build scripts"
```

---

### Task 6: 5-Job GitHub Actions CI Matrix, Cross-Platform Docs & Live Ubuntu E2E Verification

**Files:**
- Modify: `.github/workflows/main.yml`
- Modify: `README.md`
- Test: `tests/test_v319_packaging.py` (workflow YAML structure & permissions assertion)

**Interfaces:**
- Consumes: `tools/build_nuitka.py`, `installer/make_setup.py`, `tools/check_installer.py`, `tools/build_macos.py`, `tools/build_linux.py`, `tools/check_bundle.py`, `tools/merge_update_manifest.py` from Tasks 1–5.
- Produces: 5-job `.github/workflows/main.yml`:
  1. `fast-checks` (`windows-latest` + `ubuntu-24.04`)
  2. `build-windows-setup` (`windows-latest`, unchanged build + artifact upload)
  3. `build-macos-dmg` (`macos-15` [arm64] + `macos-15-intel` [x64], runs `build_macos.py` + `codesign --verify` + headless `--window browser --no-open` `/api/health` smoke test)
  4. `build-linux-packages` (`ubuntu-24.04` invoking `docker run --rm -v "$PWD:/work" -w /work ubuntu:22.04` with `python3.12 python3.12-dev python3.12-venv gcc g++ patchelf binutils dpkg-dev file curl` via `deadsnakes` PPA; runs `build_linux.py`, `check_bundle.py`, glibc `<= 2.35` gate, and headless `--window browser --no-open` `/api/health` smoke test)
  5. `assemble-release` (`ubuntu-24.04`, `needs: [build-windows-setup, build-macos-dmg, build-linux-packages]`, job-scoped `permissions: contents: write`): downloads all 4 build artifacts, runs `tools/merge_update_manifest.py` producing unified `update.json` + normalized `Infinite-Canvas-Setup-<ver>.exe`, uploads `infinite-canvas-release-bundle` artifact on every run, and on `startsWith(github.ref, 'refs/tags/v')` creates/updates a **Draft GitHub Release** via `gh release` attaching all 5 installers + unified `update.json`.

- [ ] **Step 1: Write failing workflow structure test in `tests/test_v319_packaging.py`**

Add `test_ci_workflow_has_five_jobs_active_runners_and_scoped_write_permission`: parses `.github/workflows/main.yml` and asserts:
- Top-level `permissions` is `contents: read` (never top-level write).
- Exactly 5 jobs exist: `fast-checks`, `build-windows-setup`, `build-macos-dmg`, `build-linux-packages`, `assemble-release`.
- No retired runner labels (`macos-13`, `macos-14`, `ubuntu-22.04` as `runs-on`).
- `build-macos-dmg` matrix uses `macos-15` and `macos-15-intel`.
- `build-linux-packages` runs on `ubuntu-24.04` using an `ubuntu:22.04` Docker container.
- `assemble-release` depends on all 3 build jobs, declares job-level `contents: write`, invokes `tools/merge_update_manifest.py`, and guards `gh release` on `refs/tags/v` with `--draft`.

- [ ] **Step 2: Run test to verify it fails**

Run: `python3 -m unittest tests/test_v319_packaging.py::TestPackaging::test_ci_workflow_has_five_jobs_active_runners_and_scoped_write_permission -v`
Expected: FAIL against current 2-job `.github/workflows/main.yml`.

- [ ] **Step 3: Update `.github/workflows/main.yml` and `README.md`**

- Update `.github/workflows/main.yml` with the 5-job workflow:
  - Keep `fast-checks` running i18n strict, `test_pack_i18n`, `test_v318_frontend_safety`, `canvas.html` parity, `py_compile` (including all new files), and `test_v318_*.py` + `test_v319_*.py` across both `windows-latest` and `ubuntu-24.04`.
  - Keep `build-windows-setup` identical to current working Windows build.
  - Add `build-macos-dmg` (`macos-15` arm64 + `macos-15-intel` x64) with `Nuitka==4.4.1`, `pywebview==6.2.1`, `pyobjc-core`, `pyobjc-framework-Cocoa`, `pyobjc-framework-WebKit`, `requests==2.34.2`, `vtracer==1.0.0`, running `node tools/obfuscate.mjs`, `python tools/build_macos.py`, and headless `/api/health` smoke test on the built `.app` binary.
  - Add `build-linux-packages` (`runs-on: ubuntu-24.04`): runs `node tools/obfuscate.mjs` on host, then invokes `docker run --rm -v "$PWD:/work" -w /work ubuntu:22.04 bash -euo pipefail -c ...` (installing `software-properties-common`, `ppa:deadsnakes/ppa`, `python3.12 python3.12-dev python3.12-venv gcc g++ patchelf binutils dpkg-dev file curl`, installing pip + `Nuitka==4.4.1 requests==2.34.2 vtracer==1.0.0`, and running `python3.12 tools/build_linux.py`), followed by headless `/api/health` smoke test on the built binary on host `ubuntu-24.04`.
  - Add `assemble-release` fan-in job with job-scoped `permissions: contents: write`, `tools/merge_update_manifest.py`, artifact upload, and `if: startsWith(github.ref, 'refs/tags/v')` Draft GitHub Release publishing via `gh release`.
- Update `README.md` with clear **macOS (Apple Silicon / Intel + Gatekeeper 首次打开指引)** and **Linux (`.AppImage` / `.deb` 安装与依赖说明)** sections matching the repo's bilingual style, without falsely bumping `v3.18.1` links yet.

- [ ] **Step 4: Run full automated suite + real Ubuntu 24.04 end-to-end live verification**

Run all static & unit checks:
```bash
node tools/i18n-check.mjs --strict
node tools/test_pack_i18n.mjs
node tests/test_v318_frontend_safety.mjs
cmp -s proto/canvas.src.html proto/canvas.html && echo "PARITY OK"
python3 -m py_compile proto/platform_os.py proto/server.py proto/storage.py tools/bundle_manifest.py tools/check_bundle.py tools/merge_update_manifest.py tools/build_nuitka.py tools/build_macos.py tools/build_linux.py tools/check_installer.py installer/make_setup.py installer/setup_stub.py
python3 -m unittest discover -s tests -p "test_v318_*.py" -v
python3 -m unittest discover -s tests -p "test_v319_*.py" -v
```

Run live Linux E2E smoke test against an isolated `XDG_DATA_HOME` temp directory:
- Start `python3 proto/server.py --port 18765 --window browser --no-open` with `XDG_DATA_HOME=<tmp>`.
- Assert `GET /api/health` returns `200 OK`, `platform == "linux"`, `version == APP_VERSION`, `ok == True`.
- Assert `<tmp>/InfiniteCanvas` mode is `0o700` and `<tmp>/InfiniteCanvas/storage/canvas.db` is created.
- Save a test API key via `POST /api/config`, verify `<tmp>/InfiniteCanvas/.env` & `.master.key` have `0o600` mode, `.env` stores `oskey:v1:` ciphertext (no plaintext leak), and reload returns masked key cleanly.
- Open `http://127.0.0.1:18765/canvas.html` in headless Chrome CDP (if available) and verify `0` console/runtime exceptions and `document.documentElement.classList.contains('snc-shell') === false` (no Windows double titlebar!).

- [ ] **Step 5: Commit Task 6**

```bash
git add .github/workflows/main.yml README.md tests/test_v319_packaging.py
git commit -m "ci(release): add 5-job cross-platform CI matrix with ubuntu:22.04 container and Draft Release fan-in"
```
