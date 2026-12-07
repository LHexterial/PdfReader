# Phase 11 实现思路与架构审查记录（v0.5-a）

## 1. 设计思路与复验整改摘要

Phase 11 按 [Phase 11 计划](../plans/11-phase11-reading-delights-and-progress.md) 交付“阅读微交互、续读定位与章节进度感知”。经多轮 Codex CLI（`gpt-6.2-sol`, `high`）只读审核与本地全量复测，针对发现的续读时序、StrictMode 生命周期、主题过渡竞态、对比度与浮层边界问题均已完成整改并补充回归测试：

1. **动效与氛围偏好基础设施 (`src/utils/motion.ts`, `src/store/readerState.ts`, `src/types/pdf.ts`, `src/components/viewer/smoothWheel.ts`, `src/components/viewer/PdfViewer.tsx`)**：
   - `prefersReducedMotion(pref)` 统一合并系统 `prefers-reduced-motion` 与用户 `ambience.motion`（System / Reduced / Full），`PdfViewer.scrollBehavior()` 与 `smoothWheel` 全部接入本模块，切入“减少”时立即取消进行中的滚轮滑行与主题 View Transition；`annotations.css` 与 `app.css` 均在 `html:not([data-motion="full"])` 下尊重系统减少动效；
   - `runViewTransition(update, { origin })` 封装 `document.startViewTransition`，向回调传入 `inTransition: boolean`，仅在真实过渡帧内使用 `flushSync`，而 `setMotionPreference('reduced')` / 媒体查询切入减少动效触发降级提交时绕开 `flushSync`（既保留待选主题又无 React 生命周期警告）；新主题选择或 `TopBar` 选回当前已提交主题时以 `abortActiveViewTransition(false)` 丢弃陈旧过渡；CSS 对 `::view-transition-old/new(root)` 显式设置 `mix-blend-mode: normal` 避免加法混合泛白，过渡从顶栏「阅读主题」触发按钮中心展开；
   - `ReaderPreferences.ambience?` 为可选分组，`sanitizeAmbience` 在读取、写入、备份导出、导入与同步合并边界统一逐字段清洗，旧快照保持字段缺省零迁移。
2. **阅读不中断**：
   - **屏幕常亮 (`src/platform/wakeLock.ts`, `src/App.tsx`)**：阅读视图可见且开启时持有 Wake Lock，除滚动状态边沿外同时监听节流后的 `wheel` / 捕获阶段 `scroll` / `pointerdown` / `keydown` 以支撑持续滚动续期；以 `requestGeneration` 隔离前后台切换期间的旧请求拒绝，避免阻断后续重申；系统可见期间主动释放后可随下次活动恢复，回到前台时自动重置空闲计时并重申；
   - **精确续读 (`src/core/reading/anchor.ts`, `src/core/storage/db.ts`, `src/store/useReaderStore.tsx`, `src/components/viewer/SplitWorkspace.tsx`, `src/components/viewer/PdfViewer.tsx`)**：
     - `sampleReadingLineAnchor` 直接基于视口候选页边界采样 38% 阅读线（`READING_LINE_RATIO`）命中的页码与页内归一化位置 `y`（首页未滚动时记为 `{ page: 1, y: 0 }`），零逐帧中间数组映射；`SplitWorkspace` 透传 `(viewport, readingAnchor)`，同页滚动亦稳定落库；
     - `reportViewport` 在分配待写对象与定时器前按 `ANCHOR_EPSILON` 去重；各窗格通过 `registerProgressReader` 在 `flushProgress`（关闭、隐藏、切屏/焦点切换）时从同一次实时状态同步采集 `{ page, scale, anchor }`：覆盖 rAF 前的 DOM 滚动、即时/平滑常规跳页与搜索匹配跳转（`onMatchReady`）目的地（`destAnchor` / `pendingJumpAnchor`）以及实时 `Ctrl+滚轮` 缩放期间按目标缩放布局（`pageBoxAtScale`）计算的页码与阅读线，静止分屏重挂时亦补齐阅读线锚点；`updateProgress` 在换页无新锚点时清除陈旧 `lastAnchor`，`mergeDocuments` 与 `syncMerge` 均不从较旧记录继承 `lastAnchor`；
     - 混合页高文档中阅读线页与最可见页可相差多于一页，写入与恢复不再按页差 ≤ 1 误丢合法锚点；重开文档无显式目标页时将保存的 `(page, y)` 滚回新视口 38% 阅读线（受文档可滚动范围 `[0, maxScroll]` 约束），并在 `y > 0.08` 时一次性渲染 2.4s 的 `.resume-marker` 与礼貌无障碍状态播报 `progress.resumedHere`（仅提示期间挂载 `role="status"`），同一会话切换标签不重复提示。
3. **章节感知 (`src/core/pdf/outlineSections.ts`, `src/components/viewer/ChapterCard.tsx`, `src/App.tsx`, `src/core/reading/pace.ts`, `src/store/readingPace.ts`)**：
   - `flattenSections` 拍平有效目录，`sectionEntryAt` / `sectionAt` 通过二分定位 + 同层回溯一次返回章节与 0-based 序号，无线性 `indexOf` 扫描；
   - **章节卡片**：按 `sectionId` 变化停稳 400ms 后浮现 1.6s，主动跳转或切换文档时立即清除在场卡片，停留在无目录前言区 400ms 后重置已播报章节；显示期间在 `aria-live="polite"` 内挂载 `role="status"` 播报；
   - **章节分段进度条**：2px 进度条叠加当前章区间与 2–60 章分隔刻度，底部 8px 可聚焦热区（`role="group"`、`tabIndex={0}`、`aria-label`）提供即时悬停/聚焦气泡提示，按先四舍五入再判 `< 1` 分钟的规则展示「第 N 章 · 标题 · 约剩 M 分钟 / 即将读完本章」；
   - **阅读速度**：按 `(documentId, page, activeWindowId)` 维度计时，校验 `5s–600s` 边界与 `samples >= 1`，加载期间的早期样本与已存速度合并而非覆盖；仅存本机 `settings['readingPace']`，不进入备份与同步快照。
4. **微交互与视觉对比度**：
   - **书签丝带 (`src/store/useBookmarkStore.tsx`, `src/components/viewer/BookmarkRibbon.tsx`)**：仅由用户显式 `togglePage` / `remove` 发出一次性事件驱动落下/收回动画，加载、同步刷新与撤销重做均静止呈现；非活动分屏文档按需懒加载静态丝带；丝带按钮通过 `::before` 绘制燕尾裁切并使用内嵌 `:focus-visible` 描边（避免被父级 `.pdf-page` 的 `contain: paint` 裁剪）；点击/键盘激活打开全局互斥的轻量重命名与删除浮层，按 `window.visualViewport` 可用尺寸夹紧宽高与坐标，表单列宽锁定 `minmax(0, 1fr)`、操作按钮支持 `flex-wrap` 与文本换行且超长高度可纵滚，极窄视口（含英文按钮文案）亦不溢出；
   - **墨迹描线 (`src/store/useAnnotationStore.tsx`, `src/components/viewer/AnnotationLayer.tsx`, `src/styles/annotations.css`)**：新建批注 600ms 内带 `data-fresh`，在删除、切文档、重载与 `dispose()` 时清理定时器并阻止真正销毁后的延迟保存重建 fresh 状态，同时 `AnnotationProvider` 挂载时调用 `store.activate()` 兼容 React `<StrictMode>` 双调用；高亮/下划线/删除线错峰描出，区域框仅在 fresh 期间挂载轻量 SVG `stroke-dashoffset` 四边描线，便签图标带缩放弹出；
   - **生词飞入 (`src/utils/flyTo.ts`, `SelectionAnnotationActions.tsx`, `RightInspector.tsx`, `MobileBottomBar.tsx`)**：词卡挂载于 `.app-shell` 内继承主题色，沿 12 步二次贝塞尔弧线飞向生词入口并轻弹 `.vocab-count-badge` 计数徽标；入口不可见时记录一次待消费轻弹并在重新可见时触发，关闭 `delights` 会清空并阻止待消费轻弹；`SelectionAnnotationActions` 兼容 `<StrictMode>` 并在异步保存完成后核对组件存活、当前打开文档及 `delights` 状态；减少动效时跳过飞行与缩放轻弹；
   - **对比度**：为 Paper / Sepia / Dark（反色、柔和护眼、原色白纸）分别配置 `--page-mark-accent`、`--ribbon-fill` 与 `--chapter-rule`：经按实际纸面及 94% 半透明卡片底色合成核算，静态丝带（4.33:1–5.48:1）、续读细线（5.34:1–8.65:1）与章节卡分隔线（4.37:1–5.28:1）均满足 WCAG AA 非文本 3:1 标准。

---

## 2. 与计划的偏差说明

| 计划 | 实际 | 原因 |
| --- | --- | --- |
| 仅目录点击时章节卡片静默 | 所有主动跳转均静默并清除旧卡 | 用户主动跳页/搜索/历史跳转时已明确知道去向 |
| 氛围属性挂在 `.app-shell` | 挂在 `html` | View Transition 根伪元素与全局浮层需在根节点生效 |
| 顶栏氛围菜单「更多…」按钮 | 留待 Phase 12 引入 `AmbienceSettingsPanel` 时添加 | Phase 11 尚无次级面板，避免出现空壳按钮 |
| 同页多个章节取最后一项 | 按同 `(page, depth)` 取最后一项 | 保留同页父子章节，确保顶栏进度条与两级标题卡互不覆盖 |
| 丝带颜色 `accent 72%` 且静止透明度 `0.55` | 按纸面模式独立配色、静止透明度 `0.85` | 原 `0.55` 混合在三套主题下对比度低于 2.8:1，调整后全模式达到 4.33:1–5.48:1（≥ 3:1） |
| 减少动效时生词飞入仅轻弹或跳过 | 跳过飞行且跳过缩放轻弹，仅静态更新计数徽标 | 与“减少动态效果关闭位移/缩放动画”规范保持一致 |
| 版本号升级 | 保持 `0.4.0` | 计划于 Phase 14 统一升至 `0.5.0` |

---

## 3. 自动化验证与人工待验项

- `npm run typecheck`：零错误
- `npm run test`：**51 个测试文件、551 项测试全部通过**（Phase 11 覆盖 `phase11MotionAndAmbience` 6 项、`phase11ProgressAndResume` 11 项、`phase11Delights` 10 项，共 27 项，覆盖同页滚动落库、跨视口高度 38% 续读、混合页高锚点、常规/搜索跳页、实时缩放与滚后立即关闭、分屏快照、`<StrictMode>` 下选区收藏与批注创建、保存挂起期间切文档防护、延迟 View Transition 无警告降级与取消、`B` 键丝带与极窄视口浮层互斥、可见目标真实生词飞入及章节卡/丝带/便签/主题/全氛围开关的零 `PdfPage` Canvas 重绘断言）
- `npm run build`：零错误、零体积警告；主入口 **`276.02 kB`（gzip `88.46 kB`）**，较 `main`（`275.31 kB`）增 `0.71 kB`，远低于 500 kB 上限；但 Rolldown 将 Phase 11 共享模块拆入入口静态导入并预加载的 `en` 分块（`43.33 kB` → `62.93 kB`），故首屏同步加载的 JS 实际增加约 **`20.3 kB`**；按需加载的 `PdfViewer` 分块 `47.85 kB` → `57.74 kB`（+9.89 kB）
- `git diff --check HEAD`：通过
- **人工浏览器待验项（发布前烟雾检查）**：1000+ 页真实 PDF 的 Chrome Performance 帧率轨迹、真实 Chromium View Transition 视觉观感、真实读屏器播报、桌面选区气泡与移动端底部抽屉的端到端收藏烟雾确认，以及真实浏览器下 160 px / 220 px 视觉视口的书签浮层按钮布局与纵滚体验

**当前状态**：代码与自动化验收已通过 Codex CLI（`gpt-6.2-sol`, `high`）第六轮终审签收；待发布前完成上述人工浏览器烟雾检查。
