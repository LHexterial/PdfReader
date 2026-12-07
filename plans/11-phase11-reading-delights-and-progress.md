# Phase 11 实施计划（v0.5-a）：阅读微交互、续读定位与章节进度感知

## 1. 阶段目标

v0.4 已完成多端触控、云同步、多窗口分屏与 Firefox 级渲染流畅度。v0.5 系列（Phase 11–14）的主题是**沉浸式阅读体验**：在不增加界面噪音的前提下，让“读”这件事本身更顺手、更有温度。Phase 11 作为系列的地基，交付一批**小而精、低风险、可独立合入**的微交互，并建立后续阶段共用的动效与偏好基础设施，继续严守 Warm Editorial Studio 克制审美、零 `PdfPage` Canvas 重绘、主入口 `< 500 kB` 零 Vite 体积警告与 100% 中英双语界面标准：

1. **统一动效与氛围偏好基础设施**：
   - 新增 `src/utils/motion.ts` 统一判定“减少动态效果”（系统 `prefers-reduced-motion` + 用户偏好覆盖），并提供 View Transitions 安全封装；
   - 在 `ReaderPreferences` 中新增可选 `ambience` 偏好分组（随 `readerPreferences` 走既有备份/同步，旧快照零迁移），Phase 12–14 在同一分组内增量扩展；
   - 全部新动效统一使用 `150ms–320ms` 时长档位（沿用 Phase 0 的 150–200ms 规范，仅“落下/飞入”类允许 320ms）。
2. **阅读不中断**：
   - **屏幕常亮（Screen Wake Lock）**：阅读视图可见时保持屏幕常亮，长时间无操作自动释放以节省电量；
   - **“你曾读到这里”续读定位**：持久化精确到页内纵向位置的阅读锚点，重新打开文档时精确恢复并以一次柔和脉冲标出上次读到的那一行。
3. **章节感知**：
   - **章节标题卡**：滚动进入新的目录章节时，顶部短暂浮现章节标题后淡出，宛如纸质书的章首页；
   - **章节分段进度条与剩余时间**：将顶栏底部 2px 阅读进度条按顶层章节分段，并基于个人阅读速度估算“本章约剩 N 分钟”。
4. **反馈微动效**：
   - **墨水笔触高亮**：新建高亮像马克笔一样从左向右扫过，下划线/删除线自左向右“画”出；
   - **书签丝带**：按 `B` 收藏书签时页面右上角落下一条织物丝带，取消时收回；
   - **主题圆形扩散切换**：Paper / Sepia / Dark 切换以主题按钮为圆心扩散过渡；
   - **生词飞入生词本**：收藏生词时，词卡从选区飞向生词本入口，入口计数轻弹一次。

**实现与分工**：本阶段由贡献者手工编码实现，建议按 §2 的编号子特性**各自独立提交 / PR**（2.1 须最先合入）；架构师负责计划审查、代码/性能/无障碍审查与复测，并在 `resolutions/11-phase11-resolution.md` 签收。

**与 Phase 8 的关系**：Phase 8（FSRS 复习 / Auto-Gloss / 书架）规格已就绪但尚未实施，与本系列无硬依赖，可并行或先后推进；若 Phase 8 先合入，本阶段的 `ambience` 偏好与其 `VocabLearningProfile` 互不干扰。

---

## 2. 核心模块与接口规格

### 2.1 动效判定与氛围偏好基础设施 (`src/utils/motion.ts`、`src/types/pdf.ts`、`src/store/readerState.ts`、`src/styles/app.css`)

1. **`AmbiencePreferences` 领域模型 (`src/types/pdf.ts`)**：
   ```ts
   export type MotionPreference = 'system' | 'reduced' | 'full';

   export interface AmbiencePreferences {
     /** 'system' 跟随 prefers-reduced-motion；'reduced' 强制关闭位移类动效。 */
     motion: MotionPreference;
     /** 墨水高亮、丝带、生词飞入、章节标题卡等“点缀型”微动效总开关。 */
     delights: boolean;
     /** 阅读视图可见时保持屏幕常亮。 */
     keepAwake: boolean;
     /** 章节标题卡显示的最大目录深度（1 = 仅顶层章节，0 = 关闭）。 */
     chapterCardDepth: 0 | 1 | 2;
     /** 进度条分段与“本章剩余时间”提示。 */
     sectionProgress: boolean;
   }
   ```
   - `ReaderPreferences` 新增可选字段 `ambience?: AmbiencePreferences`；
   - `src/store/readerState.ts` 新增 `DEFAULT_AMBIENCE`（`motion: 'system'`、`delights: true`、`keepAwake: true`、`chapterCardDepth: 1`、`sectionProgress: true`）及 `resolveAmbience(preferences)`：缺失字段逐项回落默认值（与 `resolveDarkPaperMode` 同一模式），**旧备份 / 旧同步快照零迁移**；
   - `src/core/storage/db.ts` 的偏好校验对 `ambience` 做逐字段类型与枚举校验，非法值丢弃回落默认。
2. **`src/utils/motion.ts`**：
   ```ts
   export function prefersReducedMotion(preference?: MotionPreference): boolean;
   export function subscribeReducedMotion(listener: () => void): () => void; // 供 useSyncExternalStore
   export function useReducedMotion(): boolean;
   /** 支持 document.startViewTransition 且未减少动效时执行过渡，否则直接同步执行 update。 */
   export function runViewTransition(update: () => void, options?: { origin?: { x: number; y: number } }): void;
   ```
   - 将 `PdfViewer.tsx`（`scrollBehavior()`）与 `smoothWheel.ts` 中现有的两处 `matchMedia('(prefers-reduced-motion: reduce)')` 直查统一改为调用本模块（行为不变，用户偏好 `reduced` 可额外强制关闭）。
3. **CSS 动效令牌 (`src/styles/app.css`)**：
   - 在 `:root` 新增 `--motion-fast: 150ms; --motion-base: 200ms; --motion-slow: 320ms; --ease-out-soft: cubic-bezier(.2,.8,.2,1);`；
   - `.app-shell` 新增 `data-motion="full|reduced"` 与 `data-delights="on|off"` 属性，所有 Phase 11–14 新增动效的 CSS 均以这两个属性为前置选择器，`reduced` 下统一降级为 ≤120ms 纯透明度淡入或直接无动画。
4. **设置入口（不新增顶栏图标）**：
   - 在 `TopBar.tsx` 现有主题菜单底部新增「阅读氛围 / Ambience」小节：动效（跟随系统 / 减少 / 完整）、点缀动效开关、屏幕常亮开关、章节标题卡（关闭 / 顶层 / 两级）、章节进度开关；
   - Phase 12–14 的新增选项在后续阶段放入懒加载的 `AmbienceSettingsPanel`，由本小节的「更多…」按钮打开。

### 2.2 屏幕常亮 (`src/platform/wakeLock.ts`、`src/App.tsx`)

- 新增 `createReadingWakeLock(): { setActive(active: boolean): void; noteActivity(): void; dispose(): void }`：
  - 仅在 `navigator.wakeLock` 可用、`readerOpen && ambience.keepAwake && document.visibilityState === 'visible'` 时申请 `'screen'` 锁；
  - 监听 `visibilitychange`：页面重新可见时自动重新申请（系统会在隐藏时自动释放锁）；
  - **空闲释放**：`10` 分钟内无滚动 / 指针 / 键盘输入则主动释放，恢复操作后重新申请，避免读者睡着后整夜亮屏；`noteActivity()` 挂接 `scrollActivity.ts` 现有的 `subscribeScrollActivity` 滚动活动通知与 `pointerdown` / `keydown`；
  - 申请失败（低电量模式、不支持、`NotAllowedError`）静默降级，不弹提示。
- Android 封装壳中 WebView 若不支持该 API，由 `android-port/plans/05-android-immersive-reading-bridge.md` 中的原生桥接透明补齐。

### 2.3 “你曾读到这里”续读定位 (`src/types/pdf.ts`、`src/core/storage/db.ts`、`src/store/useReaderStore.tsx`、`src/components/viewer/PdfPage.tsx`)

1. **数据模型**：`PdfDocumentMeta` 新增可选字段：
   ```ts
   /** 上次阅读的精确位置：页码 + 页内归一化纵向位置（0–1，取视口阅读线所在处）。 */
   lastAnchor?: { page: number; y: number };
   ```
   - `db.ts` 中文档元数据校验（`lastPage` 校验处）对 `lastAnchor` 做 `page` 正整数且 `≤ numPages`、`y ∈ [0, 1]` 的校验，非法则丢弃；
   - `readerStorage.updateProgress(id, lastPage, scale, updatedAt)`（`src/core/storage/db.ts`） 扩展可选 `lastAnchor` 参数，与 `lastPage` 一同写入；
   - `syncMerge.ts` 的 `mergeDocument` 已按 `lastOpenedAt` 整体选取胜出进度，`lastAnchor` 随之自动合并，仅需补充测试覆盖。
2. **写入**：`flushProgress` 时由当前活动窗口已注册的 `viewportReaders` 读取 `ViewportAnchor`，换算为“视口 38% 高度阅读线”所在页的归一化 `y`（与 Phase 12 阅读台灯的阅读线同一常量 `READING_LINE_RATIO = 0.38`，定义于 `src/components/viewer/geometry.ts`）。
3. **恢复与提示**：
   - 冷启动 / 重新打开文档时优先按 `lastAnchor` 精确滚动定位（无则回退 `lastPage` 页首，现有行为）；
   - 若 `y > 0.08`（即并非页首），在该页 `y` 处渲染一次性 `.resume-marker`：一条与正文等宽、2px 高的强调色细线 + 左侧小圆点，复用既有 `paragraph-pulse` 关键帧脉冲一次后在 `2.4s` 内淡出；
   - 同一文档会话内只提示一次；切换标签页回到已打开文档不重复提示（标签切换已有精确滚动保存）。

### 2.4 章节标题卡 (`src/core/pdf/outlineSections.ts`、`src/components/viewer/ChapterCard.tsx`)

1. **`src/core/pdf/outlineSections.ts`（纯函数，供 Phase 11–14 共用）**：
   ```ts
   export interface SectionBoundary {
     id: string;
     title: string;
     pageNumber: number; // 起始页
     depth: number;      // 0 = 顶层
     endPage: number;    // 下一同级或更高级章节起始页 - 1，末章为 numPages
   }
   export function flattenSections(outline: OutlineItem[], numPages: number, maxDepth: number): SectionBoundary[];
   export function sectionAt(sections: SectionBoundary[], page: number, depth?: number): SectionBoundary | undefined;
   ```
   - 跳过 `pageNumber === null` 的目录项；同页多个章节取最后一个；结果按 `pageNumber` 升序稳定排序。
2. **`ChapterCard` 组件**：
   - 由 `PdfViewer` 为每个窗口独立挂载，订阅该窗口当前页；当 `sectionAt(page, chapterCardDepth - 1)` 的 `id` 与上一次不同时触发显示；
   - 视觉：位于窗口顶部居中，Newsreader 衬线体小型大写章节标题 + 细分隔线，`--motion-base` 淡入并下移 6px，停留 `1.6s` 后淡出；`pointer-events: none`，不遮挡阅读；
   - 首次打开文档、窗口刚创建、或由目录点击跳转（用户已明确知道去了哪里）时不显示；快速连续翻越多个章节（停留 < 400ms）时只显示最终章节；
   - 无障碍：容器 `role="status"` + `aria-live="polite"`，读屏器播报“进入章节：{title}”。

### 2.5 章节分段进度条与剩余时间 (`src/App.tsx` 的 `ChromeProgressBar`、`src/core/reading/pace.ts`)

1. **分段进度条**：
   - `ChromeProgressBar` 读取 `flattenSections(outline, numPages, 0)`，在 2px 进度条上按顶层章节起始页比例绘制 1px 宽的半透明分隔刻度（章节数 > 60 时不绘制刻度，避免变成噪点）；
   - 当前章节对应区段以略高透明度强调；
   - 桌面端鼠标悬停顶栏底边 8px 热区时，显示轻量提示「第 3 章 · 方法 · 约剩 12 分钟」。
2. **个人阅读速度 `src/core/reading/pace.ts`**：
   ```ts
   export interface ReadingPace { secondsPerPage: number; samples: number; updatedAt: number }
   export function updatePace(pace: ReadingPace | undefined, dwellSeconds: number, now: number): ReadingPace;
   export function estimateRemainingSeconds(pace: ReadingPace, currentPage: number, section: SectionBoundary): number | undefined;
   ```
   - 页面停留时长样本仅在页面可见、窗口激活、且停留 `5s–10min` 之间时计入（过滤快速翻页与离开电脑）；使用 EWMA（`α = 0.2`）平滑；
   - `samples < 5` 时不显示估算；剩余时间四舍五入到分钟，`< 1` 分钟显示“即将读完本章”；
   - 速度存于 `settings` store 新键 `'readingPace'`（**仅本机**，不进入同步快照——不同设备阅读速度天然不同）。Phase 14 的阅读会话复用本模块。

### 2.6 墨水笔触高亮 (`src/components/viewer/AnnotationLayer.tsx`、`src/styles/annotations.css`)

- `useAnnotationStore` 在**用户本次操作新建**标注时记录 `freshAnnotationIds`（`600ms` 后自动清除）；从存储加载、同步刷新、撤销恢复、PDF 原生批注导入的标注**不**标记为 fresh；
- `AnnotationLayer` 为 fresh 标注的每个矩形输出 `data-fresh="true"` 与 `--stroke-index`（按阅读顺序编号）：
  - 高亮：`clip-path: inset(0 100% 0 0)` → `inset(0 0 0 0)`，`--motion-fast`，相邻行依次延迟 `40ms × --stroke-index`（上限 6 行，其余同时出现）；
  - 下划线 / 删除线：`transform: scaleX(0)` → `scaleX(1)`，`transform-origin: left`；
  - 方框：四边依次描出（`stroke-dashoffset`）；便签图标轻微弹出（`scale .85 → 1`）。
- 仅作用于叠加层 DOM，**绝不触发 `PdfPage` Canvas 重绘**；`data-delights="off"` 或减少动效时直接出现。

### 2.7 书签丝带 (`src/components/viewer/PdfPage.tsx`、`src/store/useBookmarkStore.tsx`、`src/styles/app.css`)

- `useBookmarkStore` 在通过 `B` 快捷键 / 左栏按钮 / 移动端按钮切换**当前页**书签时，发出一次性 `{ pageNumber, kind: 'added' | 'removed', sequence }` 事件；
- `PdfPage` 叠加层在页面右上角渲染 `.bookmark-ribbon`（带燕尾剪口的竖向织物丝带，颜色取强调色 72% 混合）：
  - 添加：自页面上沿外 `translateY(-100%)` 落下，`--motion-slow` 带 4% 轻微回弹；
  - 移除：向上收回并淡出；
  - 已收藏书签的页面常驻显示静态丝带（低透明度 0.55，悬停 1.0），点击丝带可直接重命名/删除（复用左栏书签操作）。

### 2.8 主题圆形扩散切换 (`src/components/layout/TopBar.tsx`、`src/styles/app.css`)

- `setTheme(next)` 改为 `runViewTransition(() => setPreferences({ theme: next }), { origin: 按钮中心坐标 })`；
- CSS：`::view-transition-new(root)` 以 `clip-path: circle(0 at var(--vt-x) var(--vt-y))` → `circle(150vmax …)` 展开，`--motion-slow`；`::view-transition-old(root)` 保持不动；
- 不支持 View Transitions（Firefox 旧版本等）或减少动效时直接切换；切换期间不得触发 PDF 重新光栅化（暗色反色/调暗本就由 CSS 滤镜实现，需在测试中断言渲染次数不变）。

### 2.9 生词飞入生词本 (`src/utils/flyTo.ts`、`src/store/useVocabStore.tsx`、`RightInspector.tsx`、`MobileBottomBar.tsx`)

- 新增 `flyTo(from: DOMRect, target: Element, label: string): Promise<void>`：在 `document.body` 上创建一次性词卡（单词文本 + 圆角胶囊），使用 Web Animations API 沿二次贝塞尔弧线飞向目标中心，`--motion-slow`，结束时缩小淡出并移除节点；
- 目标元素通过 `data-vocab-target` 声明：桌面端为右侧检查器的「生词」标签，移动端为底部栏生词按钮；目标不可见（侧栏折叠 / 沉浸模式隐藏控件）时跳过飞行，仅在目标出现时显示计数轻弹；
- 目标入口新增计数徽标轻弹动画（`scale 1 → 1.18 → 1`，`--motion-base`）；
- 收藏来源为选区气泡（`SelectionPopover`）与移动端底部抽屉；从生词本面板内部操作不触发飞行。

### 2.10 i18n 与快捷键速查

- 所有新增文案（氛围设置、章节标题卡播报、剩余时间提示、续读提示的 `aria-label`）100% 写入 `src/i18n/en.ts` 与 `src/i18n/zh-CN.ts`，键名统一使用 `ambience.*` 与 `progress.*` 前缀；
- 本阶段不新增快捷键。

---

## 3. 验收标准

1. **类型检查与零警告构建**：
   - `npm run typecheck` 零错误；
   - `npm run build` 零错误，**主入口严格保持 `< 500 kB` 零 Vite 体积警告**（`flyTo`、主题过渡等均为轻量同步代码，若主入口增长超过 `4 kB` 需说明原因）；
   - `src/i18n/en.ts` 与 `src/i18n/zh-CN.ts` 编译期 100% 键对齐。
2. **全量测试通过**：
   - 既有全部测试文件继续全绿；
   - 新增 Phase 11 测试文件：
     - `tests/phase11MotionAndAmbience.test.ts`：`resolveAmbience` 缺失/非法字段回落默认；旧 `ReaderPreferences`（无 `ambience`）的备份恢复与同步合并零差异；`prefersReducedMotion` 在 `system / reduced / full` 与媒体查询组合下的判定；`runViewTransition` 在不支持与减少动效时同步执行回调；
     - `tests/phase11ProgressAndResume.test.ts`：`flattenSections` / `sectionAt`（空目录、`null` 页码、同页多章节、`endPage` 计算）；`updatePace` 样本过滤与 EWMA；`estimateRemainingSeconds` 在 `samples < 5` 时返回 `undefined`；`lastAnchor` 校验、`updateProgress` 写入及 `mergeDocument` 按 `lastOpenedAt` 合并；
     - `tests/phase11Delights.test.tsx`：重新打开文档按 `lastAnchor` 恢复并仅显示一次 `.resume-marker`；章节标题卡在滚动跨章节时出现、目录跳转时不出现、快速连续翻越只显示最终章节；新建高亮带 `data-fresh` 而加载/撤销恢复的不带；`B` 键触发丝带事件；生词收藏调用 `flyTo` 且目标不可见时跳过；`createReadingWakeLock` 在可见性变化与 10 分钟空闲时正确申请/释放（模拟 `navigator.wakeLock`）；
   - 所有动效测试断言**不触发可见 `PdfPage` Canvas 重绘**（复用 `tests/renderSchedulerAndScrollPerf.test.tsx` 的渲染计数手段）。
3. **体验与无障碍验收（人工）**：
   - 系统开启“减少动态效果”或偏好设为 `reduced` 时，所有新增位移/缩放动画消失或降级为 ≤120ms 淡入；
   - 三套主题下丝带、续读细线、章节标题卡对比度满足 WCAG AA（文本 4.5:1，装饰元素 3:1）；
   - 在 1000+ 页 PDF 上快速滚动，章节标题卡与分段进度条不造成可感知掉帧（Chrome Performance 面板无 > 16ms 的长任务归因于本阶段代码）。
4. **版本与文档**：
   - `package.json` 版本号在 v0.5 系列中期阶段保持不变，于 Phase 14 统一收口为 `0.5.0`（届时与 `android-port/package.json` 及 Android `versionName` 对齐；当前主项目 `0.4.0` 与 Android `0.4.1` 不一致的问题可在本阶段顺带修正为 `0.4.1`）；
   - `README.md` 新增「v0.5 沉浸式阅读」小节，介绍续读定位、章节进度与氛围设置；
   - 架构师完成代码审查并出具 `resolutions/11-phase11-resolution.md` 签收。
