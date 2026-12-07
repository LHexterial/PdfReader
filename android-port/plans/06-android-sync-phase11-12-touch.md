# Android 分支跟进计划：同步 Phase 11–12 沉浸氛围与触屏体验深化（v0.4.1 → v0.4.2）

- **日期**：2026-12-07
- **目标基线**：`android` 分支已合并 `main` 至 `1f140fe`（包含 Phase 11 阅读微交互/精确续读/章节进度、Phase 12 阅读台灯/标尺/傍晚暖光/纸张纹理/渐隐注音、以及 Stage 1–3 懒加载与运行时性能优化；注：主线 Phase 12 已移除环境声景）。
- **零侵入边界（ADR-Android-00）**：全部代码、样式、原生插件与测试改动严格收敛于 `android-port/` 内，严禁修改根目录主项目源码（`../src/`、`../tests/`、`../package.json`、`../vite.config.ts` 等），始终保证 `git -C .. diff main -- ':!android-port'` 为空。

---

## 1. 本阶段交付规格（已与需求方逐项对齐）

### 1.1 原生能力与 `MainActivity` 增强

1. **新增自研插件 `ReaderControlsPlugin.java`（注册名 `LexiPDFReaderControls`）**，在 `MainActivity.onCreate` 注册，零新增第三方 Capacitor 依赖、零额外权限：
   - `setKeepScreenOn({ enabled: boolean })`：委托 `MainActivity.setKeepScreenOn`，并在 `MainActivity` 中记录 `keepScreenOn` 状态，`onPause()` 自动清除 `FLAG_KEEP_SCREEN_ON`，`onResume()` 按需恢复。
   - `haptic({ kind: 'light' | 'selection' | 'success' })`：调用 `webView.performHapticFeedback(...)`：
     - `light` → `HapticFeedbackConstants.CLOCK_TICK`
     - `selection` → `HapticFeedbackConstants.KEYBOARD_TAP`
     - `success` → API 30+ `HapticFeedbackConstants.CONFIRM`，以下回退 `LONG_PRESS`
     - 不传 `FLAG_IGNORE_GLOBAL_SETTING`，严格遵循系统「触摸振动」设置，无需申请 `VIBRATE` 权限。
   - `setGestureExclusionRects({ rects: Array<{ left, top, right, bottom }> })`：API 29+ 将 CSS 像素矩形按 `displayMetrics.density` 转为 WebView 物理坐标，裁剪至 WebView 范围内并调用 `webView.setSystemGestureExclusionRects(...)`；空数组时清空排除区。
2. **沉浸态挖孔安全区 CSS 变量注入（`MainActivity.java`）**：
   - 沉浸模式下 PDF 保持真全屏铺满；原生读取 `WindowInsetsCompat.Type.displayCutout()`，仅在 `immersiveMode == true` 时将挖孔尺寸（dp）注入 `document.documentElement` 的 `--lexipdf-cutout-top/right/bottom/left`（退出沉浸态归零，避免与 Android 15 正常态 WebView 外边距重复累加），供 `.chapter-card` 等顶部浮层自动避让前摄挖孔。
   - 兼容 Android 9–14（API 28–34，透传 Insets 不阻断 `adjustResize`）与 Android 15（API 35+ Edge-to-Edge）。

### 1.2 核心桥接同步（`android-port/src/bridge/`）

1. **屏幕常亮桥接（`wakeLockBridge.ts` + `statusBarSync.ts`）**：
   - 移除 `statusBarSync.ts` 中基于 `isReaderActive()` 的硬编码 `setKeepScreenOn`，解除与 Phase 11「保持常亮」开关及 10 分钟空闲自动息屏的冲突。
   - 新增 `wakeLockBridge.ts`（在主项目脚本执行前安装），在 Android WebView 上无条件接管 `navigator.wakeLock`：
     - `request('screen')` 在 `document.visibilityState !== 'visible'` 时拒绝；可见时返回符合 `WakeLockSentinel` 形状的哨兵对象；
     - 维护活跃哨兵引用计数（`0 → 1` 开启、`1 → 0` 关闭），优先调用 `LexiPDFReaderControls.setKeepScreenOn`（回退 `LexiPDFSystemBars.setKeepScreenOn`）；
     - `visibilitychange` 进入后台时释放全部活跃哨兵并派发 `'release'` 事件与 `onrelease` 回调，使主项目 `src/platform/wakeLock.ts` 回到前台后自然重申。
2. **硬件返回键补全（`domHelpers.ts`）**：
   - `escapeLayers` 增补 `.bookmark-ribbon-popover`，确保打开页角书签重命名浮层时按返回键先派发 `Escape` 关闭浮层；
   - 验证并测试 `AmbienceSettingsPanel`（`<dialog open class="password-dialog ambience-dialog">`）通过 `findOpenDialog()` + `cancel` 事件关闭。
3. **原生触感桥接（`hapticsBridge.ts`）**：
   - 接管 `navigator.vibrate(pattern)` 映射至 `ReaderControls.haptic`（单值 `≤ 10ms` → `light`，`11–20ms` → `selection`，数组 → `success`，`0` / `[]` 静默忽略），为未来 Phase 14 的 `haptics.ts` 无缝铺路；
   - 提供克制的阅读关键点触感（同类型 `150ms` 节流）：书签丝带落下/收回（`.bookmark-ribbon[data-state="dropping"|"leaving"]`）、收藏生词（`.vocab-fly-chip` 出现或 `.vocab-count-badge` 计数增长）、阅读标尺开始拖动（`.reading-ruler-handle` `pointerdown`）以及轻点章节进度条查看剩余时间。
4. **触屏增强桥接（`touchEnhancements.ts`）**：
   - **标尺手势排除区同步**：监听 `.reading-ruler-handle` 挂载、位置变化与窗口尺寸变化，按帧合批将其贴右缘约 `56px` 高的抓握区域上报至 `setGestureExclusionRects`；标尺关闭或隐藏时立即清空。
   - **章节进度条触屏点看**：点击 `.chrome-progress-hit` 切换 `data-android-peek="true"` 展示 `.chrome-progress-tooltip`（2.5s 自动关闭，滚动或外部点按立即收起）并触发 `light` 触感。

### 1.3 触屏与小屏样式适配（`android-port/src/styles/android-shell.css`）

1. **阅读标尺手柄**：保持贴右缘（不遮挡窄屏正文），扩大视觉与隐形 `::after` 触控区至 `≥ 44×48px`，并适配横向挖孔偏移。
2. **沉浸态章节卡片避让挖孔**：`.app-shell[data-immersive="true"] .chapter-card` 叠加 `var(--lexipdf-cutout-top, 0px)`。
3. **书签丝带与重命名浮层**：保持视觉丝带 `18×36px`（`::before`）与内嵌焦点环（`:focus-visible::after`）不变，同时把点击热区扩大至 `40×44px`；浮层输入框提升至 `38px / 15px`、按钮 `min-height: 38px`。
4. **章节进度条命中区与点看态**：`.chrome-progress-hit` 居中扩大命中高度，支持 `[data-android-peek="true"]` 展示提示胶囊。
5. **氛围设置面板与主题菜单**：
   - 手机竖屏（`<= 760px`）下 `.ambience-dialog` 转为底部抽屉（Bottom Sheet：贴底全宽、顶部圆角 `18px`、安全区底距）；平板（`> 760px`）保持居中弹窗；
   - 放大开关（`36×20px`）、整行切换按钮（`44px`）、滑块手柄（`22px`）、分段按钮（`38px`）、时间输入（`40px`）；主题 `.popover-panel` 限制最大高度并启用流畅触控滚动。

### 1.4 构建同步门禁与版本升级

- `scripts/verify-web-assets.mjs`：除 `pdf.worker` / `pdf.renderer` 外，补充校验入口脚本/样式及新增关键懒加载分包（`AmbienceSettingsPanel`、`coreLexicon`、`pageFigures`）。
- 版本号同步升至 **`0.4.2`**（`versionCode 3`）。

---

## 2. 验收标准

1. 主项目源码零修改（`git -C .. diff main -- ':!android-port'` 输出为空）。
2. Web 主项目 `npm run typecheck && npm test && npm run build` 全部通过。
3. Android 子项目 `npm run typecheck && npm test` 全绿（新增 `wake-lock-bridge.test.ts`、`haptics-bridge.test.ts`、`touch-enhancements.test.ts`，并补齐 `status-bar-sync.test.ts`、`back-button.test.ts`、`verify-web-assets.test.ts`）。
4. `cd android-port && npm run build:apk:debug` 离线构建成功并通过 `apksigner verify` 验签，APK 内含全部懒加载分包、`android-bridge.js`、`android-shell.css`。
5. 出具 `android-port/resolutions/04-android-phase11-12-sync-resolution.md` 并附注主项目侧待后续主线跟进的跨端触屏观察项（W-01 ~ W-03）。
