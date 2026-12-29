# 无限画布 · Infinite Canvas

> **100% 本地优先的 Windows AI 图像创作无限画布桌面应用**（多模型聚合 · 自定义多协议 · 离线超分与分层矢量 · 星穹昼宵 3D 首页）  
> **A 100% local-first Windows infinite-canvas desktop app for AI image creation & editing** (Multi-provider & custom protocols · Offline Real-ESRGAN & layered SVG editor · Astral Dual-Realm 3D Home)

[![Latest Release](https://img.shields.io/github/v/release/1490459250li-hub/infinite-canvas?label=Download&color=1f6feb)](https://github.com/1490459250li-hub/infinite-canvas/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-0078d4)](https://github.com/1490459250li-hub/infinite-canvas/releases/latest)
[![License](https://img.shields.io/badge/License-MITNC--1.0-0e8a16)](LICENSE)

<p align="center">
  <img src="docs/screenshots/astral-home-day.jpg" alt="无限画布 Infinite Canvas — 星穹昼宵 3D 首页" width="49%" />
  <img src="docs/screenshots/tarot-hall-ritual.jpg" alt="无限画布 Infinite Canvas — 塔罗大殿与 156 张古版典籍原画志" width="49%" />
</p>

---

## 中文说明

### 简介

**无限画布（Infinite Canvas）** 是一款面向 Windows 的本地优先 AI 图像创作桌面应用：左侧管理多张工程画布，中央自由排布笔记与图像节点并自动连线追踪母图派生关系，侧边**对话式 AI 创作助手**支持点图引用、任务规划、局部涂抹重绘与 **22 项快捷功能工坊**。

软件**不设账号、不设云端同步、零埋点遥测**——你的所有画布、生成图片与技能均只保存在本机，API 密钥经 Windows 本机加密后存于本地 `.env`，绝不上传至软件作者或无关服务器。

### 下载与系统要求

- **最新版安装包**：前往 [**GitHub Releases 下载页**](https://github.com/1490459250li-hub/infinite-canvas/releases/latest) 下载 `Infinite-Canvas-Setup-3.17.0.exe`（显示名：`无限画布-Setup-3.17.0.exe`，约 `72.9 MB`）。
- **系统要求**：Windows 10 / 11（64 位），开箱即用，**无需预先安装 Python 或 Node.js**（依赖系统自带 Edge WebView2 运行时）。
- **覆盖升级**：直接双击新版安装包覆盖安装即可，支持 `/S` 静默安装；已有画布存档、技能与加密密钥**全部保留不丢失**。

### 核心功能

- **无限画布与对话式 AI 助手** —— 多画布工程管理、母图派生连线、点图即引用、任务规划确认卡、物体画笔局部涂抹重绘与 **22 项快捷功能工坊**。
- **官方 6 大厂商 + 自定义多协议供应商** —— 内置商汤 SenseNova、OpenAI、Google Gemini、火山方舟（Seedream）、阿里云百炼（Qwen-Image / 可灵）、MiniMax；支持自定义第三方供应商 / 套餐，完整覆盖 `openai_compat`（标准生图 + 对话流生图）、`openai_responses`、`gemini_native`、`messages_v1` 4 种协议、Base URL 末尾 `#` 原样直发，以及 **粘贴 `opencode.json` 一键导入**。
- **纯离线本地图像处理引擎** ——
  - **本地无损超分**：内置 Real-ESRGAN（`realesrgan-ncnn-vulkan`），图片不出本机即可离线放大；
  - **离线位图转矢量 & 分层 SVG 编辑器**：内置 VTracer（保留透明底、原版精细 / 精细 / 均衡 / 轻量 4 档自选），配套分层拖拽、改字、图层显隐与 40 步撤销/重做。
- **三轴视觉主题与 Apple Liquid Glass** —— 7 套工作区皮肤 × 11 套昼宵双仪色盘 × 玻璃通透度精细滑杆（清透 / 平衡 / 凝实），昼/宵一键联动切换。
- **星穹昼宵 3D 旗舰首页** —— Three.js 实时星穹双仪星图与真实天文月相/极简星盘；内置塔罗 78/22 牌阵与 **156 张古版典籍原画志**（1701 诺布莱马赛 78 张 + 1909 莱德-韦特 78 张，支持牌内即时考据与全套档案室）、易经 64 卦、御神签、四柱万世历，配套 380×610 典籍双页对开 AI 解签与 1080×1520 离线 PNG 签卡导出。
- **隐私可控的语音与多语言** —— 语音输入默认关闭（需在「设置 → 语音与音效」手动开启）；全站支持 **8 种界面语言**（简体中文 / 繁體中文 / English / 日本語 / 한국어 / Français / Deutsch / Español）与整库存档导出/导入（`.sncbak`）。

### 源码运行与本地构建

```bash
# 1. 源码直接运行（需 Python 3.12 + Node.js 20）
node tools/obfuscate.mjs                        # 由 canvas.src.html 同步生成未混淆 canvas.html
python proto/server.py                          # 默认打开原生桌面窗口
python proto/server.py --window browser --no-open  # 仅启动本地 HTTP 服务（浏览器打开）

# 2. 从源码编译 Nuitka 主程序与自解压安装包
pip install "Nuitka==4.4.1" "pywebview==6.2.1" "pythonnet==3.2.1" "clr_loader==0.3.1" "requests==2.34.2" "vtracer==1.0.0" pyinstaller
node tools/obfuscate.mjs                        # 生成未混淆前端入口
python tools/build_nuitka.py                    # Nuitka 原生编译后端与完整资源校验
python installer/make_setup.py                  # 生成 proto/dist/installer/无限画布-Setup-*.exe
python tools/check_installer.py                 # 校验安装包完整性与开源未混淆规范
```

### 本地数据与安全说明

- **加密 API 密钥与本地配置**：保存在 `%LOCALAPPDATA%\SenseNovaCanvas\.env`（采用 Windows DPAPI / 本机机器码加密，绝不写入 HTML 或浏览器存储；为兼容老版本覆盖升级保留此内部目录名）。
- **画布、图片与技能数据**：全部保存在本机桌面容器存储中，覆盖升级程序目录不受影响；也可随时导出 `.sncbak` 整库备份。

### 许可证与合规声明

本软件以 **MIT + NO CLAUDE License（MITNC-1.0）**（`LicenseRef-MITNC-1.0`）源码公开许可发布：代码完全公开、不混淆、不加密；除 `LICENSE` 第 2 条列明的排除方外，可自由使用、修改与商用。详见 [LICENSE](LICENSE)、[EULA.md](EULA.md)、[NOTICE.md](NOTICE.md)、[PRIVACY.md](PRIVACY.md) 与 [DESIGN.md](DESIGN.md)。

---

## English

### Overview

**Infinite Canvas** (`无限画布`) is a 100% local-first Windows desktop application for AI image creation and editing: manage multiple projects on the left, organize notes and generated image nodes with automatic lineage links in the center, and collaborate with a **conversational AI assistant** featuring click-to-reference images, planning cards, brush-mask inpainting, and a **22-tool Quick Workflow Hub**.

There are **no user accounts, no cloud sync servers, and zero telemetry**. All canvases, images, and skills stay exclusively on your machine, and API keys are encrypted locally via Windows machine protection.

### Download & Requirements

- **Latest Installer**: Download `Infinite-Canvas-Setup-3.17.0.exe` (labeled `无限画布-Setup-3.17.0.exe`, ~`72.9 MB`) from [**GitHub Releases**](https://github.com/1490459250li-hub/infinite-canvas/releases/latest).
- **Requirements**: Windows 10 / 11 (64-bit). Standalone — **no Python or Node.js installation required** (uses the built-in Edge WebView2 runtime).
- **In-Place Upgrade**: Run the new installer directly (or silently with `/S`); existing canvases, skills, and encrypted API keys are preserved automatically.

### Key Features

- **Infinite Canvas & Conversational AI Assistant** — Multi-canvas workspace, derived-image lineage links, click-to-reference images, brush inpainting, and 22 quick creative workflows.
- **6 Built-In Providers + Custom Multi-Protocol APIs** — Direct support for SenseNova, OpenAI, Google Gemini, Volcengine Ark (Seedream), Alibaba DashScope (Qwen-Image / Kling), and MiniMax, plus custom providers supporting `openai_compat` (standard & chat-image), `openai_responses`, `gemini_native`, `messages_v1`, `#` verbatim Base URLs, and **one-click `opencode.json` import**.
- **100% Offline Local Image Engines** — Built-in **Real-ESRGAN** (`realesrgan-ncnn-vulkan`) for local lossless upscaling, plus **VTracer** offline transparent bitmap-to-SVG conversion (4 selectable quality tiers) paired with a layered SVG editor (drag, edit text, toggle layers, 40-step undo/redo).
- **3-Axis Theming & Apple Liquid Glass** — 7 workspace skins × 11 Day/Night palettes × adjustable Liquid Glass opacity presets synced across the app.
- **Flagship Astral Dual-Realm 3D Home** — Real-time Three.js Day/Night astrolabe with offline Moon Phase & Sky-Wheel ephemeris, unified 78/22-card Tarot spreads, a **156-plate Historic Tarot Archival Gallery** (78 × 1701 Noblet Marseille + 78 × 1909 Rider-Waite-Smith), 64-hexagram I-Ching, Omikuji, Saju almanac, AI Folio reading, and 1080×1520 offline PNG card export.
- **Privacy-First Voice & 8 UI Languages** — Voice input is off by default (`Settings → Voice & Audio`); full UI parity across `zh-CN / zh-TW / en-US / ja-JP / ko-KR / fr-FR / de-DE / es-ES` and portable `.sncbak` archive backup/restore.

### Run & Build from Source

```bash
# 1. Run from source (Python 3.12 + Node.js 20)
node tools/obfuscate.mjs                        # Sync unminified canvas.html from canvas.src.html
python proto/server.py                          # Launch native desktop window (default)
python proto/server.py --window browser --no-open  # Local HTTP bridge only (browser mode)

# 2. Build Nuitka binary & self-extracting installer
pip install "Nuitka==4.4.1" "pywebview==6.2.1" "pythonnet==3.2.1" "clr_loader==0.3.1" "requests==2.34.2" "vtracer==1.0.0" pyinstaller
node tools/obfuscate.mjs                        # Generate unminified frontend entry
python tools/build_nuitka.py                    # Compile backend with Nuitka & verify assets
python installer/make_setup.py                  # Package self-extracting .exe installer
python tools/check_installer.py                 # Verify bundle integrity & unminified policy
```

### Local Data & Security

- **Encrypted API Keys & Config**: Stored locally in `%LOCALAPPDATA%\SenseNovaCanvas\.env` (Windows DPAPI / machine-key encrypted; internal folder name preserved for seamless upgrades from earlier versions).
- **Canvases & Archives**: Stored locally inside the desktop container profile and preserved across upgrades; export full `.sncbak` backups anytime.

### License & Privacy

Released under the **MIT + NO CLAUDE License (MITNC-1.0)** (`LicenseRef-MITNC-1.0`): source is fully public, unobfuscated, and unencrypted; free to use, modify, and commercialize except for the excluded parties listed in Section 2 of [`LICENSE`](LICENSE). See [`EULA.md`](EULA.md), [`NOTICE.md`](NOTICE.md), [`PRIVACY.md`](PRIVACY.md), and [`DESIGN.md`](DESIGN.md).

---

> 完整版本历史 / Full version history: [CHANGELOG.md](CHANGELOG.md)
