# Privacy Policy · 隐私声明

*Last updated: 2026-12-30 · Applies to Infinite Canvas (`无限画布`)*

---

## English

### 1. Local-First, Zero-Telemetry Architecture
**Infinite Canvas is a 100% local-first desktop application.** We do **not** operate user accounts, cloud sync servers, analytics pipelines, advertising SDKs, or telemetry/crash reporting backends. Your canvases, generated images, prompts, notes, skills, and preferences stay exclusively on your own machine.

### 2. Where Your Data Lives Locally
- **Canvases, images, notes, skills & history**: Stored locally in a SQLite WAL database (`%LOCALAPPDATA%\SenseNovaCanvas\storage\canvas.db`), decoupled from browser ports and profiles. Legacy IndexedDB data is migrated silently read-only on first upgrade.
- **API keys**: Stored **only** in your local user data directory (`%LOCALAPPDATA%\SenseNovaCanvas\.env`), encrypted using native **Windows DPAPI** (`CryptProtectData`, bound to your current Windows user SID). Legacy machine-encrypted keys are silently upgraded to DPAPI on startup. Keys are never injected into HTML, never written to `localStorage` or IndexedDB, and never transmitted to the Infinite Canvas authors or mismatched providers.
- **Custom providers & model preferences**: Stored locally in `%LOCALAPPDATA%\SenseNovaCanvas\custom_providers.json` (excluding secrets) and `custom_models.json`.
- **Backup archives (`.sncbak`)**: Created only when you explicitly click Export Backup; saved to a local path you choose.

### 3. Outbound Network Requests (Explicit User Action Only)
Infinite Canvas makes outbound network requests **only** in the following user-initiated scenarios:
1. **AI Model Calls**: When you generate/edit images, polish prompts, plan with the assistant, generate videos, transcribe voice input, fetch `/models`, or test connections, the local Python bridge forwards your request directly to the third-party AI provider or custom endpoint you configured. Data sent to those providers is governed by each provider's own privacy policy.
2. **Voice Input (Off by Default)**: Voice input is disabled by default (`Settings → Voice & Audio`). Only after you explicitly enable it and click the microphone button is recorded audio transcoded locally to 16 kHz mono WAV and sent to your chosen speech-to-text endpoint.
3. **Celestial / Moon Phase & Sunrise Lookup (Manual Only)**: Built-in moon phase, solar terms, and sky-wheel calculations run 100% offline. Optional sunrise/sunset enrichment (`Open-Meteo` / `sunrise-sunset.org`) and city/location lookup occur **only** when you manually click refresh/locate inside the Moon & Sky Wheel panel.
4. **Update Check (Manual Only)**: Startup performs zero outbound network requests. Only when you explicitly click *Check for Updates* does the app fetch the latest release manifest (`update.json` / GitHub Releases API) from GitHub, and only after your approval does it download the HTTPS `.exe` installer from GitHub and verify its SHA-256 checksum before applying.

### 4. Fully Offline Local Engines
- **Local Lossless Upscaling**: Powered locally by **Real-ESRGAN** (`realesrgan-ncnn-vulkan`, BSD 3-Clause) — no image leaves your computer.
- **Offline Bitmap-to-SVG Vectorization**: Powered locally by **VTracer** (MIT / Apache-2.0) — zero cloud calls, zero API quota consumed.

### 5. Deleting Your Data
You can clear stored API keys anytime via `Settings → Models & API Keys → Clear Keys`, delete custom providers individually, or remove all local application data by deleting `%LOCALAPPDATA%\SenseNovaCanvas`.

### 6. License Reference
Infinite Canvas is distributed under the **MIT + NO CLAUDE License (MITNC-1.0)** (`LicenseRef-MITNC-1.0`). See [`LICENSE`](LICENSE), [`EULA.md`](EULA.md), and [`NOTICE.md`](NOTICE.md).

---

## 中文

### 1. 本地优先 · 零遥测架构
**《无限画布》是一款 100% 本地优先的桌面软件。** 本软件**不设**账号系统、云端同步服务器、埋点统计、广告 SDK 或自动崩溃上报。你的所有画布、生成图片、提示词、笔记、技能与偏好设置均仅存放在你的本机设备中。

### 2. 本地数据存放位置
- **画布、图像、笔记、技能与历史记录**：统一存放在本机 SQLite WAL 数据库（`%LOCALAPPDATA%\SenseNovaCanvas\storage\canvas.db`），彻底脱离浏览器端口与缓存绑定；从旧版升级时首次启动自动只读静默迁入原 IndexedDB 数据。
- **API 密钥**：仅加密存放在 `%LOCALAPPDATA%\SenseNovaCanvas\.env`（采用 Windows 原生 **DPAPI** `CryptProtectData` 按当前用户 SID 加密，旧版机器码密文启动时自动无感升级），绝不进入前端网页代码、绝不写入浏览器存储、绝不上传至作者或任何无关供应商。
- **自定义供应商与模型配置**：仅存放在 `%LOCALAPPDATA%\SenseNovaCanvas\custom_providers.json`（不含明文密钥）与 `custom_models.json`。
- **整库备份（`.sncbak`）**：仅在你主动点击「导出存档」时生成并保存到你指定的本地路径。

### 3. 对外网络请求说明（仅在用户主动触发时发生）
1. **大模型调用**：当你主动发起生图、编辑、润色、AI 助手规划、视频生成、语音转文字、拉取 `/models` 或测试连接时，本地桥接服务将请求直接发往你自己配置的第三方官方或自定义接口；相关数据处理受对应服务商的隐私政策约束。
2. **语音输入（默认关闭）**：语音输入默认处于关闭状态（可在「设置 → 语音与音效」开启）。仅在你主动开启并点击麦克风录音后，音频会在本机转为 16 kHz 单声道 WAV 并发送至你选定的语音转写通道。
3. **月相与日出日落（纯离线运算 + 手动联网）**：内置月相、节气与极简星盘 100% 本地离线计算；仅当你手动点击星盘面板内的定位或联网同步按钮时，才会向公开天文/气象接口查询当地日出日落时刻。
4. **检查更新（手动触发）**：软件启动阶段零外网请求；仅当你主动点击「检查更新」时，才会向 GitHub Releases 查询最新版本清单与 SHA-256 校验和，并在你确认且通过 HTTPS 白名单与 SHA-256 严格校验后才下载安装。

### 4. 完全离线本地引擎
- **本地无损超分**：基于本地 **Real-ESRGAN**（`realesrgan-ncnn-vulkan`，BSD 3-Clause），图片不出本机。
- **离线位图转矢量 SVG**：基于本地 **VTracer**（MIT / Apache-2.0），零联网、零额度消耗。

### 5. 清除数据
你可随时在「设置 → 模型与密钥」中一键清空所有密钥或删除单个自定义供应商；如需彻底清除全部本地数据，直接删除 `%LOCALAPPDATA%\SenseNovaCanvas` 文件夹即可。

### 6. 许可与声明
本软件采用 **MIT + NO CLAUDE License (MITNC-1.0)**（`LicenseRef-MITNC-1.0`）发布，详见 [`LICENSE`](LICENSE)、[`EULA.md`](EULA.md) 与 [`NOTICE.md`](NOTICE.md)。
