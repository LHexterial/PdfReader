# Phase 15 实施计划（v0.6-a）：论文好读——自动目录、干净复制、保留图片的夜读、按栏阅读，以及动效与图标的质感地基

## 1. 阶段目标

Phase 11–14 让“读”的过程更沉浸；Phase 15 回到项目初心——**让学术论文本身更好读**，同时为全应用的“质感”打一层统一地基。选题来自 `plans/brainstorm-reading-ux-and-polish.md` 第一批，每一项都对应现状审计中确认的具体缺口。

**论文好读（§2.1–§2.4）**

1. **自动目录**：没有书签的 PDF（大量 arXiv 论文）从版面中识别章节标题，生成目录；章节卡、章节进度、边缘地图章节标记随之在这类论文上生效。
2. **干净复制与带出处复制**：复制时合并硬换行、修复行尾断词、去掉跨页的页眉页码；选区菜单新增「复制为引用」。
3. **保留图片的夜读**：夜间反色纸张下，照片与位图插图保持原色（轻微压暗），不再被反成底片。
4. **按栏阅读**：双击一栏缩放到恰好该栏宽度，翻屏按“左栏 → 右栏 → 下一页”的阅读顺序前进；适配宽度 / 整页时可选“裁掉页边空白”。

**质感地基（§2.5–§2.8）**

5. **统一动效令牌与颜色令牌化**：合并两套动效令牌，清除硬编码时长与曲线；把散落的硬编码颜色收进语义令牌（不改变任何色值），为 Phase 16 界面焕新铺路。
6. **统一退场动画**：弹层、抽屉、预览卡、对话框、提示条关闭时有对称的退场，而不是瞬间消失。
7. **纸张骨架屏**：页面首次绘制前显示淡淡的文字行占位，画布就绪后淡入。
8. **图标与按压规范**：尺寸令牌、统一按压反馈、`Sparkles` 只表示 AI 生成内容。

**约束不变**：Local-First（本阶段不新增任何网络请求）；主入口 `< 500 kB` 零 Vite 体积警告；零可见 `PdfPage` Canvas 重绘；新增文案 100% 进入 `src/i18n/en.ts` 与 `src/i18n/zh-CN.ts` 且键集对齐；遵守 `prefers-reduced-motion` 与「阅读氛围 → 动效」偏好；**不引入任何音效**。

**建议提交顺序（每项独立 PR）**：

| PR | 内容 | 依赖 |
| --- | --- | --- |
| A | §2.5 动效令牌与颜色令牌化 + §2.8 图标规范 | 无，**先合入**，后续 PR 与 Phase 16 都建立在它之上 |
| B | §2.6 退场动画 | A |
| C | §2.7 纸张骨架屏 | A |
| D | §2.2 干净复制与引用 | 无 |
| E | §2.1 自动目录 | 无 |
| F | §2.3 保留图片的夜读 | 无 |
| G | §2.4 按栏阅读与裁边 | 无（与 E 共用版面缓存，注意合并顺序） |
| H | §2.9 设置面板、README、版本号与签收 | 全部 |

D、E、F、G 互不依赖，可并行开发；A–C 顺序合入。

---

## 2. 核心模块与接口规格

### 2.1 自动目录（`src/core/pdf/inferOutline.ts`，纯函数）

**现状**：`readOutline`（`src/core/pdf/outline.ts:111`）只读 PDF 自带书签；为空时目录面板、`ChapterCard`、`flattenSections` 驱动的章节进度与边缘地图章节标记全部失效。

1. **类型扩展（`src/types/pdf.ts`）**：
   ```ts
   export interface OutlineItem {
     id: string;
     title: string;
     pageNumber: number | null;
     items: OutlineItem[];
     /** 归一化纵向位置（0 = 顶部），有值时跳转到该行而不只是该页。 */
     top?: number;
     /** 'inferred' 表示由版面识别生成。缺省视为 PDF 自带书签。 */
     source?: 'pdf' | 'inferred';
   }
   ```
   `LayoutLine`（`src/core/pdf/extractParagraphs.ts`）新增 `fontName?: string`（该行字符数占比最大的 `item.fontName`），作为“与正文字体不同”（通常是粗体）的弱信号。

2. **识别规则**（输入：每页的 `PageTextLayout.visualLines` 与正文字高中位数；输出：`OutlineItem[]`）：
   - **候选行**：去掉 `noise` / `mathLike` 行、页眉页脚带（上下 6%）、题注行（复用 `isCaptionParagraph`）、在 ≥ 3 页相同位置重复出现的行（页眉）；行长 ≤ 12 个词（中文 ≤ 30 字），不以句号 / 逗号结尾，上方留白 ≥ 1.2 倍行距。
   - **评分信号**：
     - 字高 ≥ 正文 1.15 倍（强）；
     - 编号：`^(\d+(\.\d+){0,3}|[A-Z](\.\d+)*|[IVX]+)\.?\s+\p{Lu}`、`^第[一二三四五六七八九十百\d]+[章节部分]`、`^[一二三四五六七八九十]+、`（强）；
     - 常见节名（不区分大小写，可带编号）：Abstract、Introduction、Background、Related Work、Method(s)/Methodology、Approach、Experiment(s)、Evaluation、Results、Discussion、Limitations、Conclusion(s)、References、Bibliography、Acknowledg(e)ments、Appendix；摘要、引言、绪论、相关工作、方法、实验、结果、讨论、结论、参考文献、致谢、附录（中）；
     - `fontName` 与正文不同（弱）；位于栏左缘（弱）。
   - **层级**：有编号时按编号深度（`2` → 0、`2.1` → 1、`2.1.3` → 2）；无编号时按字高聚类排序。最大深度 3。
   - **序列校验**：编号标题必须构成合理序列（`1, 2, 3`；`2.1` 出现在 `2` 之后），孤立跳号的候选（多为正文中的编号列表或公式）丢弃。
   - **首页标题**：首页字高最大的行视为论文标题，不进入目录（供后续“论文速览卡”使用）。
   - **置信门槛**：最终少于 2 个标题时不生成目录，目录面板保持现有空状态。

3. **运行方式（`src/store/useReaderStore.tsx`）**：
   - 仅当 `readOutline` 返回空数组且设置项开启时，在打开文档后的空闲回调中逐页调用 `loadPageLayout`（复用 `paragraphCache`），每片最多 4 页，让出主线程；`> 600` 页的文档只扫描前 600 页。
   - 结果写入文档元数据 `inferredOutline?: { algorithm: number; items: OutlineItem[]; edits?: OutlineEdits }` 并缓存于 IndexedDB `documents` 存储；`algorithm` 版本号变更时重新识别。不进入云同步（可本机重算），但用户的改名 / 删除（`edits`）随元数据同步。
   - 生成过程中目录面板显示“正在识别章节…”与页进度，可随时浏览已识别部分。

4. **界面（`src/components/layout/LeftSidebar.tsx`）**：
   - 目录面板顶部显示一行轻提示「自动识别的章节 · 可能不完整」，带「隐藏」按钮（关闭本文档的自动目录）。
   - 每条自动目录项可改名、删除（复用现有书签的就地编辑交互）。
   - 点击时若有 `top`，通过 Phase 11 锚点定位到该行并显示落点标记；否则跳页。

5. **性能约束**：识别在空闲时进行，滚动期间暂停；单片处理 ≤ 8 ms（`performance.now()` 断言，超时即让出）。

### 2.2 干净复制与「复制为引用」（`src/core/text/cleanCopy.ts`、`src/components/viewer/useCleanCopy.ts`）

**现状**：`src/` 中没有 `copy` 事件处理；选中 PDF 文本复制得到的是带硬换行、行尾连字符、跨页页码的原始文本。`cleanPdfText` 已有成熟的连字符 / 复合词规则，但只用于翻译。

1. **`cleanCopiedText(lines: CopyLine[], options): string`**，`CopyLine = { text; pageNumber; paragraphIndex?; top }`：
   - 同一段落内合并换行：拉丁文字之间补一个空格，中日韩文字之间不补；行尾连字符按 `cleanPdfText` 的 `hyphenatedCompounds` / `compoundPrefixes` 等规则决定是合并（`algo-rithm` → `algorithm`）还是保留（`state-of-the-art`）。
   - 段落之间保留一个空行；段落边界取自缓存的 `PageTextLayout.paragraphs`（`peekPageLayout`），缓存缺失时退回启发式（上一行以句末标点结尾且下一行缩进或行距变大）。
   - 跨页选区时去掉页眉、页脚与页码行（与 §2.1 同一套页眉识别）。
   - 保留数学行的原始排版（`mathLike` 行不合并）。
2. **接入**：`PdfViewer` 的文本层根节点监听 `copy`；选区完全位于 PDF 文本层内且设置开启时，`event.preventDefault()` 并写入 `text/plain`（清理后）与 `text/html`（`<p>` 分段）。选区涉及输入框、侧栏或译文时不干预。
3. **复制原文**：选区菜单「复制」按钮旁的下拉中提供「复制原始文本」（不清理）。不使用 `Ctrl/⌘ + Shift + C`，避免与浏览器开发者工具冲突。
4. **「复制为引用」**（选区弹层与移动端底部抽屉新增一项）：
   - 页码使用 PDF 页码标签（`pdfDoc.getPageLabels()`，如 “xii”、“S3”），没有标签时用物理页码。
   - 作者与年份取自 `pdfDoc.getMetadata()` 的 `Author` / `CreationDate`，缺失时省略作者、以文档标题代替。
   - 两种格式（设置中选择，默认纯文本）：
     - 纯文本：`“清理后的选文”（作者, 2024, p. 7）`，英文界面使用 `"…" (Author, 2024, p. 7)`；
     - Markdown：`> 清理后的选文\n>\n> — 作者, *标题*, p. 7`。
   - 复制成功后按钮图标按 §2.8 由复制变为对勾 1.2 秒。
5. Phase 3 的 Markdown 笔记导出中的“原文摘录”同步改用 `cleanCopiedText`，保证导出与复制一致。

### 2.3 保留图片的夜读（`src/components/viewer/FigureColorLayer.tsx`）

**现状**：`app.css:802` 对 `[data-paper="night"]` 的整张画布施加 `filter: invert(.9) hue-rotate(180deg) saturate(.78) brightness(.92)`，照片、热力图、彩色插图一并被反成底片。

1. **区域来源**：复用 `loadPageDrawings` / `peekPageDrawings`（`paragraphCache.ts`）的 `drawings.images`（位图），按 `detectPageFigures` 的同一套过滤去掉背景图、页眉条与极小图块，并合并相邻图块。默认**只保留位图**：黑白线条的矢量图表反色后在深色背景上反而更易读。设置中可选“矢量图表也保留原色”，此时加入 `detectPageFigures` 的矢量簇。
2. **绘制方式**：每页一个绝对定位、无滤镜的 `<canvas>` 叠加层，在页面画布每次完成绘制后，用 `drawImage(pageCanvas, sx, sy, sw, sh, …)` 只拷贝图片区域的像素；叠加层自身施加 `filter: brightness(.82) contrast(.95)` 以融入夜间纸色，区域四角 2px 圆角并加 1px 半透明描边，避免生硬的矩形边。底层页面画布**不重绘**。
3. **挂载条件**：仅 `data-paper="night"`、设置开启、页面在可见范围 ± 1 页内时挂载；旋转使用现有 `geometry.ts` 的坐标换算；缩放过程中（`data-zooming="true"`）与底层画布一同缩放，绘制完成后再刷新像素。
4. **阅读灯与暖色**：阅读灯的遮罩与 Phase 12 夜间暖色叠加层置于本层之上，保持行为一致。
5. **设置**：位于「阅读主题」菜单的夜间纸张选项下方：「保留图片原色」（默认开）与“矢量图表也保留”（默认关）。缩略图不在本阶段范围内。

### 2.4 按栏阅读与裁边（`src/components/viewer/columnView.ts`、`src/core/pdf/contentBox.ts`）

**现状**：`detectColumnGutters` 已能识别双栏，阅读灯已按栏工作；但触屏双击固定为 1.65 倍放大（`useTouchGestures.ts:78`），翻屏热区固定为下滚 0.9 屏（`PdfViewer.tsx:477`），手机上读双栏论文需要反复横向拖动。

1. **栏宽缩放**：
   - **触屏**：双击落在已识别的某一栏内时，缩放到该栏宽度（左右各留 4% 栏宽余量），横向滚动使栏左缘对齐，并保持双击处的文字行在屏幕上位置不变；再次双击恢复进入前的 `fitMode` / `scale`。未识别到分栏的页面保持现有双击行为。
   - **桌面**：缩放菜单新增「适配栏宽」，作用于阅读线（或指针）所在的栏；快捷键在 `src/utils/shortcuts.ts` 中选一个未占用的组合（候选 `Shift + W`，合入前核对冲突），并加入速查表。
   - 每个分屏窗口独立保存 `columnView?: { pageNumber; column: number; restore: { fitMode; scale } }`，不持久化、不同步。
2. **按栏翻屏**（仅在栏宽缩放状态下生效，避免改变普通阅读习惯）：
   - `Space` / `PageDown` / 翻页热区“下一屏”：在当前栏内下滚 0.9 屏；到达栏底时平滑移动到下一栏顶部；最后一栏结束后进入下一页第一栏。反方向同理。
   - 移动方式：横向与纵向同时以 `--dur-4` / `--ease-standard` 过渡；减少动效时瞬移，并在目标栏顶部显示 Phase 13 的落点标记。
   - 下一页分栏结构不同（例如单栏的附录页）时退出栏宽缩放，恢复原 `fitMode`，并以一条短提示说明。
3. **裁掉页边空白**：
   - `ReaderPreferences` 新增 `trimMargins?: boolean`（同时支持分屏窗口级覆盖，与 `fitMode` 一致）。开启后 `fit-width` / `fit-page` 按**内容框**而非整页计算缩放，并让内容框水平居中。
   - 内容框（`contentBox.ts`）：抽样前 12 页（不足则全部）的文字行与图形并集，排除页眉页脚带，取各页内容框的稳健并集（去掉最大的 10% 离群值），奇偶页分别计算以适配书籍的内外边距。
   - `fitScale`（`src/core/pdf/zoom.ts:49`）增加可选参数 `contentBox?: NormalizedRect`，宽度按 `page.width × contentBox.width` 计算。
   - 设计上**不新增 `FitMode` 值**：`trimMargins` 是附加开关，旧版本读到同步过来的偏好时忽略该字段，仍按 `fit-width` 正常工作。
   - 入口：缩放菜单中的「裁掉页边空白」开关；内容框尚未算出时开关可用但暂按整页适配，算出后平滑过渡到新缩放。

### 2.5 统一动效令牌（`src/styles/motion.css`、`src/utils/motionTokens.ts`）

**现状**：`app.css:152` 的 `--ease: 180ms cubic-bezier(.2,.65,.3,1)`（29 处）与 `ambience.css:3–6` 的 `--motion-fast/base/slow`、`--ease-out-soft`（65 处）两套并存；另有 `cubic-bezier(.2,.8,.2,1)` 等硬编码曲线，以及 JS `animate()` 中的硬编码时长（如 `PdfViewer.tsx` 边界回弹的 `260ms`）。

1. **新令牌**（`motion.css`，在 `app.css` 之前引入）：
   ```css
   :root {
     --dur-1: 100ms;  /* 按下、悬停、图标状态 */
     --dur-2: 160ms;  /* 弹层、提示、菜单 */
     --dur-3: 240ms;  /* 抽屉、卡片、面板内容 */
     --dur-4: 360ms;  /* 页面级位移、共享元素、按栏翻屏 */
     --ease-standard: cubic-bezier(.2, 0, 0, 1);
     --ease-enter:    cubic-bezier(.05, .7, .1, 1);
     --ease-exit:     cubic-bezier(.3, 0, .8, .15);
     --ease-spring:   var(--ease-enter);
     --exit-factor: .7;   /* 退场时长 = 入场 × 0.7 */
   }
   @supports (transition-timing-function: linear(0, 1)) {
     :root { --ease-spring: linear(0, .36 12%, .82 28%, 1.03 45%, 1.01 60%, 1); }
   }
   ```
   `--ease-spring` 只用于小元素（按钮、图标、徽标），不用于页面或面板。
2. **迁移**：`--ease` → `var(--dur-2) var(--ease-standard)`；`--motion-fast/base/slow` → `--dur-2/2/3`（取最接近值，视觉回归时逐一确认）；`--ease-out-soft` → `--ease-enter`。全部替换后删除旧令牌，不保留别名。
3. **JS 镜像**：`motionTokens.ts` 导出同值常量与 `motionDuration(token)`（减少动效时返回 0），供 `element.animate()` 使用；`tests/phase15MotionTokens.test.ts` 解析 `motion.css` 断言两边一致。
4. **守门测试**：扫描 `src/**/*.css` 与 `src/**/*.tsx`，禁止在 `motion.css` 之外出现 `cubic-bezier(` 或 `< 1s` 的毫秒字面量过渡 / 动画时长。白名单仅限有意为之的长时环境动效（暖色 `60s`、目标环发光等），在测试中逐条列出并注明原因。
5. **减少动效**：沿用 `motion.ts` 的 `prefersReducedMotion()` 与 `html[data-motion]`；减少动效时所有位移类动画改为仅透明度淡变（时长 `--dur-1`），不改变令牌本身。
6. **颜色令牌化（为 Phase 16 铺路，零视觉变化）**：现有样式中约 91 个不同的十六进制色值散落在 `app.css`、`annotations.css`、`ambience.css` 等文件中。本 PR 把它们全部收进 `src/styles/tokens.css` 的语义令牌（优先复用 `--desk`、`--surface`、`--ink`、`--accent` 等现有名称，确需新增时按用途命名，如 `--sidebar`、`--scrim`），**色值保持不变**。标注五色与 PDF 导出色值属于内容数据，不进入主题令牌。以替换前后的截图逐一对比（浅 / 深 / 护眼纸 × 桌面 / 移动）确认零视觉变化。这样 Phase 16 换色时只需改 `tokens.css`。
7. **Phase 15 新增的界面元素**（引用复制、栏宽菜单项、骨架屏、裁边开关等）只使用令牌，不写字面量颜色、圆角与字号，Phase 16 换肤时无需再改。

### 2.6 统一退场动画（`src/utils/usePresence.ts`）

**现状**：28 个 `@keyframes` 中只有入场；仅 `StudyResult` 有关闭状态。弹层、底部抽屉、预览卡、对话框、提示条关闭时瞬间消失。

1. **`usePresence(open, { exit })`**（约 40 行，不引入动画库）：返回 `{ mounted, state: 'open' | 'closing', ref }`。`open` 变为 `false` 时先设 `data-state="closing"`，监听元素**自身**的 `animationend` / `transitionend`（忽略子元素冒泡）后卸载；以 `exit × 1.5` 作为超时兜底；减少动效或元素不可见时立即卸载。
2. **可访问性**：进入 `closing` 时立即给元素设 `inert`，焦点**立即**归还触发元素，不等待动画；屏幕阅读器不会读到正在退场的内容。
3. **“是否有弹层打开”的判断必须排除退场中的元素**：现有代码直接查询 DOM，例如 `PdfViewer.tsx:487` 的 `document.querySelector('.peek-card')`、`PdfViewer.tsx:1247` 的 `'dialog[open], .peek-card, .session-end-card, .eye-rest-card'`。统一改为 `:not([data-state="closing"])`，并抽出 `src/utils/overlayQuery.ts` 集中维护，避免退场的 120 ms 内翻页热区、`Esc` 层级或手形平移误判。
4. **退场样式**：入场动画的反向，时长 `× var(--exit-factor)`，曲线 `--ease-exit`，位移距离减半（例如入场上移 4px，退场下移 2px）。
5. **接入清单**：`SelectionPopover` 与移动端选区抽屉、`AnnotationPopover`、`PeekCard`（含固定卡关闭）、顶栏各 `popover-panel` 菜单、`ToastHost`、`SessionEndCard`、`EyeRestCard`、`AutoScrollControl` 胶囊。
6. **原生 `<dialog>`**（`ShortcutsModal`、`WorkspaceBackupModal`、`TranslationSettingsModal`、`AmbienceSettingsPanel`）：不推迟 `close()`，改用 CSS `@starting-style` 与 `transition-behavior: allow-discrete`（`display`、`overlay`）实现进出场；不支持的浏览器直接关闭，不做降级。
7. **不做**：桌面端常驻侧栏的宽度动画。侧栏宽度变化会触发阅读区重新适配与重绘，代价大于收益；侧栏开合保持瞬时布局，只对内容做 `--dur-2` 淡入。

### 2.7 纸张骨架屏（`src/components/viewer/PageSkeleton.tsx`）

**现状**：`PdfPage` 在画布首次绘制前只显示纯色纸张；绘制完成时内容突然出现。

1. **何时显示**：页面没有任何可用位图（`pageRenderCache.findFallbackBitmap` 为空）且画布尚未完成首次绘制时。缩放、旋转后的重绘沿用现有位图回退，**不显示骨架、不淡入**。
2. **样式**：
   - 已有缓存版面（`peekPageLayout`）时，按真实 `visualLines` 的位置画极淡的圆角横条（墨色 4–6% 透明度），标题行按真实字高加粗；
   - 无版面时，按同文档上一页的分栏结构画通用占位（标题条 + 14–18 行，双栏则分两列）；
   - 静态，**无闪烁动画**，与“安静”的整体气质一致。纯 CSS 绝对定位，`contain: strict`。
3. **淡入**：首次绘制完成后画布以 `--dur-2` 淡入、骨架同时淡出；减少动效时直接切换。夜间与暗纸模式下骨架颜色取纸张对比色。

### 2.8 图标与按压规范（`src/styles/app.css`、`src/components/layout/controls.tsx`）

**现状**：全局 `svg { stroke-width: 1.75 }` 已统一；`.icon-button svg` 为 16px，但另有零散的 `size={18}`、`size={14}`；`Sparkles` 同时表示 AI 译文（`TranslationCard.tsx:48`）与区域识别（`AnnotationTools.tsx:18`、`AnnotationPopover.tsx:138`、`AnnotationsPanel.tsx:220`）。

1. **尺寸令牌**：`--icon-sm: 14px`、`--icon-md: 16px`、`--icon-lg: 20px`；清除组件中的 `size={…}` 字面量，改为类名。
2. **按压反馈**：`.icon-button`、`.button`、`.text-button` 统一 `:active { scale: .96 }`，过渡 `var(--dur-1) var(--ease-spring)`；`:focus-visible` 焦点环样式统一为一套。
3. **语义去重**：区域识别改用 `ScanText`；`Sparkles` 只保留给 AI 生成的内容。
4. **复制成功反馈**：所有“复制”按钮（译文卡、研读回答、§2.2 引用、区域识别结果）共用一个 `CopyButton`：成功后图标以 `--dur-2` 交叉淡变为对勾，1.2 秒后恢复，同时通过 `aria-live` 播报“已复制”。
5. 更完整的自有图标集与状态变形图标属于下一阶段（见 brainstorm C1、C3），本阶段只建立规范。

### 2.9 设置与收口

1. **偏好类型（`src/types/pdf.ts`）**：
   ```ts
   export interface PaperReadingPreferences {
     inferOutline: boolean;                 // 默认 true
     cleanCopy: boolean;                    // 默认 true
     quoteFormat: 'plain' | 'markdown';     // 默认 'plain'
     columnPaging: boolean;                 // 默认 true
   }
   // AmbiencePreferences 新增：paper?: PaperReadingPreferences
   // ReaderPreferences 新增：keepFigureColors?: 'off' | 'images' | 'images-and-charts'（默认 'images'）、trimMargins?: boolean（默认 false）
   ```
   全部可选，缺省由 `sanitizeAmbience` / 偏好清洗填充默认值；需验证 v0.5.0 的清洗逻辑对未知字段是忽略而非整体拒绝，并补一条“旧版本读取新偏好”的回归测试。
2. **设置面板**：`AmbienceSettingsPanel` 新增「论文阅读」分组（自动目录、干净复制、引用格式、按栏翻屏）；保留图片原色在「阅读主题」菜单夜间纸张下；裁边在缩放菜单中。
3. **收口**：版本号 `0.6.0`；`README` 新增 “New in v0.6 — papers, read comfortably” 小节；快捷键速查表加入「适配栏宽」；`resolutions/15-phase15-resolution.md` 记录偏差、测试数与构建产物体积。

---

## 3. 验收标准

1. 一篇没有书签的双栏 arXiv 论文打开后 5 秒内（空闲时）出现自动目录，覆盖其全部一级编号章节；章节卡与进度条章节刻度随之出现；改名、删除自动目录项后刷新仍保留。
2. 从双栏论文中跨两段、跨页选中并复制：粘贴结果没有行内硬换行、断词已合并、`state-of-the-art` 保留连字符、段落间一个空行、无页眉页码；中文 PDF 复制结果没有多余空格。
3. 「复制为引用」在有页码标签的 PDF 中使用标签（如 `p. xii`）；两种格式输出与 §2.2 一致。
4. 夜间纸张下含照片与热力图的页面中，位图保持原色并轻微压暗；文字与线条图正常反色；滚动与缩放期间底层画布零额外重绘。
5. 375×812 移动视口中，双击双栏论文的左栏 → 左栏占满屏宽；连续点右侧热区按“左栏 → 右栏 → 下一页左栏”前进；再次双击恢复。桌面端菜单与快捷键同样可用。
6. 开启「裁掉页边空白」后，典型 LaTeX 论文在适配宽度下的缩放比提升 ≥ 15%，正文水平居中；关闭后恢复原缩放。
7. `src/` 中 `motion.css` 之外不再出现 `cubic-bezier(` 与非白名单的毫秒时长；`tokens.css` 之外不再出现主题颜色字面量，且令牌化前后截图无差异；所有接入清单中的浮层关闭时有退场动画，且退场期间翻页热区、`Esc`、空格平移的行为与关闭后一致。
8. 首次滚动到未绘制页面时看到骨架而非空白纸，绘制后平滑淡入；缩放后的重绘不出现骨架。
9. 「减少动效」开启时：无任何位移动画，退场立即完成，按栏翻屏瞬移。
10. `npm run typecheck`、`npm run test`、`npm run build` 全部零错误零警告；主入口 `< 500 kB`；中英文键集对齐。

## 4. 测试计划

- `tests/phase15InferOutline.test.ts`：以合成 `LayoutLine` 数组覆盖编号 / 字高 / 节名三类信号、页眉排除、题注排除、编号列表误判、序列校验、中文章节、置信门槛、算法版本失效与用户编辑保留。
- `tests/phase15CleanCopy.test.ts`：换行合并、连字符规则、CJK 无空格、段落边界（有缓存与启发式两条路径）、跨页页眉去除、数学行保留、引用格式与页码标签。
- `tests/phase15CopyEvent.test.tsx`：`copy` 事件仅在文本层内接管；侧栏与输入框不受影响；设置关闭时不接管。
- `tests/phase15FigureColors.test.tsx`：区域过滤与合并、仅夜间挂载、旋转坐标、可见范围挂载、底层画布绘制次数不变。
- `tests/phase15ColumnView.test.tsx`：双击命中栏判定、缩放与滚动目标计算、按栏翻屏序列、结构变化时退出、分屏窗口独立、减少动效瞬移。
- `tests/phase15ContentBox.test.ts`：抽样并集、离群值剔除、奇偶页、`fitScale` 新参数。
- `tests/phase15MotionTokens.test.ts`：CSS 与 TS 令牌一致；动效与颜色的硬编码守门扫描及白名单。
- `tests/phase15Presence.test.tsx`：退场状态、`inert` 与焦点立即归还、超时兜底、减少动效立即卸载、`overlayQuery` 排除退场元素。
- `tests/phase15PageSkeleton.test.tsx`：显示条件、真实版面与通用占位两种形态、缩放重绘不显示骨架。
- 更新现有：`shortcuts.test.tsx`（新快捷键与速查表）、`phase5I18n.test.tsx`（键集对齐）、`phase7Ui.test.tsx`（版本号 `0.6.0`）、`phase14TouchAndAutoScroll.test.tsx`（双击与热区在非分栏页行为不变）。

**真实文档人工验收**：在本机准备约 10 份真实 PDF（单栏 / 双栏 LaTeX 论文、带书签与不带书签各半、中文论文、学位论文、扫描件、含照片的综述），逐项走一遍验收标准并在签收记录中列出结果。这些 PDF 不入库。

## 5. 风险与对策

| 风险 | 对策 |
| --- | --- |
| 自动目录误把正文编号列表或公式识别为章节 | 序列校验 + 置信门槛 + 明确标注“自动识别”，并允许改名 / 删除 / 整体隐藏 |
| 接管 `copy` 事件破坏用户预期 | 只在 PDF 文本层内接管；提供「复制原始文本」；设置可关闭 |
| 保留原色的像素拷贝与底层画布不同步 | 绑定到页面画布的“绘制完成”回调；缩放中整体随底层缩放，完成后再刷新 |
| 按栏翻屏在复杂版面（跨栏图表、三栏）出错 | 只在栏宽缩放状态下生效；分栏结构变化即退出；三栏及以上暂不支持栏宽缩放 |
| 退场期间的 DOM 残留影响现有判断 | `overlayQuery.ts` 集中排除 `closing`，配合 `inert`；专项测试覆盖热区、`Esc`、平移 |
| 令牌迁移导致细微视觉回归 | PR A 单独合入，迁移前后逐个浮层截图对比（桌面与移动、浅色与夜间） |
| `@starting-style` / `linear()` 浏览器支持不一 | 均为渐进增强：不支持时退化为直接显示 / 关闭或普通减速曲线 |

## 6. 非目标

- 改变任何颜色、字号、圆角与布局（属于 `plans/16-phase16-visual-redesign.md`）。
- 命令面板、顶栏重组、自有图标集、状态变形图标、应用标志（并入 Phase 16 界面焕新）；共享元素过渡（brainstorm 第三批）。
- 图表画廊、缩写回溯、参考文献增强、速读模式、论文速览卡（第三批）。
- 缩略图的保留原色、三栏及以上版面的按栏阅读。
- 任何网络请求、任何音效。
