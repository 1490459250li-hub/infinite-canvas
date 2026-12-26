# 《无限画布》UI 设计规范与工程尺子（DESIGN.md）

> 面向桌面 WebView2（Chromium）画布工作区的统一视觉与交互规范。融合 **Apple HIG**（同心圆角与玻璃层级）、**Microsoft Fluent 2**（4px 基准空间网格）、**Google Material 3**（海拔与状态层）、**Atlassian Design**（语义化间距 Token）、**IBM Carbon**（清晰字阶与等宽数字）与 **Ant Design**（表单对齐与控件高度阶梯），并直接映射到 [`proto/home/shared/ui/tokens-v2.css`](proto/home/shared/ui/tokens-v2.css)。

---

## 1. 三轴正交主题架构（禁止硬编码颜色）

任何新增 UI 与动效必须严格遵守三轴分离，禁止在组件内写死黑白或固定强调色：

| 轴 | DOM 属性 | 取值 | 职责 |
|---|---|---|---|
| **昼 / 宵双仪** | `data-realm` | `surface`（亮）/ `inner`（暗） | 决定明暗极性、对比度策略与光晕混合模式 |
| **双仪色盘** | `data-palette` | `obsidian` / `frost`（冰雾深海）/ `cobalt` / …（共 11 套） | 决定画布底色、面板色阶、文字色、点缀色与 3D 首页色温 |
| **工作区皮肤** | `data-skin` | `liquid` / `frost`（冰雾深海）/ `nothing` / `orbital` / `industrial` / `editorial` / `codex` | 决定材质语言（毛玻璃/点阵/工业/手稿）、阴影与专属微交互 |

---

## 2. 4px 基准空间阶梯（Fluent 2 / Atlassian）

所有内边距（`padding`）、外边距（`margin`）与栅格间距（`gap`）必须落入 4px 基准网格（极小元素允许 2px/6px 半步）：

| Token | 值 | 适用场景 |
|---|---:|---|
| `--space-050` | `2px` | 徽标内边、微调偏置 |
| `--space-100` | `4px` | 紧凑图标与标签间距、分段按钮内边距 |
| `--space-150` | `6px` | 表单标签与输入框间距、卡片内部小行距 |
| `--space-200` | `8px` | 按钮组 `gap`、栅格列距、紧凑列表项间距 |
| `--space-300` | `12px` | 卡片内边距、浮岛边距、设置项区块间距 |
| `--space-400` | `16px` | 弹窗主内容内边距、侧栏区块分隔 |
| `--space-500` | `20px` | 大弹窗页眉/页脚、主分区间距 |
| `--space-600` | `24px` | 模块间大留白 |
| `--space-800` | `32px` | 独立展示区外留白 |

---

## 3. 控件高度与同心圆角规范（Ant Design / Apple HIG）

### 3.1 控件高度阶梯
- `--ctrl-xs`: `24px`（微胶囊、徽标、紧凑标签按钮）
- `--ctrl-sm`: `28px`（工具栏次要按钮、分段切换项、紧凑下拉）
- `--ctrl-md`: `32px`（标准输入框、表单 `select`、常规操作按钮）
- `--ctrl-lg`: `40px`（弹窗主提交按钮、AI 助手主输入胶囊、核心 CTA）

### 3.2 同心圆角公式
当子元素嵌套在父容器内时，遵循 $R_{\text{inner}} = \max(4\text{px}, R_{\text{outer}} - \text{padding})$：
- `--radius-xs`: `6px`（徽标、小图标按钮）
- `--radius-ctrl`: `10px`（输入框、标准按钮、下拉框）
- `--radius-card`: `14px`（快捷功能卡片、供应商卡片、分流区块）
- `--radius-panel`: `16px`（悬浮工具条、弹出菜单）
- `--radius-island`: `20px`（左文档浮岛、AI 助手抽屉、历史记录面板）
- `--radius-modal`: `22px`（设置中心、工作台、确认模态框）
- `--radius-pill`: `9999px`（胶囊开关、主新建按钮、快捷状态条）

---

## 4. 排版字阶与可读性门槛（Carbon / WCAG AA）

| Token | 字号 / 行高 | 用途 |
|---|---|---|
| `--text-2xs` | `10px / 1.35` | 镌刻分组眉标、微徽标（需配 `letter-spacing: 0.08em`） |
| `--text-xs` | `11.5px / 1.45` | 辅助说明、表单标签、次级按钮 |
| `--text-sm` | `12.5px / 1.50` | 标准面板正文、选项文本、列表项 |
| `--text-md` | `14px / 1.55` | 弹窗小标题、助手对话正文、主输入文本 |
| `--text-lg` | `16px / 1.40` | 模态框标题、卡片主标题 |
| `--text-xl` | `20px / 1.30` | 独立引导页与展示页主标题 |

**硬性可读性规则**：
1. 浅色模式下正文对比度 **≥ 4.5:1**（例如冰雾玻璃中正文采用 `#334155`，严禁浅灰字压浅底）；
2. 深色模式下正文采用高明度冷白（如深海夜蓝 `#E6EFFC`），次级文字不低于 `#8FA8CF`；
3. 所有数值（版本号、尺寸、百分比、时间、月龄、坐标）统一使用 `font-variant-numeric: tabular-nums` 防抖动。

---

## 5. 玻璃海拔层级与滚动安全铁律

| 海拔层级 | Token | 模糊与描边 | 典型组件 |
|---|---|---|---|
| **Level 0（画布基底）** | `--paper` / `--paper-grad` | 无模糊 | 无限画布舞台 `.snc-stage` |
| **Level 1（常驻浮岛）** | `--glass` / `--glass-border` | `blur(22–28px)` + 顶缘高光 | 左文档浮岛、顶栏、工具坞、AI 助手面板 |
| **Level 2（卡片与弹层）** | `--card` / `--raise` / `--glass-heavy` | 1px 清晰描边 + 柔和投影 | 快捷功能卡、设置卡片、下拉菜单、气泡浮层 |
| **Level 3（模态工作台）** | `--glass-heavy` + `--scrim` | 暗幕 `blur(6px)` + 22px 圆角 | 设置中心、SVG 编辑器、确认框 |

**滚动安全铁律（历史踩坑防护）**：
- 任何皮肤 CSS **禁止**对包含可滚动列表的弹层容器（如 `.snc-ag-pop`、`.snc-ag-models`）使用高特异性 `overflow: hidden` 覆盖子级 `overflow-y: auto`；必须显式放行滚动容器。
- 拖拽画布（`html.is-canvas-moving`）期间必须剥离重 SVG 折射滤镜并临时关闭复杂过渡，保证 60fps 零闪烁。

---

## 6. 动效克制与「分层波形光」使用边界

1. **轻量分层波形光（`wave-glow`）只作用于中/大型交互容器**：
   - ✅ 允许：技能卡（`.snc-sk`）、快捷工具卡、供应商配置卡（`.snc-prov`）、任务分流卡（`.snc-route`）、AI 助手输入胶囊（`#sncAgPill`）、核心模态框（`.snc-dlg`）及显式 `.snc-wg` 卡片。
   - ❌ 禁止：高频微按钮、画布内批量图片节点、纯文字行。
2. **必须启用文字护盾（Text Guard）**：鼠标进入 `input` / `textarea` / `select` / 正文阅读区时，自动衰减波形光强度（`--wg-guard`），防止炫光干扰输入与阅读。
3. **无障碍与省电**：
   - 鼠标移出后光效立刻归零，后台 **0 常驻 `requestAnimationFrame`**；
   - 当用户开启「减弱动效」（`html[data-motion="reduced"]`）或系统 `prefers-reduced-motion: reduce` 时，自动静默关闭波形流动与光环动画。
