# LexiPDF 手机端与移动端体验全面优化计划

- **背景**：经全链路排查（覆盖 Web 主项目 `../src/` 与 Android 移植壳 `android-port/`），当前应用在手机端存在 **17 项** 影响核心阅读与批注体验的问题。其中多项问题同时影响手机浏览器 / PWA 及桌面窄窗（`<= 1639px` / `<= 950px`）。
- **协作范围调整**：经用户确认，本优化计划覆盖 **Web 主项目（`../src/`）的移动端/响应式根因修复** 与 **`android-port/` 原生桥接及壳层增强**；所有 Web 端移动端专属调整均通过 `isMobileViewport()`、`isNarrowReaderViewport()`、`compactTouchUi` 及 `@media (pointer: coarse)` / `@media (hover: hover)` 隔离，确保对桌面宽屏键鼠体验零破坏。

---

## 问题总览与解决方案映射

### 一、严重交互 Bug（P0）

| 编号 | 问题现象与根因 | 解决方案 | 所属轮次 |
| :--- | :--- | :--- | :--- |
| **M-01** | **底栏无法收起抽屉 + Android 返回键关不掉抽屉**：`MobileBottomBar` 点击当前激活项仅触发打开（`readerState.ts` 不做 toggle）；`android-port/src/bridge/domHelpers.ts` 优先点击 `.mobile-bottom-bar button[aria-expanded="true"]`，导致返回键死循环无法关闭抽屉。 | 1) `MobileBottomBar` 点击当前已展开的 tab 时调用 `setPreferences({ leftSidebarOpen: false })` / `setPreferences({ rightInspectorOpen: false })` 实现 toggle；<br>2) `domHelpers.ts` 优先匹配可见的 `.narrow-panel-close` 关闭按钮，再回退到底栏按钮。 | **Round 1** |
| **M-02** | **批注弹窗因软键盘弹出瞬间关闭**：`AnnotationPopover.tsx` 无条件监听 `window.resize` 关闭弹窗；Android `adjustResize` 与 `WindowInsetsCompat.Type.ime()` 弹键盘必触发 `resize`，导致无法在弹窗内输入评论。 | 对齐 `SelectionPopover.tsx`，仅在 `!compactTouchUi` 时监听 `window.resize` 关闭弹窗；移动端保留外部点击、下拉手势与滚动超过阈值关闭。 | **Round 1** |
| **M-03** | **批注工具紧凑菜单点选后不自动关闭**：`AnnotationTools.tsx` 紧凑菜单仅在 `event.detail === 0` 时调用 `dismiss()`，真机触屏和桌面鼠标单击（`detail === 1`）均不关闭菜单，浮层挡住正文。 | 紧凑菜单内单击任意工具立即切换并 `dismiss()`（连续标注锁定由顶部 `.tool-mode-banner` 中的「连续」按钮控制，不阻断正常切换）。 | **Round 1** |
| **M-04** | **窄屏浮层抽屉无遮罩，点外部无法关闭且穿透正文**：`<= 950px` 下左右抽屉为 `position: absolute` 浮层，无 backdrop，点 PDF 空白处不仅关不掉抽屉还会穿透误触沉浸模式/链接。 | 窄屏抽屉展开时在 `.workspace` 渲染 `.drawer-backdrop` 半透明遮罩（`z-index: 2`，抽屉提至 `z-index: 3`），点击遮罩立即关闭当前抽屉并阻止穿透。 | **Round 1** |
| **M-05** | **搜索结果 / 笔记 / 生词 / 双语段落跳转后抽屉不自动收起**：仅目录/缩略图/书签调用 `jumpToPage` 在窄屏收起抽屉，其余 4 个入口跳转后 `78vw–86vw` 抽屉仍遮挡正文。 | 在 `AnnotationsPanel`、`VocabPanel`、`PageBilingualPanel` 跳转后，若 `isNarrowReaderViewport()` 为真则自动收起右侧抽屉；`SearchPanel` 在手机屏（`isMobileViewport()`）点击结果后自动收起左侧抽屉（950px 窄窗保留搜索栏连续浏览）。 | **Round 1** |

### 二、Android 原生核心能力缺失（P0 / Phase 2）

| 编号 | 问题现象与根因 | 解决方案 | 所属轮次 |
| :--- | :--- | :--- | :--- |
| **M-06** | **无法从外部应用「用 LexiPDF 打开 / 分享到此应用」**：`AndroidManifest.xml` 仅声明了 `LAUNCHER`，未对接 `window.launchQueue`。 | 落地 `02-android-phase2-native-bridge.md` 模块 1：注册 `ACTION_VIEW` / `ACTION_SEND` + `LexiPdfIntentPlugin` 流式拷贝 `content://` + `launchQueueBridge.ts`。 | **Round 2** |
| **M-07** | **全部导出功能在 Android WebView 失效**：WebView 不支持 `<a href="blob:..." download>` 且通常无文件版 `navigator.share`。 | 落地 `02-android-phase2-native-bridge.md` 模块 2：接入 `@capacitor/filesystem` + `@capacitor/share`，实现 `navigator.canShare/share` 与 `blob:` 下载兜底桥接。 | **Round 2** |
| **M-08** | **WebDAV 云同步与无 CORS 头 AI 接口被拦截**：`CapacitorHttp.enabled = false` 且尚无选择性降级层。 | 落地 `02-android-phase2-native-bridge.md` 模块 3：实现 `corsFetchBridge.ts`，原生 `fetch` 优先保留 AI SSE 流式输出，遇到跨源预检/CORS 错误自动降级 `CapacitorHttp`。 | **Round 2** |

### 三、布局拥挤、表单挤压与触控可用性（P1）

| 编号 | 问题现象与根因 | 解决方案 | 所属轮次 |
| :--- | :--- | :--- | :--- |
| **M-09** | **顶栏超宽（21 个控件 > 850px）+ 桌面按钮冗余 + 单文档无关闭入口**：手机上高频功能被挤出右侧，顶栏还占着快捷键/专注模式/左右抽屉开关，且 `< 1200px` 隐藏 `.document-chip` 后单文档无法关闭。 | 移动端（`<= 760px`）精简顶栏：隐藏已由底栏承载的左右抽屉按钮及桌面快捷键/专注模式按钮，将次级工具归入溢出菜单，并在移动端提供明确的「关闭当前文档」入口。 | **Round 3** |
| **M-10** | **触控热区偏小（`18–26px`）**：便签标记 `20×20px`、划词色点 `22px`、侧栏按钮 `21–26px`、左侧 4 列分段栏拥挤。 | 通过 `@media (pointer: coarse)` 扩大移动端热区（便签标记 `32px` + 透明扩大点击区、划词底部操作与色点 `>= 36–40px`、侧栏/卡片常用图标 `>= 34px`），不破坏桌面端紧凑布局。 | **Round 1（基础热区）+ Round 3（精细化）** |
| **M-11** | **表单挤压与 `16px` 全局规则撑坏小控件**：`.provider-fields` 固定 2 列无单列断点；`annotations.css` 全局 `16px` 输入框撑爆 `75px` 宽颜色选择框和 `26px` 高书签输入框；`.native-import-banner` 不换行；底部浮层堆叠。 | `<= 580px` 下 `.provider-fields` 改为单列；为移动端 `select` / 书签输入框放宽 `min-height` 与 `max-width`；允许 `.native-import-banner` 换行；统一规划底部 Toast / 浮层纵向避让层级。 | **Round 1（表单/横幅）+ Round 3（浮层避让）** |
| **M-12** | **欢迎页首屏被拖拽框/大图占位 + 触屏粘滞悬停（Sticky Hover）**：手机上“拖拽 PDF”无意义且挤走最近文档；未用 `@media (hover: hover)` 导致点击后残留高亮。 | 触屏下禁用默认 tap highlight、用 `@media (hover: hover)` 隔离关键 hover 态并补齐 `:active` 反馈；移动端欢迎页隐藏桌面拖拽提示框、压缩示例卡片、优先呈现「打开 PDF + 最近文档」。 | **Round 1（触屏反馈/防粘滞）+ Round 3（欢迎页）** |

### 四、PDF 阅读、手势与选词体验（P1）

| 编号 | 问题现象与根因 | 解决方案 | 所属轮次 |
| :--- | :--- | :--- | :--- |
| **M-13** | **默认 `fit-page` + 固定 `24px` 页边距导致手机正文偏小**：移动端/横屏下 `fit-page` 留白过大，左右扣掉 `48px`。 | 移动端默认优先 `fit-width`（仅限首次无持久化偏好时），并按视口将移动端 `STAGE_INSET` 收敛为 `8px`–`12px`、`PAGE_GAP` 收敛为 `12px`，显著提高手机屏幕文字利用率。 | **Round 3** |
| **M-14** | **手势/区域标注/选词冲突 & 专注模式返回键遗漏**：区域标注 `touch-action: none` 锁死双指缩放；捏合松手闪烁；单点 280ms 延迟；专注模式无法通过 Android 返回键退出。 | 1) Round 1：Android 返回键补齐 `.focus-search-bar` 拦截，无浮层时点击 `.focus-restore-btn` 退出专注模式（保留 Web 端 `Shift+F` 专注契约）；<br>2) Round 3：区域标注支持双指穿透缩放/滚动，优化选词与缩放过渡及沉浸点击反馈。 | **Round 1（返回键）+ Round 3（手势/标注）** |

### 五、Android 系统集成与性能（P2）

| 编号 | 问题现象与根因 | 解决方案 | 所属轮次 |
| :--- | :--- | :--- | :--- |
| **M-15** | **深色冷启动闪白 + 沉浸模式未隐藏系统栏 + Android 9–14 横屏挖孔适配缺口**。 | 1) 增加 `values-night` 暗色启动屏背景并缩短冷启动停留；<br>2) `SystemBarsPlugin` 扩展沉浸模式联动隐藏/恢复系统状态栏与导航栏；<br>3) 为低版本 Android 补充 `LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES` 适配。 | **Round 4** |
| **M-16** | **触屏端 `maxActivePdfRuntimes: 1` 导致双文档切换重载 + >40 MiB 大文件重启无法恢复**。 | 根据 `navigator.deviceMemory` 或平板/大内存分级放宽至 2 个运行时；可选引入原生私有目录大文件缓存（Phase 3）。 | **Round 4** |
| **M-17** | **WebView 单词发音失效、外链未走 Custom Tabs、长读自动息屏**。 | 1) Android 端优先使用音频 URL，对缺失 `speechSynthesis` 给出原生 TTS 或静默隐藏无效按钮；<br>2) 外链接入 Custom Tabs（`@capacitor/browser`）；<br>3) 阅读页提供防息屏（`FLAG_KEEP_SCREEN_ON`）开关。 | **Round 4** |

---

## 分轮实施路线图

- **Round 1（立即执行）**：解决所有 P0 交互卡死 Bug 与高频破版——**M-01、M-02、M-03、M-04、M-05、M-10（基础热区）、M-11（表单与横幅）、M-12（触屏按压与防粘滞）、M-14（返回键与 `Esc` 退出专注模式）**。
- **Round 2**：落地 Android Phase 2 原生能力——**M-06（外部打开 PDF）、M-07（原生导出/分享）、M-08（选择性去 CORS）**。
- **Round 3**：深度重构移动端阅读视觉与手势——**M-09（精简手机顶栏 + 关闭单文档）、M-12（移动欢迎页重构）、M-13（移动端默认适合宽度与小边距）、M-14（双指缩放/区域标注/选词优化）**。
- **Round 4**：Android 原生质感与性能打磨——**M-15、M-16、M-17**。

---

## Round 1 验收标准

1. **Web 主项目**：`npm run typecheck`、`npm test`、`npm run build` 全部通过，且新增 Round 1 专项回归测试覆盖底栏 toggle、抽屉遮罩、软键盘 `resize` 保留批注弹窗、紧凑批注菜单单击关闭、4 处窄屏跳转自动收起抽屉、专注模式 `Escape` 退出。
2. **Android 移植工程**：`npm run typecheck`、`npm test`、`npm run sync:web` 全部通过，新增返回键覆盖测试（优先点 `.narrow-panel-close` 关闭抽屉、关闭 `.focus-search-bar`、退出 `[data-focus-mode="true"]`）。
3. **桌面端零回归**：现有全部桌面测试（包括宽屏侧栏、双击连续批注、`AnnotationPopover` 桌面 `resize` 关闭、专注模式浮层分层 `Escape`）100% 保持通过。
