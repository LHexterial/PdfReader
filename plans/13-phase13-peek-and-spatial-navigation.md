# Phase 13 实施计划（v0.5-c）：链接/引用原位预览、空间感知跳转与边栏标记地图

## 1. 阶段目标

学术论文与技术书籍读者最频繁、也最打断心流的动作，是**为了看一眼引用、图表或脚注而跳走，再费力跳回来**。Phase 6 已提供内部链接、跳转历史（`Alt + ← / →`）与书签，Phase 13 在此基础上让读者**“不离开当前段落就能看见目的地”**，并在必须跳转时保留清晰的空间感。全部能力复用既有的链接层、`PageRenderCache` 位图缓存与导航历史，继续严守零可见 `PdfPage` Canvas 重绘、主入口 `< 500 kB` 零 Vite 体积警告与 100% 中英双语界面标准：

1. **原位预览（Peek）——本系列的标志性功能**：
   - 悬停（桌面）或长按（触屏）PDF 内部链接、引用编号 `[12]`、“Figure 3 / 图 3”、脚注标记时，浮现目标位置的局部页面预览卡片；
   - 卡片可一键跳转、可固定（Pin）为可拖动的小浮窗（最多 3 个），方便边读正文边对照图表；
   - 对于未内嵌链接注释的 PDF，按文本模式识别图表标题与参考文献条目，提供同样的预览能力（P1，可单独发布）。
2. **空间感知跳转（Fly-to）**：
   - 跨页较远的跳转不再“瞬移”：以极短的缩出 → 移动 → 缩入过渡，并在右侧轨道上显示从出发位置到目的地的移动轨迹；
   - 在出发位置留下“返回”幽灵标记，点击即沿原路返回（等价于 `Alt + ←`），且返回时恢复精确的页内位置。
3. **边栏标记地图（Margin Map）**：
   - 在阅读区右侧滚动条位置叠加一条细窄的标记轨道，以颜色点/刻度标出批注、书签、搜索命中与章节边界，一眼看清整本文档的“笔记地形”，点击即达。

**实现与分工**：本阶段由贡献者手工编码实现，建议拆分为 §2.1+§2.2（链接预览，P0）、§2.3（文本引用识别，P1）、§2.4（空间跳转）、§2.5（标记地图）四个独立 PR；架构师负责审查并在 `resolutions/13-phase13-resolution.md` 签收。

**前置依赖**：Phase 11 §2.1（`motion.ts`）与 §2.4（`outlineSections.ts`，供标记地图绘制章节边界）。

---

## 2. 核心模块与接口规格

### 2.1 链接目标精确定位 (`src/core/pdf/outline.ts`、`src/core/pdf/links.ts`)

1. **`resolveDestinationTarget`（`outline.ts`）**：
   ```ts
   export interface DestinationTarget {
     pageNumber: number;
     /** 目标在页内的归一化纵向位置（0 = 页顶），仅 XYZ / FitH / FitBH / FitR 目的地可得。 */
     top?: number;
     left?: number;
   }
   export async function resolveDestinationTarget(doc: PDFDocumentProxy, dest: unknown): Promise<DestinationTarget | null>;
   ```
   - 解析显式目的地数组 `[ref, { name }, ...args]`：`XYZ left top zoom`、`FitH top`、`FitBH top`、`FitR left bottom right top`，将 PDF 用户空间坐标按页面 `viewBox` 换算为归一化坐标（与 `annotationCoords.ts` 同一换算约定，处理页面原点偏移）；`Fit` / `FitB` / `FitV` 仅返回页码；
   - 现有 `resolveDestination` 保留为 `resolveDestinationTarget(...).then(t => t?.pageNumber ?? null)` 的薄封装，既有调用方零改动。
2. **`PdfPageLink` 扩展（`links.ts`）**：内部链接新增可选 `target?: DestinationTarget`；`LinkLayer` 点击跳转时若有 `top` 则精确定位到该位置（`go` action 现有的 `rect` 参数可承载），而非仅页首——这本身就是一项独立的体验改进。

### 2.2 原位预览卡片 (`src/components/viewer/PeekCard.tsx`、`src/core/pdf/peekRender.ts`、`src/store/usePeekStore.ts`)

1. **触发**：
   - 桌面（`pointer: fine`）：悬停内部链接 `350ms` 后显示；指针移入卡片保持显示，移出链接与卡片 `200ms` 后关闭；
   - 触屏：长按链接 `450ms` 显示（与既有长按选词手势互斥：长按点位命中链接矩形时优先预览，并给出触感反馈——见 Phase 14 §2.7），点按卡片外区域关闭；短按链接保持现有直接跳转行为；
   - 键盘：链接层元素可聚焦，聚焦 `350ms` 后显示预览并通过 `aria-describedby` 关联；`Enter` 跳转，`Esc` 关闭。
2. **渲染 `src/core/pdf/peekRender.ts`**：
   ```ts
   export interface PeekCrop { pageNumber: number; top: number; height: number } // 归一化
   export function peekCropFor(target: DestinationTarget, aspect: number): PeekCrop;
   export async function renderPeek(doc: PDFDocumentProxy, crop: PeekCrop, cssWidth: number, signal: AbortSignal): Promise<ImageBitmap | HTMLCanvasElement>;
   ```
   - `peekCropFor`：有 `top` 时以目标位置上方 `8%` 为起点截取与卡片宽高比一致的页面窗口（贴边时向内收拢）；无 `top` 时截取页面上部；
   - 优先命中 `PageRenderCache` 中目标页任一已缓存位图（按需裁剪缩放）；未命中时以 `PdfRenderScheduler` **最低优先级**单独渲染目标页至卡片所需分辨率（`cssWidth × dpr`，上限 `MAX_CANVAS_PIXELS / 8`），可被 `AbortSignal` 取消；
   - 预览位图存入**独立的小型 LRU**（8 条），**绝不挤占或驱逐可见页的位图缓存**；
   - 渲染期间显示与目标页宽高比一致的纸色骨架屏，避免卡片尺寸跳动。
3. **卡片 UI（`PeekCard.tsx`）**：
   - 默认 `360 × 240`（窄屏为视口宽度 `92%` 的底部卡片），使用 `src/utils/positioning.ts` 现有的视口防裁切定位，优先出现在链接下方；
   - 头部：页码「第 37 页」+ 若目标落在某目录章节内则显示章节名（`sectionAt`）；操作：「跳转」「固定」；
   - 若目标与链接位于同一页且在页面下部 `25%`（典型脚注），卡片仅显示该条带，高度自适应；
   - 卡片出现：`--motion-fast` 透明度 + `4px` 位移；暗色反色/调暗模式下预览应用与正文相同的 CSS 滤镜，保持视觉一致；
   - 外部链接悬停时不渲染页面，仅显示域名与完整 URL（已有 `sanitizeExternalUrl` 安全过滤），帮助识别可疑链接。
4. **固定预览（`usePeekStore.ts`）**：
   - 「固定」后卡片转为可拖动、可缩放（宽度 `240–640px`）的悬浮窗，按窗口（`windowId`）隔离，最多 3 个，超出时替换最早固定的一个；
   - 固定卡片支持在预览内滚动查看目标页上下文（滚动时按需扩大裁剪区并重新渲染）；
   - 关闭文档或切换标签页时清空；不持久化。

### 2.3 文本引用识别（P1）(`src/core/pdf/referenceIndex.ts`)

针对没有内嵌链接注释（常见于 Word 导出或扫描后 OCR 的 PDF）的文档：

1. **索引构建**（文档打开后在空闲时段渐进进行，使用 `paragraphCache` / 页面 `getTextContent`，单页处理 ≤ 8ms 分片）：
   - **图表标题**：匹配位于行首的 `Figure|Fig.|Table|Algorithm|Equation|图|表|算法|公式` + 编号（支持 `3`、`3.2`、`S1`、`(4)`）+ 标点，记录 `{ kind, label, pageNumber, top }`；同一标签多次出现时取“行首且字号略小于正文（caption 特征）”的那一次；
   - **参考文献**：在最后一个标题匹配 `References|Bibliography|参考文献` 的章节内，匹配行首 `[n]` 或 `n.` 编号条目；
2. **正文引用识别**：渲染文本层时，对 `Figure 3`、`Fig. 3a`、`Table 2`、`[12]`、`[3–5]`、`[3, 7]` 等模式包裹透明的 `.text-reference` 命中区域（不改变文本层文字与选择行为），命中索引时才可交互；
3. **准确性护栏**：索引条目数为 0 时整体关闭；无法唯一确定目标时不显示预览（宁缺毋滥）；用户可在 `AmbienceSettingsPanel` 中关闭「识别文本引用」。

### 2.4 空间感知跳转 (`src/components/viewer/PdfViewer.tsx`、`src/components/viewer/JourneyRail.tsx`、`src/store/navigationHistory.ts`)

1. **触发范围**：来自链接、目录、书签、搜索结果、生词/笔记原位回跳、`Alt + ← / →` 的跳转，且起止距离 `> 2` 页；同屏内或相邻页跳转保持现有平滑滚动。
2. **过渡编排**（总时长 ≤ `320ms`，全部作用于页面容器 `transform` / `opacity`，**不触发任何 Canvas 重绘**）：
   - `0–100ms`：页面容器 `scale(0.985)` + `opacity 0.6`；
   - `100ms`：瞬时滚动至目标（`instant`），并通过在 `scrollActivity.ts` 中新增的 `markPaneJumping(paneId, durationMs)` / `isPaneJumping(paneId)`（与既有 `markPaneZooming` 同一模式）暂停预热直至过渡结束，避免途经页被无谓渲染；
   - `100–260ms`：目标位置 `scale(0.985 → 1)` + `opacity → 1`；若目标页位图未就绪，保持纸色骨架而非空白闪烁；
   - 减少动效时退化为现有瞬时跳转。
3. **轨迹指示 `JourneyRail`**：过渡期间在窗口右缘显示 `3px` 宽竖向轨道，一个小圆点从“出发页比例位置”滑至“目标页比例位置”，随后 `600ms` 淡出——让读者感知“往后跳了大半本书”还是“只跳了几页”。
4. **返回标记**：
   - 跳转后在出发位置左侧页边距渲染 `.jump-origin-marker` 幽灵胶囊（「↩ 返回」，低透明度），点击等价于 `history-back`；
   - 返回后标记消失；`2` 分钟未使用或发生新的跳转时淡出；
   - **精确返回**：`HistoryEntry` 目前仅含 `page` 与可选 `rect`，扩展为可选 `anchor?: { y: number }`（归一化页内位置），`pushHistory` 记录出发位置的阅读线坐标，返回时精确恢复，而非回到出发页页首。

### 2.5 边栏标记地图 (`src/components/viewer/MarginMap.tsx`、`src/core/pdf/marginMarks.ts`)

1. **纯函数布局 `src/core/pdf/marginMarks.ts`**：
   ```ts
   export type MarginMarkKind = 'annotation' | 'bookmark' | 'search' | 'section' | 'current';
   export interface MarginMark { kind: MarginMarkKind; ratio: number /* 0–1 文档纵向位置 */; color?: string; target: { page: number; y?: number }; label: string }
   export function layoutMarginMarks(marks: MarginMark[], railHeightPx: number, minGapPx?: number): Array<MarginMark & { y: number; count: number }>;
   ```
   - 文档纵向位置由 `PdfViewer` 已有的页面布局偏移（单页 / 双页、缩放后高度）+ 页内归一化 `y` 计算，缩放与旋转变化后重新布局；
   - 相距 `< minGapPx`（默认 3px）的同类标记合并并记数，保证任意大文档下 DOM 节点 ≤ 400。
2. **视觉与交互**：
   - `8px` 宽轨道叠加在 `.reader-scroll` 右缘（不遮挡原生滚动条的拖动：轨道 `pointer-events` 仅在标记点上生效）；
   - 批注：对应高亮颜色的 `4px` 圆点；书签：强调色短横；搜索命中：琥珀色细刻度（`SearchMatch` 无矩形时按页中部定位）；章节边界：极淡的贯穿细线；当前视口：半透明区块；
   - 悬停标记显示提示（批注摘录前 60 字 / 书签标题 / 搜索片段），点击跳转（走 §2.4 空间跳转）；
   - 触屏 / `compactTouchUi`：仅在滚动活动期间及停止后 `1.5s` 内淡入显示，避免常驻占用窄屏空间；
   - 多窗口下每个窗口独立一条轨道。
3. **开关**：`AmbiencePreferences` 新增 `marginMap?: boolean`（默认开启）与 `peek?: { enabled: boolean; textReferences: boolean }`（默认开启 / 开启）。

### 2.6 i18n 与快捷键

- 所有新增文案 100% 写入 `src/i18n/en.ts` 与 `src/i18n/zh-CN.ts`（`peek.*`、`journey.*`、`marginMap.*`）；
- 不新增全局快捷键；预览卡片内 `Enter` 跳转、`P` 固定、`Esc` 关闭，并在快捷键速查弹窗中补充说明。

---

## 3. 验收标准

1. **类型检查与零警告构建**：
   - `npm run typecheck` 零错误；
   - `npm run build` 零错误，**主入口严格保持 `< 500 kB` 零 Vite 体积警告**：`PeekCard`、`peekRender`、`referenceIndex` 为懒加载分包，首次悬停链接时加载；
   - `src/i18n/en.ts` 与 `src/i18n/zh-CN.ts` 编译期 100% 键对齐。
2. **全量测试通过**：
   - 既有全部测试（含 Phase 11–12）继续全绿；
   - 新增 Phase 13 测试文件：
     - `tests/phase13LinkTargets.test.ts`：`resolveDestinationTarget` 覆盖 `XYZ`（含 `null` top）、`FitH`、`FitBH`、`FitR`、`Fit`、命名目的地与页面原点偏移；`resolveDestination` 向后兼容；`peekCropFor` 贴边收拢与脚注条带判定；`referenceIndex` 对图表标题、`[n]` 参考文献的识别与歧义时放弃；
     - `tests/phase13Peek.test.tsx`：悬停 350ms / 长按 450ms / 键盘聚焦触发；指针在链接与卡片间移动不闪烁关闭；短按仍直接跳转；固定卡片上限 3 个且按窗口隔离；预览渲染使用独立 LRU 且**不驱逐可见页位图**；外部链接仅显示 URL；
     - `tests/phase13SpatialNavigation.test.tsx`：距离 `> 2` 页触发过渡、相邻页不触发；过渡期间预热暂停且**可见页不重绘**；返回标记点击等价 `history-back` 并恢复 `anchor.y`；`layoutMarginMarks` 合并与节点上限；标记点击走空间跳转；
   - 减少动效模式下跳转退化为瞬时滚动的断言。
3. **体验验收（人工）**：
   - 在至少 3 篇真实学术 PDF（LaTeX 生成含 hyperref 链接 / Word 导出无链接 / 双栏 IEEE 格式）上验证预览目标位置准确；
   - 1000+ 页文档中标记地图布局计算 `< 8ms`，滚动无掉帧。
4. **文档与签收**：
   - `README.md`「v0.5 沉浸式阅读」小节补充原位预览、返回标记与标记地图说明（含配图建议）；
   - 架构师完成代码审查并出具 `resolutions/13-phase13-resolution.md` 签收。
