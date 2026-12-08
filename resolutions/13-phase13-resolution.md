# Phase 13 实现思路与架构审查记录（v0.5-c）

## 1. 设计思路与实现摘要

Phase 13 按 [Phase 13 计划](../plans/13-phase13-peek-and-spatial-navigation.md) 交付“原位预览与空间导航”：链接目标精确定位、悬停/长按/键盘触发的原位预览卡片与固定预览、无链接文档的文本引用识别（P1）、带轨迹指示与返回标记的空间感知跳转，以及阅读窗格右缘的边栏标记地图。贯穿始终的约束：

- 跳转过渡、轨迹、返回标记与标记地图均为纯 `transform` / `opacity` 覆盖层，**零 `PdfPage` Canvas 重绘**（集成测试断言过渡期间第 1 页画布不重绘）；
- 预览渲染使用**独立 LRU**，以最低优先级排队，绝不驱逐可见页位图；
- `PeekCard`、`peekRender`、`referenceIndex` 均为懒加载分包，主入口 `< 500 kB` 且零 Vite 警告；
- 不新增全局快捷键；不改动 `android-port/` 与 `.gitignore`；不重新引入 Phase 12 已移除的环境白噪音。

### 1.1 整体架构

1. **链接目标精确定位 (`src/core/pdf/outline.ts`, `src/core/pdf/links.ts`)**：
   - 新增 `DestinationTarget { pageNumber; top?; left? }` 与 `resolveDestinationTarget(doc, dest)`：按 `XYZ`（含 `null` 坐标）、`FitH`、`FitBH`、`FitR`、`Fit` 取点，以 `page.view`（缺失时回退 `viewport.viewBox`）扣除页面原点偏移后归一化为未旋转页的左上原点坐标并钳制到 `0–1`；仅在目的地带坐标时才调用 `getPage`；
   - `resolveDestination` 与之共享 `resolveExplicit` 辅助函数，仍只返回页码且**从不加载页面**，目录解析性能不变；
   - 内部链接仅在有坐标时附带 `target`；`linkTargetRect(target)` 转为零高矩形交给现有 `goToPage(page, rect)` 定位逻辑。
2. **预览渲染 (`src/core/pdf/peekRender.ts`, `src/core/pdf/pageRenderCache.ts`)**：
   - `peekCrop` / `peekCropFor`：窗口高度 = `1 / (卡片宽高比 × 页面高宽比)`，自目标上方 `PEEK_LEAD = 8%` 起截取并贴边收拢；无 `top` 时截取页面上部；同页且位于下部 `25%` 的目标（脚注）只截取自 `top − 1.5%` 至页底的条带；
   - 图注位于图下方：由文本引用识别出的 `Figure` 目标带 `captionBelow` 标记，窗口改为在图注下方 `CAPTION_TAIL = 4%` 处收尾，使图本身完整可见（表格图注通常在上方，保持默认），且不被误判为脚注；
   - `displayTarget` 处理页面自身 `/Rotate` 90/180/270°；
   - `PageRenderCache.peekBitmap` 只读查询目标页已缓存的最宽位图（不改变 LRU 顺序），宽度 ≥ 目标的 0.75× 时直接裁剪复用；否则经 `PdfRenderScheduler` 以 `PEEK_RENDER_PRIORITY = 100`（可见页为 0–10）单独渲染，像素上限 `MAX_CANVAS_PIXELS / 8`，可被 `AbortSignal` 取消；
   - 结果存入独立的 `PeekBitmapCache`（8 条 / 48 MB）。
3. **预览状态 (`src/store/usePeekStore.ts`)**：`useSyncExternalStore` 外部存储，`hover` 与 `pinned[]` 分离；同一主体重复 `showPeek` 保持原 id 不闪烁；`schedulePeekClose` 200ms 延迟关闭、`keepPeek` 取消；`pinPeek` 每窗口最多 3 个、超出替换最早一个、仅内部链接可固定；宽度钳制 `240–640px`；`retainPeeksFor(windowId, docInstance)` 在切换文档/标签时清空，卸载时 `clearPeeks`，不持久化。
4. **触发与卡片 UI (`LinkLayer.tsx`, `PeekHost.tsx`, `PeekCard.tsx`, `peek.css`)**：
   - 鼠标悬停 350ms；触屏长按 450ms（8px 抖动容差，触发后抑制随后的 click 与 contextmenu，并 `navigator.vibrate(10)`）；短按保持直接跳转；键盘仅在 `:focus-visible` 时 350ms 后显示并设置 `aria-describedby`；`Esc` 关闭、`P` 固定、卡片内 `Enter` 跳转；启用预览时移除链接 `title` 以免与卡片重叠；
   - `PeekHost` 以 `React.lazy` 加载 `PeekCard`，首次渲染链接层即 `preloadPeekCard()`；卡片挂载到 `.app-shell` 门户以继承主题变量；
   - 悬停卡片（`role="dialog"`）：头部「标签 · 第 N 页」+ `sectionAt` 章节名 + 跳转/固定；定位优先在链接下方，放不下时置于上方——**先按估算高度定位，挂载后按实测高度校正**，保证置于上方时不遮挡链接；窄屏（`< 600px` 或 `compactTouchUi`）改为视口宽 92% 的底部卡片；点击卡片外、滚动或 `Esc` 关闭；
   - 外部链接卡片（`role="tooltip"`）只显示域名与完整 URL，不渲染页面；
   - 固定卡片：按标题栏拖动、右下角缩放（松手后才按新宽度重渲染，拖动中由 CSS 缩放），预览区渲染整页并滚动到与悬停卡片相同的窗口；
   - 纸色骨架屏保持与目标页宽高比一致；`peek-in` 动画使用 `--motion-fast` + 4px 位移；sepia / night / dim 纸面应用与正文一致的 CSS 滤镜。
5. **文本引用识别 (`src/core/pdf/referenceIndex.ts`, `src/components/viewer/textReferences.ts`)**：
   - `parseCaption` 匹配行首中英文图表/算法/公式标题（罗马数字仅用于表格）；同一标签多次出现时仅保留唯一一处字号 `< 0.97 ×` 正文中位数的候选，否则放弃该标签；
   - 参考文献：最后一个 `References|Bibliography|参考文献` 标题之后的行首 `[n]` 或 `n.` 条目，整段只接受一种编号风格，重复编号放弃；
   - `findTextReferences` 识别 `Figure/Fig./Table/Alg./Eq./图/表` 与 `[n]`、`[a–b]`、`[a, b]`，`3a` 回退至 `3`；
   - 索引以 `requestIdleCallback` 分片（单片 ≤ 8ms）渐进构建，复用 `peekPageLayout` 已缓存的 `visualLines`，最多保留 3 个文档索引（淘汰者被中止）；索引为空时整体不挂载；
   - 命中区为文本层之上 `pointer-events: none` 的透明 `.text-reference` 方块，由页面 `pointermove` 命中测试驱动，不改变文本层文字与选择行为；与链接热区重叠时让位于链接。
6. **空间感知跳转 (`PdfViewer.tsx`, `JourneyRail.tsx`, `scrollActivity.ts`, `usePageWarmup.ts`)**：
   - 起止距离 `> FLY_MIN_PAGE_DISTANCE = 2` 页且行为为 `smooth`、支持 WAAPI 时启用过渡，否则保持原有平滑/瞬时滚动；
   - 编排：`.page-stack` 以视口中心为 `transform-origin`，0–100ms `scale(0.985)` + `opacity 0.6` → 100ms `beginProgrammaticScroll('instant')` 瞬时到位 → 160ms 恢复，总时长 260ms（≤ 320ms）；
   - `markPaneJumping(paneId, durationMs)` / `isPaneJumping` / `isAnyPaneJumping` 与 `markPaneZooming` 同模式，`usePageWarmup` 在跳转期间暂停预热；新的跳转、缩放或布局变化会 `cancelFlight()` 中止进行中的过渡；搜索匹配的就绪回调在离场阶段推迟；
   - `JourneyRail`：3px 轨道，圆点 260ms 由出发比例滑至目标比例，600ms 淡出；
   - 返回标记 `.jump-origin-marker`（「↩ 返回」）在出发位置左侧页边距显示，点击 = 聚焦窗格 + `goBack`；到达出发页或 2 分钟未用时消失，新的远跳替换旧标记；由历史前进/后退引起的跳转不放置标记；
   - 精确返回：`HistoryEntry.anchor?: { y }`，`pushHistory` 记录出发阅读线位置，`stepHistory` 在离开同页条目时更新其锚点，`NavigationState` 新增 `anchorY` / `fromHistory`，返回时按阅读线（视口 38%）精确恢复。
7. **边栏标记地图 (`src/core/pdf/marginMarks.ts`, `MarginMap.tsx`, `src/styles/navigation.css`)**：
   - `layoutMarginMarks` 按类型（批注再按颜色）分组，相距 `< 3px` 合并计数，超过 400 个节点时成倍放宽间距直至达标；渲染顺序 section → search → annotation → bookmark → current；
   - 文档纵向偏移来自 `PdfViewer` 现有 `metrics.byPage`（单/双页、缩放、旋转后高度），页内位置使用批注首个矩形中心、搜索命中页中部；
   - 8px 轨道位于零高 sticky 锚点 `.pane-rail-anchor` 内，仅标记点 `pointer-events: auto`，不妨碍原生滚动条；视口区块在 rAF 中直接写 `transform`，滚动零 React 渲染；
   - 批注/书签数据只读订阅（书签由活动文档存储或 `BookmarkRibbon` 的分屏懒加载提供，地图自身不触发 IndexedDB 读取）；
   - 触屏仅在滚动期间及停止后 1.5s 内显示；每个窗口独立一条轨道；点击标记走搜索选中或 `goToPage(page, rect)`，远距时自动套用 §6 空间跳转。
8. **偏好、i18n 与快捷键**：`AmbiencePreferences` 新增 `marginMap?: boolean` 与 `peek?: { enabled; textReferences }`（默认全部开启），`sanitizeAmbience` 逐字段清洗，旧快照零迁移；`AmbienceSettingsPanel` 新增「链接与导航」分组（关闭预览时「识别文本引用」禁用）；`peek.*` / `journey.*` / `marginMap.*` 等新文案中英文 100% 对齐；快捷键速查新增「预览卡片」分组（`Enter` / `P` / `Esc`），无新增全局快捷键。

### 1.2 实现过程中发现并修正的问题

1. **重复可访问名称**：标记地图最初以 `<button>` 呈现，与目录、书签、搜索面板中的同名按钮冲突，导致既有 Phase 9–11 测试的 `getByRole` 命中多个元素。改为 `<span>` 标记 + 整条轨道 `aria-hidden`（其内容均可在对应面板中无障碍访问，数百个标记也会淹没读屏导航）。
2. **额外的 `getTextContent` 开销**：文档打开即构建引用索引会为每页多跑一次文本提取，破坏 Phase 7 / Phase 12 的提取次数断言。改为**首次鼠标在页面上移动时**才懒加载 `textReferences` 分包并开始索引，且复用 `peekPageLayout` 已缓存的行，不再单独提取。
3. **假定时器下的 IndexedDB 挂起**：`MarginMap` 曾调用 `bookmarkStore.ensureDocument`，在 `pageRenderCacheAndWarmup` 的假定时器测试中触发 IndexedDB 请求导致后续用例超时。改为被动只读订阅。
4. **真实 PDF 人工检查中发现**（`Attention Is All You Need`，LaTeX + hyperref，95 个内部链接）：
   - 卡片置于链接上方时按 `正文 + 标题栏` 估算高度，遗漏底部按键提示行，卡片下沿覆盖链接约 20px → 改为挂载后按实测高度重新定位；
   - 文本引用 `Figure 1` 的预览从图注开始截取，图本身被裁掉 → 新增 `captionBelow` 收尾逻辑（见 §1.1-2），固定卡片的初始滚动位置与悬停窗口保持一致；新增回归测试。

---

## 2. 与计划的偏差说明

| 计划 | 实际 | 原因 |
| --- | --- | --- |
| 跳转后在出发位置左侧页边距渲染 `.jump-origin-marker` | 改为渲染于视口粘性锚点 `.pane-rail-anchor` 左下角，显示「返回第 N 页」 | 远距跳转（> 2 页）后出发页已滚出屏外，挂在出发页 DOM 内会导致按钮不可见、无法点击；移入视口粘性锚点后读者在目的地可一键返回 |
| `resolveDestination` 作为 `resolveDestinationTarget` 的薄封装 | 两者共享 `resolveExplicit`，`resolveDestination` 仍只解析页码 | 薄封装会让目录解析为每个条目 `getPage`，大目录文档打开变慢；返回值与旧行为完全一致 |
| 文本引用索引在文档打开后空闲时段渐进构建 | 首次鼠标在页面上移动时才加载分包并开始空闲分片索引 | 避免从不悬停的读者（含全部触屏用户）承担额外文本提取；同时保持既有提取次数基线 |
| 文本引用支持全部预览触发方式 | 仅桌面鼠标悬停；触屏长按与键盘聚焦只作用于真实链接 | 透明命中区不可聚焦，触屏长按已用于选词；为文本层增加可聚焦元素会破坏文本选择与读屏顺序 |
| 预览定位复用 `src/utils/positioning.ts` | `PeekCard` 内的 `placeHoverCard` | 现有 `positionPopover` 优先放在锚点上方，计划要求优先下方；另需在挂载后按实测高度校正 |
| 固定卡片滚动时按需扩大裁剪区并重新渲染 | 固定后直接渲染整页（受 `MAX_CANVAS_PIXELS / 8` 约束），滚动到目标窗口；仅在缩放结束后按新宽度重渲染 | 单页整页位图在像素上限内，比滚动中增量渲染更简单且无闪烁 |
| 边栏标记地图标记可悬停提示、可点击 | 保留 `title` 提示与点击跳转，但整条轨道 `aria-hidden` | 见 §1.2-1 |
| 预览卡片随阅读窗格渲染 | 以门户挂载到 `.app-shell` | 卡片需越出窗格裁剪区，同时继承主题 CSS 变量 |
| 版本号升级 | 保持 `0.4.0` | 按 Phase 12 约定于 Phase 14 统一升至 `0.5.0` |

---

## 3. 独立复审整改记录与最终签收状态

### 3.1 独立审查发现与整改（均由 Codex CLI 落地并复验）

1. **P0 · 返回胶囊离屏不可达**：`.jump-origin-marker` 原先挂在出发页 `PdfPage` 内部，远跳后滚出视口外无法点击。已迁入 `PdfViewer` 的视口粘性容器 `.pane-rail-anchor`（左下边距显示「返回第 {page} 页」/「Back · p. {page}」），移除 `PdfPage` 冗余属性，新增离屏视口与可见性断言测试。
2. **P1 · 引用索引字号量纲混用、附录撞号与中文编号漏匹配**：`linesFromTextItems` 现统一按 `pageHeight` 归一化 `fontSize`（与 `extractParagraphs.ts` 的 `visualLines[].fontHeight` 同量纲）；`cachedLines` 保留独立的 `[n]` 条目不被 `noise` 误滤；参考文献扫描遇 `Appendix / Appendices / Supplementary / Acknowledgments / 附录 / 致谢` 标题即止步；`ZH_REFERENCE` 对齐 `ZH_CAPTION` 支持 `S` 前缀、连字符（`图 3-2`）与全角小数点（`公式 2．3`）。
3. **P1 · 悬停卡片快捷键 `P` / `Enter` 生效范围**：`InternalHoverCard` 在挂载期间监听 `window` `keydown`（避开输入控件与其他按钮/链接的原生激活），鼠标悬停链接与文本引用时无需先聚焦卡片即可直接 `P` 固定、`Enter` 跳转；移除 `usePeekStore` / `LinkLayer` 中重复的 `P` 键转发路径。
4. **P1 · 分屏非活动窗格跳转/返回竞态**：`readerState.ts` 新增 `resolveNavigationWindow`，`goToPage` / `goBack` / `goForward` / `selectMatch` 与对应 reducer action 支持按显式 `windowId` 读取目标窗格锚点、清理视口与步进历史，并在 `App.tsx` / `TopBar.tsx` 包装点击回调避免事件对象误传；新增双窗格非活动窗格跳转与返回集成测试。
5. **P1 · 边栏标记地图批注旋转适配**：`MarginMap` 接收 `rotation`，批注圆点按 `denormalizeRect(rect, effectiveRotation)` 换算纵向比例，新增 90°/180° 及页面自带 `/Rotate` 组合旋转测试。
6. **P2 · 生命周期、体验与健壮性收口**：
   - `PageRenderCache` 新增 `onDocumentCleared` 轻量回调，`peekRender.ts` 与 `referenceIndex.ts` 在懒加载后按需订阅，文档关闭时同步清理 `peekBitmapCache` 并中止后台索引，主包零回流；
   - `PageTextLayer` 仅在 `activeTool === 'select'` 时激活文本引用预览；`textReferences.ts` 悬停即调用 `preloadPeekCard()`；
   - `usePeekStore.showPeek` 与 `LinkLayer` 在同目标不同锚点间移动时原地更新 `anchor` 并保持 `id` 不闪烁；
   - `.pdf-link-hotspot` 补充 `user-select: none` 与 `-webkit-touch-callout: none`；`renderPeekPage` 校验正宽度并在渲染后晚中止时释放画布；`ExternalCard` 补齐挂载后实测高度重定位。
7. **中文界面文案润色与去句尾句号**：全量优化 `src/i18n/zh-CN.ts` 生硬译文并移除全部句尾中文句号（`。`），`WelcomeScreen.tsx` 在 `zh-CN` 下隐藏英文装饰圆点 `.`，`tests/phase5I18n.test.tsx` 新增防回归断言确保中文词典无句尾 `。`。
8. **提交范围备注**：初次提交 `8daf704` 一并带入了 Phase 12 阅读台灯的公式/算法/分栏启发式增强（`extractParagraphs.ts`、`lampTarget.ts` 及对应单测），已随全量回归通过；后续 Phase 14 建议严格保持单阶段单一职责提交。

### 3.2 真实浏览器实机验收与二轮整改（Google Chrome 158，4 份真实 PDF）

使用本机真实 Google Chrome 158 + Vite 生产构建预览，覆盖 4 份真实 PDF（LaTeX 含 hyperref 论文 `1706.03762v7.pdf`、无链接 `NIPS-2012`、双栏英文论文 `Panoramic Video...pdf`、86 页 Word 导出中文毕业论文 `基于音频信息的视觉显著物体检测设计与实现.pdf`），以及桌面端（1440×900）、分屏、深色夜间反色与移动端触控（390×844）场景，捕获并修复了以下 5 项实机问题（均由 Codex CLI 落地并补齐回归测试）：

1. **P1 · Word 导出中文 PDF 图注切碎与跨 `<span>` 引用漏匹配**：`linesFromTextItems` 改为将纯空白文本项作为非推进空格提示（`pendingSpace`），避免 Word 60–125 pt 虚假空格宽度触发 `backwards` 断行；`textReferences.ts` 重构为按视觉行合并相邻 `textDivs`（支持旋转文本层与 `TreeWalker` 遍历），跳过纯空白 span 采集精确跨节点 `Range` 矩形，实机确认 86 页中文论文 `图 3.4` 精准命中且不膨胀。
2. **P1 · 顶栏按钮持焦点时鼠标悬停按 `Enter` 失效/误触**：`InternalHoverCard` 改在捕获阶段监听 `keydown`，当 `hover.trigger !== 'focus'` 且焦点不在卡片自身按钮或输入控件上时，`Enter` 优先跳转预览目标而不误触外围工具栏按钮；实机确认点击「放大」后悬停 `[13]` 按 `Enter` 准确跳转第 11 页且缩放保持不变。
3. **P2 · 返回胶囊对比度与移动端去重**：`.jump-origin-marker` 提升至 `opacity: .92`、`95%` 背景 + `backdrop-filter: blur(8px)`，正文上清晰可读；`compactTouchUi` 下复用移动端既有的 `.mobile-history-back`，避免 390px 窄屏同时出现两个返回浮钮。
4. **P2 · 手动滚回出发页自动清除返回胶囊**：`PdfViewer` 监听 `currentPage`（且飞行结束后同步校核），手动滚回 `jumpOrigin.page` 时自动移除胶囊，同时为 `.pane-rail-anchor` 内 `<JourneyRail>` 与 `.jump-origin-marker` 分配不同前缀 React `key`，消除控制台重复 key 告警。
5. **P2 · 大文档预渲染期间指针激活自动补挂**：`PdfViewer` 在 `.reader-scroll` 上监听首次非触控 `pointermove` 并记入 `pointerActivatedDocs`（随 `pageRenderCache.onDocumentCleared` 清理），实机确认在 6.3 MB 双栏论文 `blocking: true`、`spans: 0` 时仅移动一次鼠标，文本层就绪后即自动挂接 `.text-reference` 无需二次晃动。

### 3.3 自动化验证结果（终验）

- `npm run typecheck`（`tsc --noEmit`）：零错误；中英文 i18n 键 100% 编译期对齐。
- `npm run test`：**59 个测试文件、706 项测试全部通过**（较初版 681 项新增 25 项回归测试，stderr 零 React 重复 key 告警）。
- `npm run build`：零错误、零体积警告，构建约 **318 ms**。最终产物体积：
  - 主入口 `index-*.js`：**`156.54 kB`（gzip `51.71 kB`）**（远低于 500 kB 上限）
  - 主样式 `index-*.css`：**`105.19 kB`（gzip `24.51 kB`）**
  - 独立懒加载分块：`PeekCard-*.js` **`13.38 kB`** + `PeekCard-*.css` **`3.67 kB`**（含 `peekRender`），`textReferences-*.js` **`9.56 kB`**（含 `referenceIndex`）；静态导入图验证主入口与 `PdfViewer` 均未急切引入预览渲染器与引用索引。
- `git diff --check`：通过；`android-port/` 未改动，零侵入边界保持完好。
- **实机全流程零报错**：真实 Chrome 158 全套场景控制台 0 error / 0 warning / 0 uncaught exception；剩余 v0.5 发布前烟雾项仅保留 1000+ 页超大文档实机滚动帧率、真机触屏长按震动及 Phase 14 统一配图。

**最终签收状态**：**架构复验与实机验收双通过（APPROVED）**，全部改动位于当前工作区待提交（提交前注意不要纳入未追踪的 `.claude/` 目录）。
