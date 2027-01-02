# 无限画布 · Infinite Canvas

> **100% 本地优先的跨平台 AI 图像与视频创作无限画布桌面应用（Windows / macOS / Linux）**（多模型聚合 · AI 视频生成 · 自定义多协议 · 离线超分与分层矢量 · 实验区节点工作流 · 星穹昼宵 3D 首页）  
> **A 100% local-first cross-platform infinite-canvas desktop app for AI image & video creation (Windows / macOS / Linux)** (7 official providers + custom protocols · AI video generation · Offline Real-ESRGAN & layered SVG editor · 38-node Lab workflow · Astral 3D Home)

[![Latest Release](https://img.shields.io/github/v/release/1490459250li-hub/infinite-canvas?label=Download&color=1f6feb)](https://github.com/1490459250li-hub/infinite-canvas/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-0078d4)](https://github.com/1490459250li-hub/infinite-canvas/releases/latest)
[![License](https://img.shields.io/badge/License-MITNC--1.0-0e8a16)](LICENSE)

---

### 界面预览 · Interface Previews

| 星穹昼宵 3D 旗舰首页 · Astral 3D Home | 无限画布主工作区 · Infinite Canvas Workspace |
| :---: | :---: |
| ![星穹昼宵 3D 首页](docs/screenshots/astral-home-day.jpg) | ![无限画布主工作区](docs/screenshots/canvas-workspace.jpg) |
| **实验区 · 节点工作流（38 项专业节点）· Node Workflow Lab** | **塔罗大殿与 156 张古版典籍原画志 · Tarot Hall & Archive** |
| ![实验区节点工作流](docs/screenshots/lab-workspace.jpg) | ![塔罗大殿与古版典籍原画志](docs/screenshots/tarot-hall-ritual.jpg) |
| **设置中心 · 外观与视效 · Theme & Liquid Glass** | **设置中心 · 模型与密钥（7 家官方 + 自定义多协议）· Providers & Keys** |
| ![设置中心外观主题](docs/screenshots/settings-theme.jpg) | ![设置中心模型与密钥](docs/screenshots/settings-models-keys.jpg) |

---

## 中文说明

### 简介

**无限画布（Infinite Canvas）** 是一款支持 **Windows / macOS / Linux** 的 100% 本地优先 AI 图像与视频创作桌面应用：左侧管理多张工程画布，中央自由排布图像与衍生节点并自动以曲线追踪母图派生关系，右侧**对话式 AI 创作助手**支持点图引用、规划确认、局部涂抹重绘、图生视频与 **22 项快捷功能工坊**；另内置独立**节点工作流实验区**与 **Real-ESRGAN / VTracer 纯离线本地图像处理引擎**。

软件**不设账号、不设云端同步、零埋点遥测**——所有画布、生成结果与技能均仅保存在本机，API 密钥经本机硬件/系统用户级加密后存于本地 `.env`，绝不上传至软件作者或无关服务器。

### 下载与系统要求

- **Windows 10 / 11（64 位）**：
  - 前往 [**GitHub Releases 下载页**](https://github.com/1490459250li-hub/infinite-canvas/releases/latest) 下载 `Infinite-Canvas-Setup-3.19.0.exe`（显示名：`无限画布-Setup-3.19.0.exe`，支持程序内「检查更新」SHA-256 校验一键升级）。
  - 开箱即用，**无需预先安装 Python 或 Node.js**（依赖系统自带 Edge WebView2 运行时）；支持直接覆盖升级与 `/S` 静默安装，原有画布存档、技能与加密密钥**全部保留不丢失**。
- **macOS 12+（Apple Silicon `arm64` / Intel `x64`）**：
  - 发布版提供 `Infinite-Canvas-3.19.0-macos-arm64.dmg`（M1/M2/M3/M4）与 `Infinite-Canvas-3.19.0-macos-x64.dmg`（Intel），内置原生 Cocoa + WKWebView 桌面窗体、标准 `Cmd+C/V/X/A/Z` 编辑菜单与离线 Real-ESRGAN（Vulkan/MoltenVK）。
  - **首次打开说明（无 Apple 开发者账号 Ad-hoc 签名）**：将「无限画布.app」拖入「应用程序（Applications）」后，如系统提示「无法验证开发者」或「已损坏，无法打开」，在「终端 (Terminal)」执行一次放行命令即可正常双击启动：
    ```bash
    xattr -cr /Applications/无限画布.app
    ```
    或在「应用程序」中按住 `Control` 键点击应用 →「打开」→「系统设置 → 隐私与安全性 → 仍要打开」。
- **Linux（x86_64，glibc ≥ 2.35，支持 Ubuntu 22.04+ / Debian 12+ / Fedora 36+ 等主流发行版）**：
  - **便携版 `.AppImage`**（`Infinite-Canvas-3.19.0-linux-x86_64.AppImage`）：无需安装，赋予执行权限（`chmod +x`）即可运行，支持程序内 SHA-256 校验并原子覆盖升级。
  - **Debian / Ubuntu `.deb`**（`infinite-canvas_3.19.0_amd64.deb`）：执行 `sudo apt install ./infinite-canvas_3.19.0_amd64.deb` 安装到 `/opt/infinite-canvas` 并自动注册桌面图标。
  - **桌面窗口依赖说明**：发行版优先调用本机已安装的 Chromium / Chrome / Edge / Brave 以无地址栏独立应用窗口（`--app=`）运行；若未检测到 Chromium 系浏览器，则自动回退到系统默认浏览器打开。源码运行时亦可通过 `SNC_LINUX_BACKEND=webkit` 启用 WebKitGTK 窗口。

### 核心功能一览

- **无限画布与对话式 AI 创作助手**
  - 多画布工程管理、自动母图派生连线、小地图快速定位、一键整理画布与整板 4K / 批量 ZIP 导出；
  - 侧边**对话式 AI 助手**支持点图即引用、任务规划确认卡、多轮修图与历史记录追踪；
  - 内置 **22 项全栈快捷功能工坊**、**21 项创作技能（Skills）** 与 MCP 外部链接管理。
- **AI 视频生成与影视级运镜控制**
  - 主画布选中图像即可一键发起 **图生视频**，实验区提供独立的 **视频生成** 与 **视频高清放大** 节点；
  - 完整接入 **5 大视频引擎**：**Google Gemini Omni 1.1 / 1.2**、**火山方舟 Seedance 2.0 / 2.5**、**快手可灵 Kling 4.0（支持 720P / 1080P / 4K、21:9、最长 30 秒）**、**阿里 HappyWan** 与 **MiniMax H3**；
  - 支持自定义时长、分辨率、画幅比例、同步声音开关，实验区内置 **8 大影视场景 × 机位镜头套装 × 6 类运镜控制**（推拉 / 摇移 / 环绕 / 跟随 / 航拍 / 固定）。
- **图像深度编辑工具链**
  - 支持框选重绘（`<bbox>`）与**物体画笔涂抹局部重绘 / 移除物件**；
  - 支持在图上打**静态金框标记**（指代精准修改区域）、自由裁剪 & 宫格切图、多版本历史条与**双图滑杆对比**、图生提示词反推与大模型提示词润色、画质增强与一键再生成。
- **实验区 · 节点工作流（38 项专业节点工具）**
  - 独立多项目可视化节点连线画布，覆盖图像生成、**拆图层**、**分层 SVG（可编辑活字图层）**、室外建筑/景观/城市渲染（10 项）、室内设计（5 项）、时尚穿搭、产品摄影、图像编辑（19 项：分镜生成、太阳方位控制、抠图透明底、精确改色、文字翻译、材质/物体替换与提取等）、视频节点（2 项）及基础对比/切割节点，支持节点分组与撤销/重做。
- **纯离线本地图像处理引擎（零联网、零额度消耗）**
  - **本地无损超分**：内置 **Real-ESRGAN**（`realesrgan-ncnn-vulkan`），图片不出本机离线放大；
  - **离线位图转矢量 & 分层 SVG 编辑器**：内置 **VTracer**（保留透明底、原版精细 / 精细 / 均衡 / 轻量 4 档精度自选），配套分层拖拽、改字、图层显隐与 40 步撤销/重做。
- **7 大官方厂商 + 自定义多协议供应商 & 智能分流**
  - 原生内置 **7 家官方直连**：商汤 SenseNova、OpenAI、Google Gemini、火山方舟（Seedream / Seedance）、阿里云百炼（Qwen-Image / HappyWan）、MiniMax（H3）、快手可灵（Kling 4.0）；
  - 支持多 Key 槽位、一键测活、「Key 贴错家」智能识别、按任务类型（文生图 / 改图 / 润色 / 规划 / 视频）独立**任务分流**、动态模型发现与直连优先/系统代理自动兜底；
  - 支持自定义第三方供应商 / 中转套餐，完整覆盖 `openai_compat`（`/images/generations` 与对话流 `chat_image` 双模式）、`openai_responses`、`gemini_native`、`messages_v1` 4 种协议、Base URL 末尾 `#` 原样直发，以及 **粘贴 `opencode.json` 一键导入**。
- **三轴视觉主题与 Apple Liquid Glass**
  - 7 套工作区皮肤 × 11 套昼宵双仪色盘 × 玻璃通透度精细滑杆（清透 / 平衡 / 凝实），昼/宵一键联动切换。
- **星穹昼宵 3D 旗舰首页**
  - Three.js 实时星穹双仪星图与纯离线真实天文月相 / 极简星盘；
  - 内置塔罗 78/22 牌阵与 **156 张古版典籍原画志**（1701 诺布莱马赛 78 张 + 1909 莱德-韦特 78 张，支持牌内即时考据与全套档案室）、易经 64 卦、御神签与四柱万世历，配套 380×610 典籍双页对开 AI 解签与 1080×1520 离线 PNG 签卡导出。
- **隐私优先语音、8 语界面与整库备份**
  - 语音输入默认关闭（需在「设置 → 语音与音效」手动开启）；全站支持 **8 种界面语言**（简体中文 / 繁體中文 / English / 日本語 / 한국어 / Français / Deutsch / Español）与 `.sncbak` 整库存档导出/导入。

### 源码运行与本地构建

```bash
# 1. 源码直接运行（Windows / macOS / Linux，需 Python 3.12 + Node.js 20）
node tools/obfuscate.mjs                           # 由 canvas.src.html 同步生成未混淆 canvas.html
python3 proto/server.py                            # 启动桌面应用（Win/macOS 原生窗体；Linux 自动用 Chromium --app）
python3 proto/server.py --window browser --no-open # 仅启动本地 HTTP 服务（浏览器打开）

# 2. Windows 打包（Nuitka 主程序 + 自解压安装器）
pip install "Nuitka==4.4.1" "pywebview==6.2.1" "pythonnet==3.2.1" "clr_loader==0.3.1" "requests==2.34.2" "vtracer==1.0.0" pyinstaller
node tools/obfuscate.mjs && python tools/build_nuitka.py && python installer/make_setup.py && python tools/check_installer.py

# 3. macOS 打包（.app + Ad-hoc/Developer ID 签名 + .dmg）
pip install "Nuitka==4.4.1" "pywebview==6.2.1" "pyobjc-core" "pyobjc-framework-Cocoa" "pyobjc-framework-WebKit" "requests==2.34.2" "vtracer==1.0.0"
node tools/obfuscate.mjs && python3 tools/build_macos.py --arch arm64   # Intel 机型改为 --arch x64

# 4. Linux 打包（推荐在 ubuntu:22.04 容器中构建以兼容 glibc >= 2.35，产出 .AppImage 与 .deb）
pip install "Nuitka==4.4.1" "requests==2.34.2" "vtracer==1.0.0"
node tools/obfuscate.mjs && python3 tools/build_linux.py
```

### 本地数据与安全说明

- **本地数据目录与加密方式**：
  - **Windows**：`%LOCALAPPDATA%\InfiniteCanvas` — API 密钥采用 Windows 原生 **DPAPI**（`CryptProtectData`）用户级加密；
  - **macOS**：`~/Library/Application Support/InfiniteCanvas` — 目录权限 `0700`，密钥以 `0600` 本地 `.master.key` 绑定本机 `IOPlatformUUID` 加密（`oskey:v1:`），避免未公证开源版反复触发 Keychain 弹窗；
  - **Linux**：`${XDG_DATA_HOME:-~/.local/share}/InfiniteCanvas` — 目录权限 `0700`，密钥以 `0600` 本地 `.master.key` 绑定本机 `/etc/machine-id` 加密（`oskey:v1:`）。
- **画布、图片与技能数据**：全部保存在对应数据目录的 SQLite WAL 数据库（`storage/canvas.db`），脱离端口绑定、免疫端口漂移与浏览器缓存清理，覆盖升级自动静默迁入旧存档；亦可随时流式导出与原子导入 `.sncbak` 整库备份。

### 许可证与合规声明

本软件以 **MIT + NO CLAUDE License（MITNC-1.0）**（`LicenseRef-MITNC-1.0`）源码公开许可发布：代码完全公开、不混淆、不加密；除 `LICENSE` 第 2 条列明的排除方外，可自由使用、修改与商用。详见 [LICENSE](LICENSE)、[EULA.md](EULA.md)、[NOTICE.md](NOTICE.md)、[PRIVACY.md](PRIVACY.md) 与 [DESIGN.md](DESIGN.md)。

---

## English

### Overview

**Infinite Canvas** (`无限画布`) is a 100% local-first cross-platform desktop application (**Windows / macOS / Linux**) for AI image & video creation: manage multiple projects on the left, organize visual nodes with automatic mother-child lineage curves in the center, and collaborate with a **conversational AI assistant** featuring click-to-reference images, planning cards, brush-mask inpainting, image-to-video generation, and a **22-tool Quick Workflow Hub** — complemented by a standalone **38-node Lab workflow** and **offline Real-ESRGAN / VTracer engines**.

There are **no user accounts, no cloud sync servers, and zero telemetry**. All canvases, images, and skills stay exclusively on your machine, and API keys are encrypted locally via OS-native user-scoped protection.

### Download & Requirements

- **Windows 10 / 11 (x64)**:
  - Download `Infinite-Canvas-Setup-3.19.0.exe` (labeled `无限画布-Setup-3.19.0.exe`) from [**GitHub Releases**](https://github.com/1490459250li-hub/infinite-canvas/releases/latest), or use built-in SHA-256 verified in-app updates.
  - Standalone — **no Python or Node.js installation required** (uses the built-in Edge WebView2 runtime). Run the new installer directly (or silently with `/S`); existing canvases, skills, and encrypted API keys are preserved automatically.
- **macOS 12+ (Apple Silicon `arm64` / Intel `x64`)**:
  - Release packages provide `Infinite-Canvas-3.19.0-macos-arm64.dmg` (Apple Silicon) and `Infinite-Canvas-3.19.0-macos-x64.dmg` (Intel), featuring a native Cocoa + WKWebView window, standard `Cmd+C/V/X/A/Z` Edit menu, and bundled offline Real-ESRGAN (Vulkan/MoltenVK).
  - **First-Launch Guide (Ad-Hoc Signed Open-Source Build)**: After dragging `无限画布.app` into `Applications`, if macOS Gatekeeper warns that the developer cannot be verified, clear the quarantine attribute once in Terminal:
    ```bash
    xattr -cr /Applications/无限画布.app
    ```
    Alternatively, Control-click the app in Applications → **Open** → **System Settings → Privacy & Security → Open Anyway**.
- **Linux (x86_64, glibc ≥ 2.35 — Ubuntu 22.04+, Debian 12+, Fedora 36+)**:
  - **Portable `.AppImage`** (`Infinite-Canvas-3.19.0-linux-x86_64.AppImage`): Mark executable (`chmod +x`) and launch directly; supports SHA-256 verified in-app atomic self-updates.
  - **Debian / Ubuntu `.deb`** (`infinite-canvas_3.19.0_amd64.deb`): Install with `sudo apt install ./infinite-canvas_3.19.0_amd64.deb` (installs under `/opt/infinite-canvas` with desktop menu integration).
  - **Desktop Window Runtime**: Packaged Linux builds automatically open an app-mode window (`--app=`) using installed Chromium / Google Chrome / Microsoft Edge / Brave, falling back cleanly to the system default browser if none is installed. Running from source also supports `SNC_LINUX_BACKEND=webkit` (WebKitGTK).

### Key Features

- **Infinite Canvas & Conversational AI Assistant** — Multi-canvas workspace, derived-image lineage links, minimap, auto-arrange, 4K board & batch ZIP export, click-to-reference AI chat planning, **22 Quick Workflows**, **21 built-in Skills**, and MCP links.
- **AI Video Generation & Cinematic Camera Controls** — One-click Image-to-Video from any canvas card plus dedicated Video Generation & Video Upscale nodes in Lab, powered by **5 video engines**: **Google Gemini Omni 1.1 / 1.2**, **Volcengine Seedance 2.0 / 2.5**, **Kling 4.0 (720P / 1080P / 4K, 21:9, up to 30s)**, **Alibaba HappyWan**, and **MiniMax H3**, with duration/resolution/aspect/audio controls and 8 film scene camera-lens & motion presets.
- **Deep Image Editing Toolkit** — Bounding-box & brush-mask inpainting / object removal, precision golden region markers, crop & grid split, multi-version slider comparison, image-to-prompt reverse engineering, prompt polishing, and one-click regeneration.
- **Node Workflow Lab (38 Specialized Tools)** — Multi-project visual node graph covering Image Gen, Layer Split, editable Layered SVG, 10 Architecture/Landscape/Urban renders, 5 Interior Design nodes, Fashion, Product Photography, 19 Image Editing nodes (storyboard, sun direction, transparent cutout, recolor, text translation, material/object swap), Video nodes, and Comparison/Slicing tools.
- **100% Offline Local Engines** — Built-in **Real-ESRGAN** (`realesrgan-ncnn-vulkan`) lossless upscaling + **VTracer** transparent bitmap-to-SVG conversion (4 quality tiers) paired with an interactive layered SVG editor (drag, live text edit, toggle layers, 40-step undo/redo).
- **7 Built-In Providers + Custom Multi-Protocol APIs** — Direct integration for SenseNova, OpenAI, Google Gemini, Volcengine Ark (Seedream / Seedance), Alibaba DashScope (Qwen-Image / HappyWan), MiniMax (H3), and Kling 4.0, with multi-key slots, per-task routing, model discovery, plus custom providers (`openai_compat` standard & chat-image, `openai_responses`, `gemini_native`, `messages_v1`, `#` verbatim Base URLs, and **one-click `opencode.json` import**).
- **3-Axis Theming & Apple Liquid Glass** — 7 workspace skins × 11 Day/Night palettes × adjustable Liquid Glass opacity presets synced across the app.
- **Flagship Astral Dual-Realm 3D Home** — Real-time Three.js Day/Night astrolabe with offline Moon Phase & Sky-Wheel ephemeris, unified 78/22-card Tarot spreads, a **156-plate Historic Tarot Archival Gallery** (78 × 1701 Noblet Marseille + 78 × 1909 Rider-Waite-Smith), 64-hexagram I-Ching, Omikuji, Saju almanac, AI Folio reading, and 1080×1520 offline PNG card export.
- **Privacy-First Voice & 8 UI Languages** — Voice input is off by default (`Settings → Voice & Audio`); full UI parity across `zh-CN / zh-TW / en-US / ja-JP / ko-KR / fr-FR / de-DE / es-ES` and portable `.sncbak` backups.

### Run & Build from Source

```bash
# 1. Run from source (Windows / macOS / Linux, Python 3.12 + Node.js 20)
node tools/obfuscate.mjs                           # Sync unminified canvas.html from canvas.src.html
python3 proto/server.py                            # Launch desktop app (native window on Win/macOS, Chromium --app on Linux)
python3 proto/server.py --window browser --no-open # Local HTTP bridge only (browser mode)

# 2. Build Windows installer (Nuitka + self-extracting .exe)
pip install "Nuitka==4.4.1" "pywebview==6.2.1" "pythonnet==3.2.1" "clr_loader==0.3.1" "requests==2.34.2" "vtracer==1.0.0" pyinstaller
node tools/obfuscate.mjs && python tools/build_nuitka.py && python installer/make_setup.py && python tools/check_installer.py

# 3. Build macOS .app & .dmg (Apple Silicon arm64 or Intel x64)
pip install "Nuitka==4.4.1" "pywebview==6.2.1" "pyobjc-core" "pyobjc-framework-Cocoa" "pyobjc-framework-WebKit" "requests==2.34.2" "vtracer==1.0.0"
node tools/obfuscate.mjs && python3 tools/build_macos.py --arch arm64   # use --arch x64 for Intel

# 4. Build Linux .AppImage & .deb (recommended inside ubuntu:22.04 container for glibc >= 2.35)
pip install "Nuitka==4.4.1" "requests==2.34.2" "vtracer==1.0.0"
node tools/obfuscate.mjs && python3 tools/build_linux.py
```

### Local Data & Security

- **Local Data Directories & Secret Protection**:
  - **Windows**: `%LOCALAPPDATA%\InfiniteCanvas` — API keys encrypted with native **Windows DPAPI** (`CryptProtectData`);
  - **macOS**: `~/Library/Application Support/InfiniteCanvas` (`0700`) — API keys encrypted via `0600` `.master.key` bound to hardware `IOPlatformUUID` (`oskey:v1:`), avoiding repeated Keychain prompts on ad-hoc signed updates;
  - **Linux**: `${XDG_DATA_HOME:-~/.local/share}/InfiniteCanvas` (`0700`) — API keys encrypted via `0600` `.master.key` bound to `/etc/machine-id` (`oskey:v1:`).
- **Canvases & Archives**: Stored locally in a SQLite WAL database (`storage/canvas.db`) inside the platform data directory, immune to port drift and browser cache resets, with silent migration and streaming atomic `.sncbak` backups.

### License & Privacy

Released under the **MIT + NO CLAUDE License (MITNC-1.0)** (`LicenseRef-MITNC-1.0`): source is fully public, unobfuscated, and unencrypted; free to use, modify, and commercialize except for the excluded parties listed in Section 2 of [`LICENSE`](LICENSE). See [`EULA.md`](EULA.md), [`NOTICE.md`](NOTICE.md), [`PRIVACY.md`](PRIVACY.md), and [`DESIGN.md`](DESIGN.md).

---

> 完整版本历史 / Full version history: [CHANGELOG.md](CHANGELOG.md)
