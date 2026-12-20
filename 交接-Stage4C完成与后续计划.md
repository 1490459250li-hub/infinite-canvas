# 无限画布 · 交接文档（Stage 4C 完成与后续计划）

> **更新日期**：2026-12-20 ｜ **基线版本**：v3.12.12 ｜ **工程根目录**：`E:\无限画布\`
> 本文档记录 Stage 1 → Stage 4C 全部完成状态、核心架构不变量、实测指标与待办清单，供新对话直接接手。
> 原有环境与目录速查文档 [交接-本机文件位置.md](file:///E:/无限画布/交接-本机文件位置.md) 保持原样未覆盖，可配合查阅。

---

## 1. 一句话现状与接手必读

- **当前进度**：**Stage 1 → Stage 4C 已全部完成并通过本机独显 Edge E2E 与多轮视觉审签（`VERDICT: PASS`）**。
- **生产落盘状态**：主程序 `proto\canvas.src.html` 已完成 Stage 4C 全面升级，并经 `tools\obfuscate.mjs` 重新生成 `proto\canvas.html`（`1,184,939` bytes）；12 个共享 UI 资产已落位 `proto\home\shared\ui\`，无需修改 `server.py`。
- **双旗舰首页状态**：`01 · 星穹昼宵`（`proto\home\index.html`）与 `02 · 天工浑天玄仪 v19`（`proto\home\tiangong\index.html`）均已打通统一 `昼 · 宵` 命名、共享 GLSL 环境与 10 色盘总线、高级声景音频、3D 奢华雕花卡牌详情窗与抽卡仪式。

### 用户 7 条协作铁律（新对话第 1 轮起必须遵守）

1. 不知道或不能做的内容直接如实告知。
2. 有问题、有冲突或歧义处先与用户确认。
3. 所有成果交付前必须严格审核、复查与实测。
4. 动手前深度思考。
5. 100% 运用最高能力与最高审美完成工作。
6. 不能偷懒、不能忽略命令不做。
7. 必须如实回答，绝不为完成任务而作假。

---

## 2. 一键启动、前端构建与严禁碰触红线

### 启动与验证命令

```powershell
# 1. 启动正式桌面软件（必须用独立 Python 3.12 环境）
cd E:\无限画布\proto
E:\无限画布\build\py312\Scripts\python.exe server.py --window app

# 2. 其他常用参数
#   --window browser           在默认浏览器打开
#   --no-open --port 8791      只起服务不弹窗（自动化验收用）
#   --self-test                起窗即关，验证启动链路

# 3. 修改前端后重新生成 canvas.html（MIT 开源默认不混淆）
node E:\无限画布\tools\obfuscate.mjs

# 4. 后端语法体检（如将来改动 server.py）
E:\无限画布\build\py312\Scripts\python.exe -c "import ast,io; ast.parse(io.open(r'E:\无限画布\proto\server.py',encoding='utf-8').read()); print('OK')"
```

### 严禁碰触红线

- **只改源码不直接改产物**：改前端一律修改 `E:\无限画布\proto\canvas.src.html`，改完必跑 `node E:\无限画布\tools\obfuscate.mjs` 同步生成 `E:\无限画布\proto\canvas.html`。
- **严禁修改以下文件**：
  - `C:\Users\Flish\Downloads\*`（用户原始参考/分包文件）
  - `C:\Users\Flish\Desktop\tiangong_home_v19.html`（天工原始半成品）
  - `E:\无限画布\proto\tokens.css`（旧 token 文件，新版已独立为 `home\shared\ui\tokens-v2.css`）
  - `C:\Users\Flish\AppData\Local\SenseNovaCanvas\.env`（本机密钥，严禁读取打印或提交）
- **无需改动 `proto\server.py`**：`/home/**` 静态路由已递归服务 `.html/.css/.js/.glb/.woff2/.jpg/.png/.webp/.svg`（`no-store`），`home\shared\ui\` 已被原生托管。

---

## 3. 已完成里程碑总账（Stage 1 → Stage 4C）

### 3.1 主程序生产升级（Stage 4C · 已落盘 `canvas.src.html` → `canvas.html`）

- **12 个共享 UI 资产落位** `proto\home\shared\ui\`：
  - `tokens-v2.css`、`celestial.css`、`portal.css`
  - `skin-liquid.css`、`skin-industrial.css`、`skin-editorial.css`、`skin-nothing.css`、`skin-codex.css`、`skin-orbital.css`
  - `optics.js`、`crystal-bg.js`、`portal.js`
- **零闪烁启动**：`canvas.src.html` 头部首屏注入 `data-skin="liquid"`、`data-realm="inner"`、`data-palette="obsidian"`。
- **六大旗舰风格**（`#sncSetSkinGroup`）：
  - `liquid`（01 太虚晶镜，默认）、`industrial`（03 德系工业）、`editorial`（04 瑞士刊物）、`nothing`（05 点阵星仪）、`codex`（06 古籍手稿）、`orbital`（09 深空星图）。
- **十套昼宵双仪色盘**（`#sncSetPalGroup`，同步昼仪亮色 / 宵仪暗色及 3D 首页星穹色温）：
  - `obsidian`（曜石钛铁，默认）、`bronze`（浑仪青铜）、`cobalt`（寒渊深靛）、`basalt`（玄武赤铁）、`inkslate`（松烟冷墨）、`original`（原片紫微）、`celadon`（宋瓷天青）、`parchment`（炼金羊皮）、`dunhuang`（敦煌石青）、`jade`（霜银玄玉）。
- **设置页（外观主题）集中管控 5 组旗舰项**：
  1. `#sncSetSkinGroup`：6 套风格
  2. `#sncSetPalGroup`：10 套色盘
  3. `#sncSetHomeThemeGroup`：2 套旗舰 3D 首页（`astral` / `tiangong`）
  4. `#sncSetCardFrameGroup`：C1 巴洛克烫金 / C2 哥特冷箔 / C3 圣殿浑仪
  5. `#sncSetOpticsGroup`：3 档 SVG 光学凸面折射质量（`high` 极高 / `balanced` 均衡 / `off` 纯磨砂）
- **原生顶栏与转场**：
  - 顶栏集成 `#sncRealmToggle`（`昼 · 星穹` ↔ `宵 · 玄穹`）与 `#sncGoHomeBtn`（`回首页`），已彻底无 `#sncPreviewBar` 演示条。
  - 三幕 `SNC_PORTAL.enterCanvas / returnHome` 转场，跨 iframe 继承 `realm / palette / cardFrame / audio / tiangong:realmChange`。
  - `applyView()` 挂接 `SNC_CRYSTAL_BG`；`?shell=1` 无边框透明窗角守卫（`html.snc-shell, html.snc-shell body { background: transparent !important; }`）；桌面端隐藏重复左下浮标齿轮（`#snc .snc-gear-float { display: none !important; }`）。

### 3.2 双旗舰 3D 首页升级（Stage 1 → Stage 4B）

- **Stage 1 → 3B（天工浑天玄仪 v19 渲染与性能重构）**：
  - 共享 GLSL 环境与 10 色盘总线 `proto\home\shared\astral-env-shader.js`，左侧宣纸留白 `uHudPaperClean`。
  - Ch03 星官机枢匣 10 秒机械方匣（`obsidian-vault-atlas.js` + `hdr-cross-glare-shader.js`）。
  - 双尺度 Karis 选择性辉光 `selective-bloom-pass.js`（`resolutionScale: 0.35`）。
  - 线性化背景折射水晶着色器 `tiangong-crystal-shader.js`（真二面角 1.45px 折痕高光）+ 硬件 `2× MSAA` `postRT`。
- **Stage 4A-Part 1（通透蓝宝石表盘 + 360° 拖曳）**：
  - `_buildStudioEnvMap(mode)` 升级为亮展厅穹顶（`surface`）/ 月光星云穹顶（`inner`），提升 `HemisphereLight`，表盘玻璃升级为冰蓝蓝宝石（IOR 1.77，`#bcd3f2`，`opacity: 0.16`），强化昼仪刻度深墨（`#192438`）。
  - 接入与星穹同款的 360° 阻尼球面拖曳（`orbitDrag` 阈值 `5.5px`；`< 5.5px` 保留点击；双击复位 + `snapLock` 音效；保留 Ch06 画作拖曳）。
- **Stage 4A-Part 2 + Stage 4B（G1 / G2 / G3 + 统一 `昼 · 宵` 命名）**：
  - **G1 悬浮碎晶**（`tiangong-floating-shards.js`）：加载 `home/assets/models/sanctuary_shards.glb`，封顶 `<= 6` Draw Calls（`shardsBatches: 6`），冰透石英材质 + 左 HUD 时钟避让区 + Ch03 独显自动隐藏。
  - **G2 Ch02 机械边框玻璃卡**（`tiangong-card-glass-shader.js`）：统一星穹玻璃质感，`side: THREE.FrontSide` 配合 `art_plane_tablet` 双背向面片，彻底消除正反叠字，昼仪黑墨（`泰 / 乾 / 否`）与宵仪亮墨均清晰可读。
  - **G3 典藏雕花详情窗 & 抽卡仪式**（`tiangong-luxury-card-modal.js` + `home/js/luxury-card-frames.js` + `home/js/draw-ritual-overlay.js`）：`380×610` 安全区，支持 C1（巴洛克烫金）/ C2（哥特冷箔）/ C3（圣殿浑仪）实时切换、方案 B 3D 视差星龛、完整 22 张大阿卡纳正逆位（`tarot-22-deck-data.js`）+ 64 卦易经六爻（`yijing-64-data.js`）、`32×32` 正圆居中 `×` 关闭键、**严格不含「借此签灵感染画布」按钮**；昼仪 22 塔罗盲抽扇面 / 宵仪 64 易经六爻铜钱起卦（清晰图例）。
  - **全域 `昼 · 宵` 命名统一**：两套首页与主程序显示文案统一为 `昼仪 / 宵仪`（`DIURNUM · NOCTURNUM`），**内部状态键严格保留 `'surface'` / `'inner'`**。
- **高级声景音频体系（已替换旧 `/audio.js`）**：
  - 全站统一加载 `home/js/bgm-soundscapes.js` + `home/shared/audio-v2.js` + `home/shared/snc-metallophone-pack.js`。
  - 4 套声景（已取消破音旧古琴）：
    - `0`：绝对静谧展厅
    - `1`：星穹毛毡钢琴 × 水晶泛音
    - `2`：天工浑仪 · 古玉编磬 × 黄铜擒纵
    - `3`：电影级暖模拟弦乐 · 潮汐呼吸

---

## 4. 核心文件地图、存储键与架构不变量

### 4.1 核心文件地图

| 路径 | 角色说明 |
| :--- | :--- |
| `proto\canvas.src.html` | **主程序唯一编辑入口**（前端源码） |
| `proto\canvas.html` | 前端产物（由 `node E:\无限画布\tools\obfuscate.mjs` 生成，`1,184,939` bytes） |
| `proto\server.py` | Python 后端、桌面壳与静态路由（`/home/**` 递归托管） |
| `proto\home\index.html` / `proto\home\js\astral_engine.js` | 旗舰首页 `01 · 星穹昼宵` |
| `proto\home\js\*` | 公共数据与引擎脚本（`bgm-soundscapes.js`、`draw-ritual-overlay.js`、`home_bridge.js`、`luxury-card-frames.js`、`oracle-art-prompts.js`、`s8_assets_data.js`、`tarot-22-deck-data.js`、`tiangong-almanac-data.js`、`yijing-64-data.js`） |
| `proto\home\shared\*` | 双首页共享底层（`astral-env-shader.js`、`audio-v2.js`、`home-bridge-core.js`、`snc-metallophone-pack.js`） |
| `proto\home\shared\ui\*` | **Stage 4C 生产 UI 资产（12 文件）**：`tokens-v2.css`、6 个 `skin-*.css`、`celestial.css`、`portal.css`、`optics.js`、`crystal-bg.js`、`portal.js` |
| `proto\home\tiangong\*` | 旗舰首页 `02 · 天工浑天玄仪 v19`（含 G1/G2/G3、水晶、辉光、机枢匣、GLB 模型） |
| `proto\next\*` | **预览 / 卡面实验沙盒**（含 `preview.html`、`card-lab.html` 等）；主程序生产链已完全切至 `home/shared/ui/`，不再依赖 `/next/` |

### 4.2 `localStorage` 键名对照表

| 键名 | 默认值 | 可选值 / 说明 |
| :--- | :--- | :--- |
| `snc.skin.v1` | `liquid` | `liquid \| industrial \| editorial \| nothing \| codex \| orbital` |
| `snc.realm.v1` | `inner` | `surface \| inner`（内部键名绝不改动） |
| `snc.palette.v1` | `obsidian` | `obsidian \| bronze \| cobalt \| basalt \| inkslate \| original \| celadon \| parchment \| dunhuang \| jade` |
| `snc.home.theme` | `astral` | `astral \| tiangong` |
| `snc.card.frame.scheme` / `snc_card_frame_scheme` | `c3` | `c1 \| c2 \| c3`（**双键同步写入**以兼容两套模块） |
| `snc.optics.v1` | `high` | `high \| balanced \| off` |
| `snc.motion.reduced` | `0` | `0 \| 1` |

### 4.3 五条关键工程不变量（后续修改严禁破坏）

1. **`art_plane_tablet` 必须保持 `side: THREE.FrontSide`**：`deck_frames.glb` 的 `art_plane_tablet` 自带 `+Z` / `-Z` 两面独立 Quad（后者已镜像 UV）。切勿改回 `DoubleSide`，否则正面会叠出背面镜像凹凸重影。
2. **`parseShardsGLBBytes(bytes, THREE)` 参数顺序**：第一参数是 `Uint8Array / ArrayBuffer`，第二参数才是 `THREE`；克隆原型后必须 `dispose()` 76 个临时 geometry 以维持 `geoDelta: 0`。
3. **文末脚本初始化顺序**：`canvas.src.html` 外部加载的 `optics.js` / `crystal-bg.js` / `portal.js` 位于文末，依赖它们的初始化逻辑必须放在其 `<script>` 标签之后。
4. **桌面端隐藏重复浮标齿轮**：`celestial.css` 会覆写 `.snc-gear` 的显示状态，必须保留 `#sncStage4cGuard` 中的 `#snc .snc-gear-float { display: none !important; }`（`@media (max-width: 900px)` 再恢复）。
5. **内部状态键严禁重命名**：显示层已统一为 `昼 / 宵`（`昼仪 / 宵仪`），但 JS 状态、CSS 选择器与跨 iframe 桥接消息全部依赖 `'surface'` 与 `'inner'`，严禁改成 `'diurnum'` / `'nocturnum'`。

---

## 5. 实测验证指标、踩坑避雷与 Git 现状

### 5.1 已通过的自动化验收与视觉审签数据

- **Stage 4A+4B（天工浑天玄仪 v19，Edge 本机独显 E2E）**：
  - `8/8` `node --check` 通过；`0` console / page / WebGL / network 错误。
  - 帧耗时 `avgMs`：Ch01 昼 `15.81ms` / Ch01 宵 `13.29ms` / Ch02 昼 `13.48ms` / Ch03 独显 `13.27ms`。
  - `shardsBatches: 6`、`geoDelta: 0`（`205 → 205`）、`frontSideCount: 5/5`。
  - 4 轮视觉审签最终结论：**`VERDICT: PASS`**。
- **Stage 4C（真实 `server.py --port 8791 --no-open` 生产联调 E2E）**：
  - `5/5` 构建 / Python AST / JS 语法检查通过；`passed: true`。
  - `0` console error、`0` page error、`0` HTTP 404、`0` 外链请求。
  - `cardCount: 4`（含 3 张演示图 + 1 张原种子卡）、`gearFloatDisplay: "none"`。
  - 5 组设置项（`6 / 10 / 2 / 3 / 3`）、6 风格切换、`昼/宵` 翻转、内嵌天工 v19（`shardsBatches: 6`）均正常。
  - `?shell=1` 无边框透明窗角验证通过（`html/body` 背景 `rgba(0, 0, 0, 0)`）。
  - 生产视图全套视觉审签结论：**`VERDICT: PASS`**。

### 5.2 关键踩坑避雷

1. **无头 Edge 测 WebGL 禁用 SwiftShader**：传 `--use-angle=swiftshader-webgl` 会导致 >90s 卡死；应使用本机独显参数 `--enable-webgl --ignore-gpu-blocklist`。
2. **冷启首屏开源许可弹窗**：全新浏览器 profile 首次打开会弹出「无限画布 · 开源许可与声明」弹窗，自动化脚本须先点击「我已了解」再执行后续断言。
3. **大批量截图视觉 QA 策略**：主会话上下文较长时直接读多张 `.png` / `.jpg` / `.mp4` 会触发缓存失效与延迟飙升，应委派只读 `research` 子代理读取并返回纯文本审签结论。

### 5.3 当前 Git 工作区状态（尚未 Commit）

远端 `main` 停留在 `53eca7e`（v3.12.12）；工作区包含前期 `astral-refactor` 及本轮 Stage 1 → 4C 的全部**未提交**改动：

- **修改（M）**：`proto/canvas.html`、`proto/canvas.src.html`、`proto/home/css/flagship.css`、`proto/home/index.html`、`proto/home/js/astral_engine.js`、`proto/home/js/s8_assets_data.js`、`proto/lab/app.js`、`proto/lab/index.html`、`proto/lab/style.css`、`proto/server.py`
- **删除（D）**：`proto/home/js/banana_flagship.js`
- **新增（??）**：`proto/audio.js`、`proto/tokens.css`、`proto/home/js/{bgm-soundscapes,draw-ritual-overlay,home_bridge,luxury-card-frames,oracle-art-prompts,tarot-22-deck-data,tiangong-almanac-data,yijing-64-data}.js`、`proto/home/shared/`、`proto/home/tiangong/`、`proto/next/`、`交接-本机文件位置.md`、`交接-Stage4C完成与后续计划.md`

---

## 6. 后续待办与可选精修清单（新对话可直接挑项推进）

### P0 · 用户本机实机全链路验收
- 用 `E:\无限画布\build\py312\Scripts\python.exe server.py --window app` 实测体验：
  - 双首页切换（星穹 ↔ 天工）与三幕进出画布转场
  - 6 风格 × 10 色盘 × 昼/宵切换观感与文字对比度
  - 天工 Ch02 卡牌点击、C1/C2/C3 雕花切换、22 塔罗盲抽 / 64 易经六爻起卦、Ch03 机枢匣独显
  - 4 套新声景听感（是否还有破音或音量突兀）
  - 核心 AI 生图 / 改图 / 技能面板等主功能回归

### P1 · 已记录的可选视觉微瑕（均非阻塞，按需挑选精修）
1. **星穹首页（`proto/home/js/astral_engine.js`）**：
   - 昼仪高亮星环略穿过底部输入框。
   - 宵仪底部白雾较厚，轻微遮挡下缘 `问卜 / 历象 / 浑仪` 刻度文字。
2. **天工首页（`proto/home/tiangong/`）**：
   - Ch02 宵仪镜头对右侧「否」卡外框略有裁切。
   - 昼仪 `回厅 Retour · Esc` 磨砂胶囊右端隐约透出 3D 弧线。
   - 左上品牌标题与右下 `NOCTURNUM · 宵仪` 附近偶有悬浮碎晶掠过。
   - Ch02 宵仪输入框占位符对比度略低。
3. **主程序（`proto/canvas.src.html`）**：
   - `1440px` 宽度打开右侧 Agent 抽屉时，顶栏画布标题较早省略为 `情绪板 ...`（侧栏仍显示完整名称）。
   - 设置页「全局界面音效」开关圆点对比度可再提升。
   - 星穹首页冷启一瞬初始 `昼 / 宵` 字标与 `syncHomeBridge` 同步间有轻微竞态闪烁。

### P2 · 仓库整理与发版打包
- 确认 `proto/next/` 预览沙盒去留（保留作实验区或归档清理）。
- 分模块复核 `git diff`，确认无误后再提交 Commit。
- 全部验收稳定后，再执行 `tools/build_nuitka.py` 打包桌面绿色版与安装包。

---

## 7. 新对话开场推荐提示词（复制即用）

```text
请先完整阅读 @[E:\无限画布\交接-Stage4C完成与后续计划.md] 和 @[E:\无限画布\交接-本机文件位置.md]，严格遵守其中的 7 条协作铁律、红线与架构不变量。读完后简述你已掌握的现状，并等我指定下一步要做 P0 实机验收配合、P1 哪几项视觉精修，还是 P2 提交/打包。
```
