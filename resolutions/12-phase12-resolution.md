# Phase 12 实现思路与架构审查记录（v0.5-b）

## 1. 设计思路与审查整改摘要

Phase 12 按 [Phase 12 计划](../plans/12-phase12-focus-atmosphere.md) 交付“专注与氛围”：阅读台灯、阅读标尺、傍晚暖光、纸张纹理与纵深、渐隐注音、专注模式联动以及按需加载的 `AmbienceSettingsPanel`。功能提交 `a8b57b0` 经架构审查后，针对 4 项主要问题（M1–M4）与若干次要问题完成整改并补充回归测试。贯穿始终的约束：

- 所有图层均为纯覆盖层或纯 CSS，**零 `PdfPage` Canvas 重绘**（集成测试统计实际页面画布的绘制调用）；
- `AmbienceSettingsPanel` 保持 `lazy()` 代码分割，主入口 `< 500 kB` 且零 Vite 警告；
- 渐隐注音的曝光计数 `glossExposure` 只存本机 `settings['glossExposure']`，不进入备份与同步快照；
- 不改动 `android-port/` 与 `.gitignore`。

### 1.1 整体架构

1. **偏好与运行时状态 (`src/types/pdf.ts`, `src/store/readerState.ts`, `src/store/ambienceRuntime.ts`)**：
   - `AmbiencePreferences` 新增可选 `lamp` / `ruler` / `warmth` / `paperTexture` / `fadingGloss` / `focusPreset`，`sanitizeAmbience` 逐字段清洗并钳制取值范围（台灯暗度 `0.25–0.7`、标尺 1–3 行、暖光强度 `0–1`；时刻须为 `0–1439` 的整数分钟，否则回退默认值），Phase 11 旧快照零迁移；`resolveAmbience` 返回填满默认值的 `ResolvedAmbience`；
   - 专注模式的临时台灯覆盖（`lampOverride`）与触屏标尺位置（`rulerRatio`，钳制在 8%–92%）属于运行时状态，不写入偏好；最近一次非 `off` 的台灯模式记在 `localStorage['lexipdf-last-lamp-mode']`，供 `L` 键与专注预设恢复。
2. **共享段落缓存 (`src/core/pdf/extractParagraphs.ts`, `src/core/pdf/paragraphCache.ts`)**：`extractPageLayout` 一次返回无哈希的轻量段落矩形（`LayoutParagraph`）与基线间距中位数（`lineHeight`，相对页高，上限 0.2），台灯与标尺完全跳过 SHA-256 计算；双语面板通过 `loadHashedPageParagraphs` 按需水合并按 `WeakMap<PageTextLayout, Promise<PageParagraph[]>>` 复用哈希。三者共用 24 页 LRU 缓存，以 `WeakMap` 文档 id + 打开实例号为键，滚动或缩放期间的 `idle` 请求延后执行，即时请求可提前启动已排队的提取。
3. **阅读台灯 (`ReadingLampLayer.tsx`, `lampTarget.ts`, `ambience.css`)**：4 块零模糊纯色遮罩板（上/下/左/右）覆盖外围视口，仅在紧贴段落/图表的小型 `.reading-lamp-hole` 内绘制 24px 羽化阴影（去除 `200vmax` 巨型模糊 `box-shadow` 并加 `contain: layout style`），避免移动与滚动时的整屏阴影重光栅化；元素位于 `.page-stack` 的 `.reading-lamp-clip` 内随页面滚动，`follow-scroll` 在滚动停止 120ms 后按 38% 阅读线重新定位，`follow-pointer` 在精确指针设备上逐帧跟随鼠标并带栏缝/空隙迟滞与 2D 最近块选择（不再弹回左栏）；页缝滚动停稳时若当前亮页仍清晰可见则保持不瞬移；无段落和图表的页面退化为 22% 视口高的横带；浮层（选区气泡、批注弹层）打开时暗度降至 40%；分屏时只有活动窗格亮灯，其余窗格以半强度整体遮罩。
4. **阅读标尺 (`ReadingRuler.tsx`)**：零高度 sticky 锚点内的半透明横带，高度 = 行距 × 行数（无法测得时退回 `1.6em × scale`），鼠标移动只改写 `transform`；触屏时提供可拖动、可键盘操作的 `role="slider"` 手柄。
5. **傍晚暖光 (`src/core/ambience/warmth.ts`, `src/store/useAmbienceEffects.ts`)**：`warmthAt(date, settings)` 在开始/结束时刻各 ±60 分钟线性过渡，可跨午夜；`useAmbienceEffects` 每分钟把 `--paper-warmth` 写到 `.app-shell`，由 `.pdf-canvas-stage::after` 的 `multiply` 叠加层着色（夜间反色纸改用 `soft-light`）。
6. **纸张纹理与纵深 (`src/styles/ambience.css`)**：仅在浅色/棕褐纸面、非低性能触屏设备上为 `.pdf-page::after` 叠加预渲染的 64×64 静态暖纸纹 RGBA PNG 瓦片（替代实时 SVG `<feTurbulence>` 滤镜）；当前阅读页通过 `PdfViewer` 的 `track` 直接写 DOM 属性 `data-reading-page` 加深阴影，不触发 React 重渲染。
7. **渐隐注音 (`src/core/vocab/glossExposure.ts`, `src/store/glossExposure.ts`, `GlossLayer.tsx`)**：注音芯片完整可见 1.5s 计一次曝光，每词每天最多计一次；不透明度从 1 线性降到 11 次时的 0.3，12 次起隐藏；隐藏后鼠标悬停或触屏长按 450ms 以 0.6 透出，触屏松手后保留 1.2s；再次查词恢复全不透明。
8. **快捷键与专注预设**：`L` 切换台灯、`Shift+L` 切换标尺（均忽略按键重复与修饰键，不与 `Alt+W, L` 窗口导航冲突）；`Shift+F` 进入专注模式时若 `focusPreset.lamp` 开启且台灯为 `off`，以运行时覆盖点亮上次使用的台灯模式，退出时完整恢复，专注期间按 `L` 只改覆盖值、不改偏好。

### 1.2 主要问题整改（M1–M4）

1. **M1：查词恢复语义与无效写入 (`glossExposure.ts` ×2, `useTranslationStore.tsx`)**
   - 问题：查词直接删除该词的曝光记录，导致同一天随后的曝光立即重新计数并再次淡化刚恢复的注音；渐隐功能关闭时查任意词也会触发一次 IndexedDB 写入。
   - 整改：`resetExposure(map, word, today)` 改为写入 `{ count: 0, lastCountedDay: today }`，`recordExposure` 同日跳过，因此查词当天的曝光被抑制、次日恢复计数；重复查词返回原对象（无变化即无写入）；载入时 `pruneExposureMap` 丢弃早于今天的 0 计数标记，避免映射无限增长；`noteGlossLookup` 在没有注音层订阅（渐隐关闭）时跳过从未出现过的词，`ensureLoaded` 仅在加载期间排队的变更确实改变了数据时才安排写入。
2. **M2：台灯生命周期与指针模式滞留 (`ReadingLampLayer.tsx`, `ReadingRuler.tsx`)**
   - 问题：页面段落提取完成晚于台灯卸载或文档切换时，回调仍会对已卸载/已换文档的图层重新计算；`follow-pointer` 下指针停在页边距或页间空隙时，滚动停止后台灯仍停留在已滚出视口的旧页上。
   - 整改：台灯与标尺各持有 `generation` 计数，在 `docInstance` 变化与卸载时递增，提取回调仅在计数未变时才重算；`compute(reason)` 区分 `pointer` / `refresh` / `settle`，前两者在指针离开页面时保留上一段落，`settle`（滚动停止、布局变化）则退回 38% 阅读线；标尺在文档切换时清空旧行距，避免沿用上一文档的高度。
3. **M3：台灯越界与非活动窗格遮罩层级 (`ReadingLampLayer.tsx`, `src/styles/app.css`)**
   - 问题：外扩的伪元素会撑大滚动容器的可滚动区域；非活动窗格遮罩 `z-index: 1` 低于注音、批注标记、丝带、章节卡、台灯与标尺，分屏时这些覆盖层“穿透”遮罩。
   - 整改：台灯包在 `.reading-lamp-clip`（`position: absolute; inset: 0; overflow: clip; pointer-events: none`）内，裁剪框即 `.page-stack` 本身；`.page-stack` 设 `min-height: 100%; align-content: start`，短文档下方的桌面区域同样被压暗；遮罩提升到 `z-index: 10`，高于窗格内全部覆盖层（`.reader-scroll` 不创建层叠上下文，它们共享同一上下文）。
4. **M4：页面固有旋转与注音指针边界 (`ReadingRuler.tsx`, `PdfViewer.tsx`, `GlossLayer.tsx`)**
   - 问题：标尺判断“文字是否横躺”时只看视图旋转，忽略页面自身 `/Rotate`，90° 页面按未旋转页的行距设置高度；鼠标点击已透出的隐藏注音会走触屏松手逻辑，1.2s 后透出消失；触屏手指滚动页面时仍会触发长按透出。
   - 整改：`PdfViewer` 向标尺传入 `opened.pages`，以 `pages[page - 1].rotation + rotation` 判断，横躺时退回 `1.6em` 估算；`GlossLayer` 的 `pointerup` 忽略鼠标，鼠标透出只随悬停移动与 `pointerleave` 变化；触屏按下后移动超过 `LONG_PRESS_SLOP_PX = 8` 即视为滚动并取消长按。

### 1.3 次要问题整改

- **暖光连续性**：夜间窗口超过 22 小时（如 19:00 → 18:30）时，前一晚的淡出与当晚的淡入在白天重叠，原实现在 18:00 从 0.75 跳到 0；现取 `max(envelope(position), envelope(position + 1440))`，全天每分钟变化不超过 `strength / 120`。
- **夜间纸面着色**：`soft-light` 规则从 `.app-shell[data-theme="dark"]` 改为按窗格纸面 `.reader-scroll[data-paper="night"]` 匹配，暗色主题下的白纸/柔和纸面仍用 `multiply`。
- **暖光刷新**：`visibilitychange` 回到可见时立即以 600ms 过渡刷新 `--paper-warmth`（笔记本休眠唤醒后不必等下一个分钟节拍）；切到 `off` 时同时移除 `--paper-warmth` 与 `--warmth-transition`。
- **台灯圆角**：伪元素外圆角 6px → 18px，内侧羽化后照亮区域约呈 6px 柔和圆角。
- **`follow-scroll` 选栏**：在阅读模式下左键点击/轻触另一栏，即把该栏设为阅读线上的照亮栏。

### 1.4 图表探测与零页面绘制

- `pageFigures.ts` 以 1×1 临时画布调用 PDF.js 6.5.438 的 `page.render` 并优先传入 `canvasContext`（直接绕开共享 `rendererWorker` 排队与 IPC 拷贝），沿用页面最近一次位图渲染的批注模式并按 `WeakMap<PDFPageProxy, PageFigureDrawings>` 缓存结果（LRU 淘汰后亦不重跑探测）。相同显示意图已有缓存时，PDF.js 会复用 `intentState.operatorList`，无需重新解析页面或解码图像。`operationsFilter` 捕获主线程上的 `fnArray` 与 `argsArray`，对每条指令返回 `false`，页面绘制指令全部跳过。探测不启用记录功能，`recordedBBoxes` 和 `imageCoordinates` 保持原有状态。
- 同步遍历算子时，以未旋转视口的仿射矩阵为起点，用轴对齐包围盒模拟路径、裁剪、透明组与嵌套 Form XObject。注释外观和软遮罩排除，图像、有效路径和着色分别计入图形几何。普通页面保留单个图元，超过 320 条后按 32×32 网格合并，保留每格精确外边界及路径权重。局部裁剪以包围盒近似，提取器不读取 PDF 可选内容图层的可见性设置。
- `paragraphCache.ts` 独立缓存每页的几何与文本，滚动和缩放期间延后探测。`ReadingLampLayer` 根据英文、中文图注及图形尺寸、权重筛选图表，合并相邻的位图与矢量图元。图内标签随图点亮，图外相邻图注保留独立灯框。整页背景、细线及大面积纯轮廓文字页面使用段落或 22% 横带回退。

### 1.5 全项目性能与模块化结构收口（Stage 1–3）

在 Phase 12 合并入 `main` 前，分三阶段完成了面向 Phase 13–14 的首屏体积、运行时性能与代码结构收口：

1. **Stage 1（首屏与构建提速 · `be213a5`）**：
   - 将 `cleanPdfText.ts` 与 `coreLexicon.ts`（70.43 kB）解耦，`router.ts` 按需动态加载离线词典并在瞬时加载失败时清空 promise 缓存以支持离线转在线恢复；
   - `App.tsx` 对 `LeftSidebar`、`RightInspector`、`SelectionPopover`、`AnnotationPopover`、`FocusSearchBar` 启用 `React.lazy()` 代码分割；
   - 全仓库静态类名审计确认零 Tailwind 工具类使用，移除 `@tailwindcss/vite` 扫描并以等价 `@layer base` Preflight 替代，构建提速约 4.6×。
2. **Stage 2（运行时与存储健壮性 · `42c4044`）**：
   - 将纸张纹理从实时 SVG `<feTurbulence>` 滤镜替换为预渲染的 64×64 静态暖纸纹 RGBA PNG 瓦片（3.1 kB），消除滚动期每页滤镜重算；
   - `extractPageLayout` 跳过 SHA-256 哈希，双语翻译通过 `loadHashedPageParagraphs` 与 `getParagraphHash` 按需计算并按 `WeakMap` 复用；
   - `db.ts` 为 `documentBlobs` 增加 `MAX_TOTAL_CACHED_PDF_BYTES`（250 MiB）全局预算，按「孤儿 blob 优先 → 最久未打开 `lastOpenedAt`」淘汰，保护新写入文档并完整保留元数据/批注/书签/生词本；遇 `QuotaExceededError` 回滚淘汰并保留阅读历史，同时 `useReaderStore.tsx` 同步刷新 `cachedRecentIds`；
   - `BookmarkRibbon.tsx` 与 `GlossLayer.tsx` 改为按 `(documentId, pageNumber)` 缓存切片的 `useSyncExternalStore` 精准订阅，跨页修改/聚焦书签与生词不再触发其他已挂载页重渲染。
3. **Stage 3（模块化结构治理 · `fd0d254`）**：
   - 从 `src/styles/app.css`（2,271 → 1,711 行）拆分出独立的 `src/styles/ambience.css`（559 行），在 `src/main.tsx` 紧随 `app.css` 引入，生产 CSS 字节级一致、零重复规则；
   - 从 `src/App.tsx`（894 → 649 行）抽出 `src/store/useAmbienceEffects.ts`（88 行）与 `src/store/useReaderShortcuts.ts`（236 行），保持所有 effect 与键盘监听顺序完全不变；
   - 从 `src/components/viewer/PdfViewer.tsx`（1,240 → 1,131 行）抽出纯无状态多页/双页布局几何模块 `src/components/viewer/viewerLayout.ts`（153 行），不改动滚动/缩放/预热状态机。

---

## 2. 与计划的偏差说明

| 计划 | 实际 | 原因 |
| --- | --- | --- |
| §2.6 环境白噪音（雨声/咖啡馆/壁炉）及专注预设 `{ lamp, soundscape }` | 整体移除，`focusPreset` 仅保留 `{ lamp }`，计划已同步删去并重新编号 | 用户确认不需要该功能；`sanitizeAmbience` 会丢弃旧快照中的 `soundscape` 字段 |
| 任何浮层打开时台灯让位（暗度降低） | 仅浮动浮层（选区气泡、批注弹层）触发 40% 暗度；停靠的右侧检查器不触发 | 检查器是常驻侧栏，若触发则台灯在大多数阅读时间都处于减弱状态，失去意义 |
| 暖光通过页面内 `.page-warmth` 元素着色 | 通过 `.pdf-canvas-stage::after` 伪元素着色 | 无需为每页额外挂载 DOM 节点，强度由 `.app-shell` 上单个 CSS 变量驱动，零 React 渲染、零 Canvas 重绘 |
| 版本号升级 | 保持 `0.4.0` | 计划于 Phase 14 统一升至 `0.5.0` |

---

## 3. 自动化验证与最终签收状态

- `npm run typecheck`（`tsc --noEmit`）：零错误
- `npm run test` 共 **55 个测试文件、608 项测试全部通过**（较审查整改后新增 10 项回归测试），包含 Phase 6 PWA 构建测试。Phase 12 的四个测试文件共 48 项：
  - `phase12AmbienceEngine` 共 26 项，覆盖暖光连续性、渐隐注音曝光、偏好与备份、段落和图形缓存、台灯与标尺尺寸。图表测试核对全部 PDF.js 算子编号，覆盖裁剪后的位图条带、成组和重复图像、软遮罩、嵌套 Form、带图注的小型矢量图、混合图表及文本轮廓回退。
  - `phase12LampAndRuler` 共 12 项，覆盖滚动与指针跟随、扫描页横带、迟到的提取结果、分屏、浮层让位、标尺控件、氛围设置与 CSS（含 64×64 静态 RGBA PNG 纸纹校验与零 `feTurbulence` 断言）。图表集成测试验证灯框覆盖矢量图、图注可单独点亮、每条算子均被滤除、记录选项未传入，以及零 `PdfPage` Canvas 重绘。
  - `phase12FadingGloss` 7 项（`GlossLayer` DOM 集成）：关闭时不追踪；1.5s 完整可见才计数、部分可见或提前离开不计、同日不重复；12 次隐藏且停止追踪；**鼠标悬停透出且点击后保持**；**触屏长按透出与 1.2s 余留、8px 内抖动仍算长按、滑动超过阈值取消**；**查词恢复全不透明且同日曝光不再淡化**；**跨页增改/聚焦生词零额外重渲染（Profiler 验证）**。
  - `phase12FocusPreset` 3 项：专注预设点亮/恢复台灯（含专注期间按 `L`）。
  - 其他新增回归：`phase11Delights`（跨页书签变更零额外重渲染）、`phase7Paragraphs`（`loadPageLayout` 跳过 SHA-256 与双语按需水合复用）、`storage` 与 `uxPolishBatch1`（250 MiB LRU 淘汰顺序、工作区记录保留、`QuotaExceededError` 回滚及会话同步）、`translationText`（`cleanPdfText` 与 `coreLexicon` 词形集合一致性）、`shortcuts`（`L` / `Shift+L` 与 `Alt+W, L` 隔离）。
  - 回归测试经变异验证：分别撤销 M2 阅读线回退、M4 鼠标 `pointerup` 忽略与触屏滑动阈值后，对应测试均失败。
- 20,000 点散点图在 Node.js 26.13.1 下预热 5 次后测量 7 次，遍历耗时中位数 **1.21 ms**，输出不超过 1,344 个形状，保留全部点的权重及精确外边界。
- 使用已安装的 PDF.js 6.5.438 对生成的 Form XObject 与相邻 PNG 进行冒烟验证。预先绘制页面后，探测复用算子表，将二者合为一个图表，页面记录字段保持原有状态。
- `npm run build`：零错误、零体积警告，构建耗时 **`326 ms`**（原 `1.51 s`，提速 4.6×）。最终产物体积（与优化前 `cacd678` 对比）：
  - 主入口 `index-*.js`：**`150.57 kB`（gzip `49.39 kB`）**（原 `285.60 kB` / gzip `92.08 kB`，**-47.3%**，远低于 500 kB 上限）
  - 首屏初始加载 JS 总量：**`510.9 kB`**（原 `646.1 kB`，**-20.9%**）
  - 主样式 `index-*.css`：**`101.71 kB`（gzip `23.78 kB`）**（原 `111.95 kB`，**-9.1%**，含 3.1 kB 静态纸纹 PNG）
  - 独立按需分块：`AmbienceSettingsPanel-*.js` **`5.43 kB`**、`pageFigures-*.js` **`7.55 kB`**、`coreLexicon-*.js` **`70.43 kB`**、`LeftSidebar-*.js` **`13.53 kB`**、`RightInspector-*.js` **`35.53 kB`**
- `git diff --check`：通过
- **人工浏览器待验项（发布前烟雾检查）**：真实 Chromium 中台灯 4 块遮罩板与 `.reading-lamp-hole` 18px 羽化圆角观感及长文档快速滚动帧率、分屏遮罩在暗色主题下的对比度、真实触屏设备上标尺手柄拖动与注音长按/滑动区分、笔记本休眠唤醒后暖光即时刷新，以及 `follow-pointer` 在双栏论文与矢量图表上的跟随手感。

**最终签收状态**：**架构签收通过（APPROVED）**，已随 Phase 11 书签丝带修复与 Stage 1–3 全项目优化一并合并至 `main` 分支（Phase 13 待后续启动）。
