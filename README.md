# 无限画布 · SenseNova Canvas

**AI 修图 / 生成的无限画布桌面应用（Windows）**
An infinite-canvas desktop app for AI image editing & generation (Windows).

---

## 中文

### 简介

无限画布是一块可以无限延展的创作画布：左侧管理多张画布，中间摆放节点（笔记 / 生成结果），底部一句话即可调用大模型生成图片。API 密钥只保存在本机，不会上传。

### 主要功能

- **无限画布工作台** —— 多画布管理，笔记 / 生成结果节点化，母图派生连线
- **多模型生成** —— 文生图、图生图、局部重绘（`<bbox>` 精确重绘）、图层拆分导出
- **多供应商模型管理** —— 动态发现新模型，供应商 / 模型自由切换
- **本地无损超分** —— 内置 Real-ESRGAN，离线放大图片
- **旗舰 3D 首页** —— 星穹昼宵双仪星图，含塔罗 78/22 牌阵与 156 张古版典籍原画志、易经 64 卦、御神签与四柱万世历
- **实验区** —— 离线矢量化（vtracer）、快捷工具箱等进阶能力
- **界面多语言** —— 简体中文 / 繁體中文 / English / 日本語 / 한국어 / Français / Deutsch / Español
- **一键升级** —— 存档导出 / 导入（`.sncbak`），静默安装升级不丢数据

### 快速开始

```bash
# 安装版：直接运行安装包
无限画布-Setup-3.17.0.exe        # 静默安装：/S

# 源码运行（Python 3.12）
python proto/server.py            # 默认打开原生窗口
python proto/server.py --window browser --no-open   # 浏览器模式
```

### 从源码构建

```bash
python tools/build_nuitka.py      # Nuitka 编译后端
python installer/make_setup.py    # 打自解压安装包
```

### 配置

- API 密钥存于 `%LOCALAPPDATA%\SenseNovaCanvas\.env`（仅本机，不入库）
- 画布数据存于 `%LOCALAPPDATA%`，覆盖升级不受影响

### 许可证与隐私

本软件以 **MIT + NO CLAUDE License（MITNC-1.0）** 发布：代码完全公开、不混淆、不加密；除 `LICENSE` 第 2 条列明的排除方外，可自由使用、修改、商用。详见 [LICENSE](LICENSE)、[EULA.md](EULA.md)、[NOTICE.md](NOTICE.md) 与 [PRIVACY.md](PRIVACY.md)（100% 本地优先、零遥测说明）。

---

## English

### Overview

SenseNova Canvas is an infinite workspace for AI image creation: manage multiple canvases on the left, arrange nodes (notes / generation results) in the middle, and generate images with a one-line prompt at the bottom. API keys stay on your machine only.

### Key Features

- **Infinite canvas workspace** — multi-canvas management, note / result nodes, derived-image links
- **Multi-model generation** — text-to-image, image-to-image, inpainting (`<bbox>` repaint), layer-split export
- **Multi-provider model management** — dynamic model discovery, provider / model switching
- **Local lossless upscaling** — built-in Real-ESRGAN, offline image enlargement
- **Flagship 3D home** — Astral Day/Night dual-realm astrolabe, with 78/22-card Tarot spreads & 156 historic archival originals, 64-hexagram I-Ching, Omikuji & Saju almanac
- **Lab** — offline vectorization (vtracer), quick tools and other advanced features
- **8 UI languages** — zh-CN / zh-TW / en / ja / ko / fr / de / es
- **One-click upgrade** — archive export / import (`.sncbak`); silent upgrade keeps your data

### Quick Start

```bash
# Installer: just run the setup
无限画布-Setup-3.17.0.exe        # Silent install: /S

# Run from source (Python 3.12)
python proto/server.py            # Native window (default)
python proto/server.py --window browser --no-open   # Browser mode
```

### Build from Source

```bash
python tools/build_nuitka.py      # Compile backend with Nuitka
python installer/make_setup.py    # Build self-extracting installer
```

### Configuration

- API keys: `%LOCALAPPDATA%\SenseNovaCanvas\.env` (local only, never committed)
- Canvas data: `%LOCALAPPDATA%` — survives upgrades

### License & Privacy

Released under **MIT + NO CLAUDE License (MITNC-1.0)**: source is fully public, unobfuscated and unencrypted; free to use, modify and commercialize except for the excluded parties listed in Clause 2 of `LICENSE`. See [LICENSE](LICENSE), [EULA.md](EULA.md), [NOTICE.md](NOTICE.md), and [PRIVACY.md](PRIVACY.md) (100% local-first, zero telemetry).

---

> 版本历史 / Version history: [CHANGELOG.md](CHANGELOG.md)
