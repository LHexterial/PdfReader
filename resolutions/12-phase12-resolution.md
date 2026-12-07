# Phase 12 实现思路与架构审查记录（v0.5-b）

## 1. 设计思路与审查整改摘要

Phase 12 按 [Phase 12 计划](../plans/12-phase12-focus-atmosphere.md) 交付“专注与氛围”：阅读台灯、阅读标尺、傍晚暖光、纸张纹理与纵深、渐隐注音、专注模式联动以及按需加载的 `AmbienceSettingsPanel`。功能提交 `a8b57b0` 经架构审查后，针对 4 项主要问题（M1–M4）与若干次要问题完成整改并补充回归测试。贯穿始终的约束：

- 所有图层均为纯覆盖层或纯 CSS，**零 `PdfPage` Canvas 重绘**（集成测试在切换全部氛围开关前后断言 `page.render` 调用次数不变）；
- `AmbienceSettingsPanel` 保持 `lazy()` 代码分割，主入口 `< 500 kB` 且零 Vite 警告；
- 渐隐注音的曝光计数 `glossExposure` 只存本机 `settings['glossExposure']`，不进入备份与同步快照；
- 不改动 `android-port/` 与 `.gitignore`。

### 1.1 整体架构

1. **偏好与运行时状态 (`src/types/pdf.ts`, `src/store/readerState.ts`, `src/store/ambienceRuntime.ts`)**：
   - `AmbiencePreferences` 新增可选 `lamp` / `ruler` / `warmth` / `paperTexture` / `fadingGloss` / `focusPreset`，`sanitizeAmbience` 逐字段清洗并钳制取值范围（台灯暗度 `0.25–0.7`、标尺 1–3 行、暖光强度 `0–1`；时刻须为 `0–1439` 的整数分钟，否则回退默认值），Phase 11 旧快照零迁移；`resolveAmbience` 返回填满默认值的 `ResolvedAmbience`；
   - 专注模式的临时台灯覆盖（`lampOverride`）与触屏标尺位置（`rulerRatio`，钳制在 8%–92%）属于运行时状态，不写入偏好；最近一次非 `off` 的台灯模式记在 `localStorage['lexipdf-last-lamp-mode']`，供 `L` 键与专注预设恢复。
2. **共享段落缓存 (`src/core/pdf/extractParagraphs.ts`, `src/core/pdf/paragraphCache.ts`)**：`extractPageLayout` 一次返回段落矩形与基线间距中位数（`lineHeight`，相对页高，上限 0.2）；台灯、标尺与双语面板共用 24 页 LRU 缓存，以 `WeakMap` 文档 id + 打开实例号为键，滚动或缩放期间的 `idle` 请求延后执行，即时请求可提前启动已排队的提取。
3. **阅读台灯 (`ReadingLampLayer.tsx`, `lampTarget.ts`)**：单个元素以 `200vmax` 外扩 `box-shadow` 压暗段落以外区域，伪元素内侧 24px 羽化，不使用 `blur` 滤镜；元素位于 `.page-stack` 内随页面滚动，`follow-scroll` 在滚动停止 120ms 后按 38% 阅读线重新定位，`follow-pointer` 在精确指针设备上逐帧跟随鼠标；双栏页面一次只照亮一栏；无文字层的扫描页退化为 22% 视口高的横带；浮层（选区气泡、批注弹层）打开时暗度降至 40%；分屏时只有活动窗格亮灯，其余窗格以半强度整体遮罩。
4. **阅读标尺 (`ReadingRuler.tsx`)**：零高度 sticky 锚点内的半透明横带，高度 = 行距 × 行数（无法测得时退回 `1.6em × scale`），鼠标移动只改写 `transform`；触屏时提供可拖动、可键盘操作的 `role="slider"` 手柄。
5. **傍晚暖光 (`src/core/ambience/warmth.ts`, `src/App.tsx`)**：`warmthAt(date, settings)` 在开始/结束时刻各 ±60 分钟线性过渡，可跨午夜；`App` 每分钟把 `--paper-warmth` 写到 `.app-shell`，由 `.pdf-canvas-stage::after` 的 `multiply` 叠加层着色（夜间反色纸改用 `soft-light`）。
6. **纸张纹理与纵深**：仅在浅色/棕褐纸面、非低性能触屏设备上为 `.pdf-page::after` 叠加纹理；当前阅读页通过 `PdfViewer` 的 `track` 直接写 DOM 属性 `data-reading-page` 加深阴影，不触发 React 重渲染。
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

---

## 2. 与计划的偏差说明

| 计划 | 实际 | 原因 |
| --- | --- | --- |
| §2.6 环境白噪音（雨声/咖啡馆/壁炉）及专注预设 `{ lamp, soundscape }` | 整体移除，`focusPreset` 仅保留 `{ lamp }`，计划已同步删去并重新编号 | 用户确认不需要该功能；`sanitizeAmbience` 会丢弃旧快照中的 `soundscape` 字段 |
| 任何浮层打开时台灯让位（暗度降低） | 仅浮动浮层（选区气泡、批注弹层）触发 40% 暗度；停靠的右侧检查器不触发 | 检查器是常驻侧栏，若触发则台灯在大多数阅读时间都处于减弱状态，失去意义 |
| 暖光通过页面内 `.page-warmth` 元素着色 | 通过 `.pdf-canvas-stage::after` 伪元素着色 | 无需为每页额外挂载 DOM 节点，强度由 `.app-shell` 上单个 CSS 变量驱动，零 React 渲染、零 Canvas 重绘 |
| 版本号升级 | 保持 `0.4.0` | 计划于 Phase 14 统一升至 `0.5.0` |

---

## 3. 自动化验证与人工待验项

- `npm run typecheck`（`tsc --noEmit`）：零错误
- `npm run test`：**55 个测试文件、585 项测试全部通过**。Phase 12 共 33 项：
  - `phase12AmbienceEngine` 14 项：暖光跨午夜/短窗口/`always`/`off` 及 **19:00 → 18:30 全天逐分钟连续性（18:00 无跳变）**；曝光同日去重、查词写入当日 0 计数标记并抑制同日计数、旧标记清理；**加载中与加载后对未知词查词均零 IndexedDB 写入**、重复查词零写入、真实变更防抖后只写一次；备份不含曝光数据；偏好清洗与备份往返；段落缓存共享/LRU/滚动期延后；台灯选段与标尺尺寸
  - `phase12LampAndRuler` 10 项：`follow-scroll` 停稳重定位与扫描页横带；**`follow-pointer` 端到端（逐段跟随、触屏不驱动、页边距保留、指针停在页间空隙时滚动后退回阅读线）**；**提取未完成时关闭台灯，迟到结果不影响已卸载图层且被缓存复用（无二次提取）**；分屏只亮活动窗格；浮层让位；标尺/面板/暖光/纹理设置及零 Canvas 重绘；**独立渲染标尺：固有 90° 页面退回 1.6em；触屏手柄拖动、多指隔离、8%–92% 钳制、`ArrowUp/Down` 的 `aria-valuenow` 与 `transform`**；**CSS 断言：台灯裁剪框与圆角、遮罩层级高于台灯与标尺、夜间纸面按 `data-paper` 匹配**
  - `phase12FadingGloss` 6 项（新增，`GlossLayer` DOM 集成）：关闭时不追踪；1.5s 完整可见才计数、部分可见或提前离开不计、同日不重复；12 次隐藏且停止追踪；**鼠标悬停透出且点击后保持**；**触屏长按透出与 1.2s 余留、8px 内抖动仍算长按、滑动超过阈值取消**；**查词恢复全不透明且同日曝光不再淡化**
  - `phase12FocusPreset` 3 项：专注预设点亮/恢复台灯（含专注期间按 `L`）
  - `shortcuts` 新增 1 项：`L` / `Shift+L` 映射、重复与修饰键忽略、`Alt+W, L` 仍为 `window-right`
  - 回归测试经变异验证：分别撤销 M2 阅读线回退、M4 鼠标 `pointerup` 忽略与触屏滑动阈值后，对应测试均失败
- `npm run build`：零错误、零体积警告。与审查提交 `a8b57b0` 对比：
  - 主入口 `index-*.js` **`284.27 kB`（gzip `91.56 kB`）**，原 `283.94 kB`，+0.33 kB，远低于 500 kB 上限
  - `AmbienceSettingsPanel-*.js` 独立按需分块 **`5.40 kB`（gzip `1.68 kB`）**，不变
  - `PdfViewer-*.js` `66.08 kB` → `67.27 kB`（+1.19 kB）；`en-*.js` `66.58 kB` → `66.78 kB`（+0.20 kB）
- `git diff --check`：通过
- **人工浏览器待验项（发布前烟雾检查）**：真实 Chromium 中台灯羽化边缘与 18px 圆角观感、200vmax 阴影在长文档快速滚动时的帧率（Performance 轨迹）、分屏遮罩在暗色主题下的对比度、真实触屏设备上标尺手柄拖动与注音长按/滑动区分、笔记本休眠唤醒后暖光即时刷新，以及 `follow-pointer` 在双栏论文上的跟随手感

**当前状态**：M1–M4 与次要问题已整改，回归测试与全量验证通过；待发布前完成上述人工浏览器烟雾检查。
