# 开源许可与第三方声明

**无限画布 · Infinite Canvas**
Copyright (c) 2026 1490459250li-hub

本软件以 **MIT + NO CLAUDE License (MITNC-1.0)**（`SPDX-License-Identifier: LicenseRef-MITNC-1.0`）源码公开许可发布，许可全文见仓库根目录 [`LICENSE`](LICENSE)。

除 `LICENSE` 第 2 条列明的排除方（Anthropic, PBC 及其关联实体、代其行事的人员/代理、其运营的爬虫与自动化系统如 Claude / Claude Code / ClaudeBot 等，以及其模型/训练/评测管线）外，你可以自由地使用、复制、修改、合并、发布、分发、再许可、出售本软件的副本；须保留版权声明、许可声明与第 2 条（No Claude Exclusion）约束，且明示退出欧盟指令 2019/790 第 4(3) 条等全球文本与数据挖掘（TDM）例外。软件按「现状」提供，不附带任何担保。

---

## 一、第三方模型服务

本软件的图像生成、视频生成、AI 助手与提示词润色功能**依赖第三方服务商或你自行配置的模型接口**，
包括（以你在「设置 → 模型与密钥」里填写密钥的官方厂商或自定义供应商为准）：

- SenseNova（商汤科技）
- OpenAI
- Google（Gemini / Omni）
- 火山方舟（Volcengine Ark · Seedream / Seedance）
- 阿里云百炼（DashScope · Qwen-Image / HappyWan）
- MiniMax（H3）
- 快手可灵（Kling 4.0）
- 用户自行添加的自定义供应商 / 中转接口（`openai_compat` / `openai_responses` / `gemini_native` / `messages_v1` 协议）

相关费用、用量与生成内容适用各家自己的服务条款。本软件不对第三方服务的
可用性、准确性或内容负责，也与上述服务商无隶属或代理关系。

## 二、API 密钥与本地数据

1. 你自行提供的 API 密钥（API Key）**仅在本机加密保存**（`%LOCALAPPDATA%\SenseNovaCanvas`，为兼容历史版本数据目录而沿用此内部路径名），
   用于调用第三方服务，不会随软件上传，也不会写入页面或浏览器存储。
2. 画布存档、技能、日志同样只保存在本机。
3. 密钥的使用、额度消耗及由此产生的费用由你自行承担，请妥善保管自己的密钥。

## 三、生成内容

1. 通过本软件生成的内容，其权利归属与使用限制可能受第三方服务条款约束，
   请自行核实并确保后续使用合法合规。
2. 你对使用本软件生成、编辑、传播的内容承担全部责任。

## 四、第三方开源组件与公版典籍素材

本软件的「本地无损超分」功能使用 **Real-ESRGAN**（含 realesrgan-ncnn-vulkan 移植版，
基于 Tencent ncnn）实现，其代码与 RealESRGAN_x4plus 模型按 **BSD 3-Clause** 许可发布，
版权归原作者（Xintao Wang 等）与贡献者所有。本软件对该组件的使用符合其许可条款。

随包分发的其他第三方组件、典籍素材及其许可：

| 组件 / 素材 | 许可证 | 版权方 / 来源 |
|---|---|---|
| Python 3.12 运行时 | PSF License | Python Software Foundation |
| OpenSSL | Apache-2.0 | OpenSSL Project |
| libffi | MIT | libffi 项目 |
| Three.js（3D 首页渲染引擎） | MIT | Three.js Authors |
| realesrgan-ncnn-vulkan / RealESRGAN_x4plus | BSD 3-Clause | Xintao Wang 等 / Tencent ncnn |
| vtracer (offline bitmap-to-SVG) | MIT / Apache-2.0 | VisionCortex |
| certifi（cacert.pem） | MPL-2.0 | Mozilla / certifi |
| charset_normalizer | MIT | Ousret |
| pythonnet + clr_loader | MIT | pythonnet 团队 |
| pywebview | BSD 3-Clause | pywebview 项目 |
| Microsoft VC 运行时 | Microsoft 可再分发许可 | Microsoft |
| 1701 诺布莱马赛塔罗 & 1909 莱德-韦特塔罗古版原画（156 幅） | Public Domain（公版典籍） | 法国国家图书馆 BnF Gallica / 1909 历史公版出版物 |

以上组件各自保留其原始版权声明与免责条款，详见各组件自带的 LICENSE 文件。

## 五、免责声明

1. 本软件按「**现状**」提供，不附带任何明示或默示的担保，包括但不限于对适销性、
   特定用途适用性、不侵权的默示担保。
2. 我们不保证本软件的功能无错误、不中断，也不保证通过本软件生成的内容的
   准确性、合法性或可用性。
3. 在适用法律允许的最大范围内，我们不对因使用或无法使用本软件而产生的任何
   直接、间接、偶然、特殊或后果性损害承担责任。
