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
| `resolveDestination` 作为 `resolveDestinationTarget` 的薄封装 | 两者共享 `resolveExplicit`，`resolveDestination` 仍只解析页码 | 薄封装会让目录解析为每个条目 `getPage`，大目录文档打开变慢；返回值与旧行为完全一致 |
| 文本引用索引在文档打开后空闲时段渐进构建 | 首次鼠标在页面上移动时才加载分包并开始空闲分片索引 | 避免从不悬停的读者（含全部触屏用户）承担额外文本提取；同时保持既有提取次数基线 |
| 文本引用支持全部预览触发方式 | 仅桌面鼠标悬停；触屏长按与键盘聚焦只作用于真实链接 | 透明命中区不可聚焦，触屏长按已用于选词；为文本层增加可聚焦元素会破坏文本选择与读屏顺序 |
| 预览定位复用 `src/utils/positioning.ts` | `PeekCard` 内的 `placeHoverCard` | 现有 `positionPopover` 优先放在锚点上方，计划要求优先下方；另需在挂载后按实测高度校正 |
| 固定卡片滚动时按需扩大裁剪区并重新渲染 | 固定后直接渲染整页（受 `MAX_CANVAS_PIXELS / 8` 约束），滚动到目标窗口；仅在缩放结束后按新宽度重渲染 | 单页整页位图在像素上限内，比滚动中增量渲染更简单且无闪烁 |
| 边栏标记地图标记可悬停提示、可点击 | 保留 `title` 提示与点击跳转，但整条轨道 `aria-hidden` | 见 §1.2-1 |
| 预览卡片随阅读窗格渲染 | 以门户挂载到 `.app-shell` | 卡片需越出窗格裁剪区，同时继承主题 CSS 变量 |
| 版本号升级 | 保持 `0.4.0` | 按 Phase 12 约定于 Phase 14 统一升至 `0.5.0` |

---

## 3. 自动化验证与最终签收状态

- `npm run typecheck`（`tsc --noEmit`）：零错误；中英文 i18n 键编译期对齐。
- `npm run test`：**58 个测试文件、681 项测试全部通过**（Phase 12 签收时 55 个文件 / 608 项；Phase 13 开始前基线 631 项）。Phase 13 的三个新测试文件共 50 项：
  - `phase13LinkTargets` 24 项：`XYZ`（含 `null` top）、`FitH`、`FitBH`、`FitR`、`Fit`、命名目的地与页面原点偏移；`resolveDestination` 向后兼容；链接 `target` 与 `linkTargetRect`；`peekCrop` 贴边收拢、脚注条带与图注收尾；`displayTarget` 旋转映射；图表标题（含中文、罗马数字表号）、`[n]` / `n.` 参考文献与歧义放弃；`findTextReferences`；文本行分组；经 reducer 验证的历史锚点；`sanitizeAmbience` 新字段。
  - `phase13Peek` 13 项：悬停 350ms 与在链接/卡片间移动保持；快速划过不显示；长按 450ms 与短按直接跳转、移动取消；键盘聚焦 + `aria-describedby` / `P` / `Esc`；外部链接与关闭预览；固定上限 3 个且按窗口隔离；独立 LRU **不驱逐 `pageRenderCache`**；最低优先级排队；像素上限与中止；卡片 UI、外部链接卡片与懒加载宿主。
  - `phase13SpatialNavigation` 13 项：远跳的 WAAPI 关键帧、延迟瞬时滚动、跳转标记与**第 1 页零重绘**；返回胶囊调用 `goBack`；到达出发页清除标记与 2 分钟淡出；相邻跳转保持平滑滚动；减少动效退化为瞬时；`anchorY` 精确滚动位置；新跳转中止旧过渡；`layoutMarginMarks` 合并、400 节点上限与 **1200 页布局 `< 8ms`**；比例换算；轨道上搜索/章节标记点击；关闭开关与触屏显示时机。
- `npm run build`：零错误、零体积警告，构建约 **330 ms**。产物体积（对比 Phase 12 签收）：
  - 主入口 `index-*.js`：**`156.47 kB`（gzip `51.70 kB`）**（原 `150.57 kB`，+5.9 kB，远低于 500 kB 上限）
  - 主样式 `index-*.css`：**`105.07 kB`（gzip `24.47 kB`）**（原 `101.71 kB`，+3.4 kB，为 `navigation.css`）
  - 独立按需分块：`PeekCard-*.js` **`12.74 kB`** + `PeekCard-*.css` **`3.67 kB`**（含 `peekRender`），`textReferences-*.js` **`7.71 kB`**（含 `referenceIndex`）
- `git diff --check`：通过。
- **人工浏览器验证（已完成）**：在内置 Chromium 中打开 `Attention Is All You Need`（LaTeX + hyperref，15 页、95 个内部链接），确认引用 `[11]` 悬停预览准确落在第 11 页参考文献区；远距链接点击触发缩放过渡、轨迹圆点与第 1 页返回标记，工具栏后退返回并清除标记；标记地图显示 5 条章节边界与视口区块；正文 `Figure 1` 文本引用预览、固定、关闭正常；控制台零错误。无链接注释的 `DDPM.pdf`（代码截图型）正常打开，标记地图与视口区块正常。
- **人工验收待办（发布前烟雾检查）**：计划 §3-3 要求的另两类文档——Word 导出无链接的论文（文本引用识别准确率）与双栏 IEEE 格式论文（预览目标位置与图注收尾）；1000+ 页真实文档的滚动帧率；真实触屏设备上的长按预览与触感反馈、标记地图滚动显隐；暗色/夜间纸面下预览滤镜观感。README 已补充功能说明，计划中的“配图建议”留待 Phase 14 截图统一制作。

**最终签收状态**：**架构签收通过（APPROVED）**，附上述人工验收待办；变更尚未提交，待用户确认后与 Phase 13 代码一并提交。
