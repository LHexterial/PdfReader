# Phase 14 实现思路与架构审查记录（v0.5-d）

## 1. 设计思路与实现摘要

Phase 14 按 [Phase 14 计划](../plans/14-phase14-reading-rhythm-and-touch.md) 交付“阅读节律与触控手感”：本机阅读会话追踪与每日目标环、会话结束卡（可存为图片）、20-20-20 护眼提醒、触控翻页热区与边缘调光、自动滚动、触感反馈，以及供 `android-port` 读取的只读 DOM 契约。v0.5 至此收官，版本号统一升至 `0.5.0`。贯穿始终的约束：

- **数据只在本机**：会话、目标、阅读速度、注释淡出计数与调光等级均不进入同步快照；工作区备份仅在勾选「包含阅读统计」时才写入 `readingStats`；
- **零 `PdfPage` Canvas 重绘**：目标环、结束卡、护眼卡、自动滚动胶囊、热区翻页、边界弹性与调光遮罩均为覆盖层或纯滚动，集成测试断言自动滚动与热区翻页期间第 1 页画布不重绘；
- `SessionEndCard`、`sessionImage`、`EyeRestCard`、`AutoScrollControl` 均为懒加载分包，共享的 `reading.css` 独立成块，主入口 `< 500 kB` 且零 Vite 警告；
- 无连续打卡（streak），没有任何可“失去”的东西；所有新提醒默认克制或关闭；
- 不改动 `android-port/`；不重新引入 Phase 12 已移除的环境白噪音。

### 1.1 整体架构

1. **会话状态机 (`src/core/reading/session.ts`)**：
   - `createSessionTracker({ now, createId, onEnd, onPageDwell })` 为纯逻辑、可注入时钟；`setContext` / `noteActivity` / `closeDocument` / `noteAnnotation` / `noteWord` / `tick` / `endAll` / `live()`；
   - 只有最近 `ACTIVE_WINDOW_MS = 90s` 内有滚动、点击或按键才累计有效时长；`IDLE_END_MS = 15min` 无操作结束（`endedAt` 取最后一次活动时刻）；切换文档时旧会话挂起 `SWITCH_GRACE_MS = 5min`，期间切回即续接；关闭文档 / 回到书桌立即结束；
   - 有效时长 `< 60s` 的会话不落库；按本地日期 `splitByLocalDay` 拆分 `byDay`，跨午夜的会话分别计入两天的目标；最多保留 200 条会话、每会话 50 个生词、首条高亮截断至 240 字符；
   - 页面停留改由会话追踪器的“可见时长”上报给 `readingPace.recordPageDwell`，移除了 Phase 11 独立的 `useReadingPaceTracker`，避免两套活动监听；
   - `dailyProgress` 对没有 `byDay` 的旧记录按时长比例分摊；`sanitizeSession(s)` / `sanitizeGoal` 用于备份导入清洗；`createEyeRestClock` 负责连续阅读计时（中断 5 分钟重置、稍后提醒 10 分钟）。
2. **会话存储 (`src/store/useReadingSessionStore.tsx`, `src/core/storage/db.ts`)**：
   - 模块级 `useSyncExternalStore` 外部存储；`settings` 表新增 `readingSessions`、`readingGoal` 两个键，`readingStatsStorage.addSessions` 在单事务内合并去重；
   - `useReadingSessionTracker` 在 `App` 中挂载一次：节流 1s 的 `pointerdown` / `keydown` / `wheel` / `touchstart` / 捕获阶段 `scroll` 与 `subscribeScrollActivity` 作为活动信号，15s 周期 `tick`，`visibilitychange` / `pagehide` 结算；新批注由 `freshAnnotationIds` 差分计数，新生词由最近 60s 创建的词条差分记录；
   - `publishLive` 仅在 `sameLive()` 判定有实际变化时才通知订阅者，打开文档列表以 `openKey` 作为依赖，杜绝渲染环；
   - 目标达成每天只庆祝一次（`localStorage` `lexipdf-goal-done-day`），触发 `haptic('success')` 与 2.5s 光晕；因闲置而结束的会话推迟到下一次活动时再弹出结束卡，避免读者回来时面对一张“过期”的卡片。
3. **目标环 (`src/components/reading/GoalRing.tsx`)**：1.5px SVG 圆角矩形环包裹 TopBar 页码胶囊与 MobileBottomBar 页码按钮，`pathLength = 100` + `strokeDashoffset` 绘制进度，仅在 `goalGlowAt` 后 2.5s 内播放光晕；附带视觉隐藏的“今日 N / M 分钟（页）”标签；目标为“关闭”时不渲染。
4. **会话结束卡 (`SessionEndCard.tsx`, `sessionFormat.ts`, `sessionImage.ts`)**：
   - 有效时长 `≥ 300s` 才显示；`sessionStats` 以 `Intl.NumberFormat` + `Intl.PluralRules` 输出“分钟 / 页 / 生词 / 标注”；首条高亮作为引文，最多 5 个生词芯片（点击 = 回到书桌外、打开生词本标签并聚焦该词条）；`Esc` 于捕获阶段关闭；
   - 「存为图片」懒加载 `renderSessionImage`。`OffscreenCanvas`（回退 `<canvas>`）绘制 1080×1350 PNG，按当前阅读主题取色，等待 `DM Sans` / `Newsreader` 字体（最长 1.5s）。`wrapText` 按字换行中日韩文本，拆分过宽的文件名与网址，并按画布宽度截断。结果交给 `shareOrDownloadFile`（移动端系统分享面板，桌面端下载）。
5. **护眼提醒 (`EyeRestCard.tsx`)**：默认关闭，可选 20 / 30 / 45 分钟。到点时 `.app-shell[data-eye-rest]` 使 `.workspace` 透明度降至 `0.85`，卡片 `role="status"` 带 20 秒倒计时环。挂载时立即捕获 `Esc`，其余卡外输入的监听延迟到 `setTimeout(0)` 后启用。读者可选择「稍后提醒」。结束卡显示期间不弹出。
6. **触控翻页热区 (`useTouchGestures.ts`, `PdfViewer.tsx`)**：
   - `tapZoneAt(bounds, x)`：左右各 `TAP_ZONE_RATIO = 22%`；优先级 链接热区 > 批注 / 批注浮层 > 未折叠选区 > 热区 > 中部沉浸点击；单击仍等待 240ms 双击窗口，双击照常缩放而不翻页；页面外的阅读区空白处同样生效；
   - `screen` 模式 `scrollBy(±0.9 × clientHeight)`（保留 10% 重叠，减少动效时为 `instant`）；`page` 模式 `goToPage(target, undefined, undefined, true, windowId)`；
   - 文档首尾 `bounceAtBoundary`：`.page-stack` 以 WAAPI 做 ±6px、260ms 的弹性并调用 `haptic('light', true)`，减少动效时仅震动。
7. **边缘调光 (`TouchDimmer.tsx`, `src/styles/rhythm.css`)**：仅在阅读区距右缘 28–64px 的条带内起手（避开系统返回手势与标记地图），120ms 内且 `|dy| > 2|dx|` 才接管，否则让位于原生滚动；下滑变暗、上滑变亮，半屏行程覆盖 `0–0.6` 全范围；HUD 显示“亮度 N%”，松手 800ms 后淡出；等级存于 `localStorage` `lexipdf-touch-dim`，下次启动恢复，从不同步。
8. **自动滚动 (`autoScrollState.ts`, `useAutoScroll.ts`, `AutoScrollControl.tsx`)**：
   - `createAutoScroller` 以 rAF 驱动，亚像素累加（`carry`）实现 10–240 px/s 匀速且长时间无漂移；帧间隔 `> 100ms` 直接跳过不补偿；每 250ms 检查一次是否被浮层阻挡；每步 `markPaneScrolling(paneId, 160)` 让预热沿滚动方向提前准备页面；到达末尾自动停止；
   - `useAutoScroll` 仅在活动窗格运行。触摸、滚轮、`PageUp/PageDown/↑/↓/Home/End`、阅读区内 `selectstart`、页面隐藏均同步暂停。批注 / 翻译浮层与 `dialog[open], .peek-card, .session-end-card, .eye-rest-card` 打开时暂停。关闭阅读器或切换文档时停止。
   - 控制胶囊：播放 / 暂停、速度滑杆（以“≈ N 行/分钟”显示，按当前缩放换算）、停止；3s 无操作收为小圆点，点圆点恢复并展开；速度按设备记忆（`lexipdf-auto-scroll-speed`）。
9. **触感反馈 (`src/utils/haptics.ts`)**：`light = 8ms`、`selection = 12ms`、`success = [10, 60, 18]`，同类 150ms 节流；需偏好开启、存在 `navigator.vibrate` 且为触控设备（由真实触摸触发的调用可传 `fromTouch` 跳过设备检测）；接入：选区底部抽屉弹出、书签添加、生词收藏、原位预览长按（替换 Phase 13 的直接 `vibrate(10)`）、目标达成、文档边界弹性。
10. **Android 契约与偏好**：`.app-shell` 输出 `data-reader-open`、`data-volume-keys`、`data-auto-scroll`（以及内部使用的 `data-eye-rest`）。浮层根类名统一为 `.peek-card`、`.session-end-card`、`.eye-rest-card`、`.auto-scroll-control`。护眼卡会先处理 `Esc`（Android 返回键桥接派发），后续按键可停止自动滚动。`AmbiencePreferences` 新增 `rhythm`、`tapZones`、`edgeDimmer`、`haptics`、`volumeKeys`，由 `sanitizeAmbience` 逐字段清洗。
11. **设置、i18n 与快捷键**：氛围设置面板新增「阅读节律」（目标类型 / 目标值滑杆 / 结束卡 / 护眼间隔 / 隐私说明）与「触控与手感」（翻页热区 / 边缘调光 / 触感 / 仅在 `html.lexipdf-android` 下显示的音量键翻页）两组；约 68 个新键中英文 100% 对齐且中文无句尾“。”；新增 `Shift + A`（开关自动滚动）与自动滚动激活时的 `Space`（暂停 / 恢复，焦点在按钮、链接、滑杆等控件上或按键重复时不拦截）。自动滚动关闭时，`Space + 拖动` 仍可平移阅读区。同步更新 `ShortcutsModal` 和 `README.md`。备份对话框新增默认不勾选的「包含阅读统计」，恢复时按替换 / 合并模式写入。
12. **触屏首次提示**：触屏设备在热区关闭时，首次打开文档会弹出一次性提示，指引到设置中开启翻页热区（`lexipdf-tap-zones-hint`）。

### 1.2 实现过程中发现并修正的问题

1. **渲染死循环**：`publishLive` 每次渲染都写入新对象，加上 `openDocumentIds` 每次渲染都是新数组，触发 “Maximum update depth exceeded”。改为 `sameLive()` 比较后才发布，依赖改为 `openKey` 字符串。
2. **切回文档的会话被误判闲置**：从挂起状态恢复的会话未刷新 `lastActivityAt`，回来不久即按闲置结束。`setContext` 在切回或离开书桌时同步更新活动时间。
3. **Phase 13 长按震动回归**：`haptic` 起初要求粗指针设备，导致在混合指针设备上长按预览不再震动。新增 `fromTouch` 参数，由真实触摸事件发起的调用跳过设备检测。
4. **中文句尾句号**：新增文案触发 Phase 13 的“中文词典无句尾 `。`”防回归测试，已逐条移除。
5. **实机：自动滚动胶囊压住检查器**（Vite 开发服务器 + 内置浏览器，桌面 1024 宽与 375×812 移动视口）：胶囊原按视口右下角 `fixed` 定位，桌面端打开右侧检查器时落在检查器面板上。`AutoScrollControl` 现测量活动 `.reader-scroll` 的右缘（`ResizeObserver` + `resize`），以 `--auto-scroll-pane-right` 让胶囊始终位于阅读窗格右下角；移动端仍位于底部栏上方。
6. **实机：氛围设置中四段选项换行**：「护眼提醒」有四个选项，沿用的三列网格导致「45 分钟」折到第二行。`.ambience-row .locale-segments` 改为按选项数自动分列。
7. **审计：滚动暂停与浮层层级**。选区监听改用 `selectstart`，输入暂停立即取消待执行的动画帧。护眼卡、即时结束卡和从闲置队列提升的结束卡在发布前同步暂停自动滚动。护眼卡捕获 `Esc` 时保留自动滚动的开启状态，打开的模态对话框优先处理该按键。
8. **审计：恢复阅读统计与连续计时**。备份恢复完成后重新读取 IndexedDB 中的会话与目标并刷新当日目标进度。云同步跳过此重载。可见性切换与输入更新活动时间之前先采样护眼时钟，避免把设备休眠或冻结的后台时间计入连续阅读。
9. **审计：图片标题换行**。过宽的文件名和网址优先在连字符、斜杠、下划线或句点后换行，过长片段按字符拆分。截断时将省略号计入行宽。
10. **审计：订阅与分屏**。工作区、顶栏、阅读器与氛围设置只订阅各自使用的状态字段，滚动帧直接读取最新速度。切换活动窗格会立即重新定位自动滚动胶囊，启动或恢复自动滚动会取消滚轮缓动。
11. **审计：触控冲突与入口文案**。已接管的调光手势拦截 `touchend`。触摸关闭预览时先让阅读区识别预览仍打开，避免同时翻页。边界弹性显式标记触控来源，README 的手机入口更新为 **View options**（⋯）。
12. **Chrome 验收：护眼卡布局与浮层重叠**。原弹性布局在 440px 卡宽下会把关闭按钮单独挤到下一行，截图 `09-eye-rest-card.png` 中可见自动滚动胶囊从卡片后露出。护眼卡用三列网格将倒计时环、文案与关闭按钮固定在同一行，稍后提醒按钮放在页脚右侧，兼顾 440px 桌面与 358px 移动卡宽及中英文文案。护眼卡或结束卡显示时，胶囊淡出并停止响应指针，同时保持挂载与 `data-auto-scroll="on"`，原有 `Esc` 层级照常生效。
13. **Chrome 验收：空格键冲突**。自动滚动激活时，`Space` 暂停或恢复滚动的同时会触发手形光标。现在 `useHandPan` 跳过已被处理的按键及自动滚动激活期间的空格键。按 `Esc` 停止自动滚动后，`Space + 拖动` 恢复平移。
14. **Chrome 验收：首次 Service Worker 接管导致整页刷新**。注册时记录页面是否已有控制器。首次 `controllerchange` 只记录接管，后续更新替换控制器时刷新一次。

---

## 2. 与计划的偏差说明

| 计划 | 实际 | 原因 |
| --- | --- | --- |
| `AutoScrollControl` 位于 `src/components/viewer/` | 位于 `src/components/reading/`，与结束卡、护眼卡共享懒加载的 `reading.css` | 三张浮层卡片样式共用，单独成块避免主样式膨胀；滚动逻辑 `useAutoScroll` / `autoScrollState` 仍在 `viewer/` |
| 移动端从底部栏「更多」进入自动滚动 | 放在 TopBar 紧凑模式的「视图选项」（⋯）菜单中 | 底部栏没有「更多」按钮，⋯ 菜单即移动端的更多入口，避免再加一个按钮 |
| 自动滚动关闭时，`Space` 保持浏览器默认翻屏 | 保留 `useHandPan` 的 `Space + 拖动` 平移操作 | 沿用 LexiPDF 已有的阅读器操作 |
| 结束卡统计“高亮”数量 | 统计全部新建标注（高亮、下划线、批注等），文案为“标注” | 只计高亮会让以下划线或便签为主的读者看到 0，与实际投入不符 |
| 边缘调光无独立开关 | 新增 `edgeDimmer` 开关（默认开启） | 部分读者习惯在右缘竖滑滚动，需要可关闭 |
| 护眼提醒与目标达成相互独立 | 目标光晕后 30s 内不弹出护眼卡，结束卡显示期间也不弹出 | 避免两个提示叠在一起 |
| 页面停留时长由 `readingPace` 自行追踪 | 由会话追踪器统一上报，移除 `useReadingPaceTracker` | 合并为一套活动监听，并保证“有效阅读”的口径一致 |
| 计划引用 `android-port/plans/05` 与 `android-port/resolutions/00-boundary-rules.md` | 主项目侧只输出 DOM 契约，`android-port/` 未改动 | 这两个文件在当前仓库中不存在；Android 端的桥接与版本号升级归属其独立计划 |

---

## 3. 验证结果

### 3.1 新增测试

- `tests/phase14ReadingSession.test.ts`（14 项）覆盖会话活跃计时、四种结束方式、挂起续接、落库时长与上限、跨午夜目标、数据清洗和备份范围。本次审计新增合并及替换恢复后重载会话、目标与进度的用例。
- `tests/phase14RhythmUi.test.tsx`（21 项）覆盖目标环、结束卡、图片导出与护眼提醒。本次审计新增结束卡与护眼卡同步暂停滚动、休眠与隐藏间隔、两种焦点下的 `Esc` 层级、长文件名和网址行宽，以及选择器订阅的用例。Chrome 验收修复新增卡片布局、胶囊隐藏与挂载状态的断言。
- `tests/phase14TouchAndAutoScroll.test.tsx`（19 项）覆盖翻页热区、调光、滚动节奏与暂停条件、触感、Android DOM 契约及画布零额外重绘。本次审计新增预览关闭和短距离调光不误翻页、滚轮缓动互斥、调速时阅读器零重渲染、分屏定位的用例，并加强 `selectstart` 同步取消动画帧及混合输入设备触感断言。Chrome 验收修复新增 `Space` 暂停和恢复、`Esc` 停止后恢复手形平移的回归用例。
- `tests/phase6Pwa.test.ts`（6 项）新增首次接管与已有控制器两种情况下的刷新用例，并检查阅读功能分块和共享样式均排除在应用外壳预缓存之外。
- `tests/shortcuts.test.tsx`：新增 `Shift + A` 与 `Space` 映射用例及速查表行断言；`tests/phase7Ui.test.tsx` 版本号断言更新为 `0.5.0`。

### 3.2 自动化验证（终验）

- `npm run typecheck` 执行 `tsc --noEmit`，退出码为 0，零诊断。中英文词典 700 个键完全对齐，中文句尾 `。` 为 0 处。
- `npm run test` 输出 `Test Files  62 passed (62)`、`Tests  778 passed (778)`，用时 8.15s，零失败、零警告。Phase 13 收尾为 721 项，本阶段累计新增 57 项，其中 Chrome 验收修复新增 4 项。
- `npm run build` 执行 `tsc -b && vite build`，退出码为 0。Vite 8.3.8 输出 `✓ 2504 modules transformed.` 和 `✓ built in 348ms`，零错误、零警告。主入口为 169.44 kB，低于 500 kB 上限。构建清单确认四个阅读功能分块和共享样式均在入口静态依赖之外。
- `git diff --check` 通过。

| 产物 | 体积 | gzip |
| --- | ---: | ---: |
| `index-B1RUuORX.js` | 169.44 kB | 55.90 kB |
| `index-DtmxYUbL.css` | 107.25 kB | 24.93 kB |
| `SessionEndCard-CYeUeVQS.js` | 4.38 kB | 1.93 kB |
| `sessionImage-DbiMsxoC.js` | 3.61 kB | 1.82 kB |
| `AutoScrollControl-Db3Kr2fO.js` | 3.01 kB | 1.32 kB |
| `EyeRestCard-GZc3TIl3.js` | 2.21 kB | 0.98 kB |
| `reading-BNkQ275W.css` | 5.44 kB | 1.68 kB |

### 3.3 初次实现时的浏览器检查（内置浏览器，Vite 开发服务器）

- 桌面：打开示例文档后 `data-reader-open="true"`、`data-volume-keys="off"`、`data-auto-scroll="off"`；设置分钟目标后页码胶囊出现目标环并计入当前会话；「阅读节律」「触控与手感」两组设置正常显示；`Shift + A` 开启自动滚动并显示胶囊，`Space` 暂停 / 恢复，`Esc` 停止并移除胶囊；控制台 0 错误。
- 移动视口（375×812，触控模拟）：底部栏页码按钮带目标环，边缘调光挂载，一次性热区提示已显示，⋯ 视图选项菜单中「自动滚动」可启动，3 秒后收为底部栏上方的小圆点。
- 环境限制：浏览器面板处于隐藏状态时 `requestAnimationFrame` 被节流至约 1 fps，按设计（> 100ms 的帧间隔不补偿）自动滚动在该状态下不前进；以手动驱动帧在真实 `.reader-scroll` 上验证 40 px/s 一秒恰好滚动 40px。真机触屏手势、震动与 Android 音量键仍需在设备上验收。
- 本轮 Chrome 验收修复已通过自动化回归测试，并在真实无头 Google Chrome 158（生产预览 `dist/`）复测通过：首次访问 SW 接管零误刷新（`navCount = 1, swControlled = true`）；自动滚动激活时 `Space` 仅切换暂停/继续且不触发 `data-pan="grab"`，`Esc` 停止后恢复手形平移；护眼卡在 1440×900 中文与 390×844 英文视口下页眉三列齐平、关闭按钮无孤立换行，显示期间自动滚动胶囊完全淡出避让（`opacity: 0`）并在首次 `Esc` 关闭护眼卡后自动恢复。

**签收状态**：实现与自动化验收完成，全部改动位于当前工作区待提交（提交时不要纳入未追踪的 `.claude/` 与 `android-port/` 目录）。
