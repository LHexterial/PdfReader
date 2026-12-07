# Android 分支跟进计划：v0.5 沉浸式阅读的原生配合（音量键翻页、屏幕常亮与触感反馈）

- **日期**：2026-12-06
- **目标基线**：主项目完成 `plans/11` 至 `plans/14`（v0.5 沉浸式阅读系列）并合并至 `android` 分支后实施；可在 Phase 14 主项目侧 §2.8 DOM 契约合入后提前开发。
- **零侵入边界（ADR-Android-00）**：全部代码、样式与测试改动严格收敛于 `android-port/` 内，严禁修改上级主项目源码（`../src/`、`../tests/`、`../package.json`、`../vite.config.ts` 等）。主项目与本子项目之间**只通过** `.app-shell` 上的 `data-*` 属性、浮层类名与标准 Web API（`navigator.wakeLock`、`navigator.vibrate`、键盘事件）交互。
- **协作分工**：架构师制定本规格 → 贡献者在 `android-port/` 内编码与补充测试 → 架构师代码审查、独立复核全量测试与 APK 构建验签，并出具 `resolutions/04-android-v5-immersive-resolution.md`。

---

## 1. 主项目变更审阅摘要

1. **Phase 11（`plans/11-phase11-reading-delights-and-progress.md`）**：
   - 新增 `src/platform/wakeLock.ts`，在阅读视图可见时通过 `navigator.wakeLock.request('screen')` 保持常亮，10 分钟空闲自动释放；
   - 新增主题圆形扩散（View Transitions）、墨水高亮、书签丝带、生词飞入等微动效，统一受 `.app-shell[data-motion]` / `[data-delights]` 控制。
2. **Phase 12（`plans/12-phase12-focus-atmosphere.md`）**：
   - 新增环境声景（Web Audio 实时合成）并接入 `navigator.mediaSession`；新增阅读台灯 / 标尺 / 暖色 / 纸纹叠加层。
3. **Phase 13（`plans/13-phase13-peek-and-spatial-navigation.md`）**：
   - 新增原位预览卡片 `.peek-card`（长按内部链接 450ms 触发）、返回标记与边栏标记地图。
4. **Phase 14（`plans/14-phase14-reading-rhythm-and-touch.md`）**：
   - 新增触控翻页热区、边缘调光（起点避开右缘 `28px` 系统手势区）、自动滚动、会话结束卡 `.session-end-card`、护眼提醒 `.eye-rest-card`；
   - 新增 `src/utils/haptics.ts`，通过 `navigator.vibrate` 发出 `8ms / 12ms / [10, 60, 18]` 三种触感模式；
   - 暴露 DOM 契约：`.app-shell[data-reader-open]`、`[data-volume-keys="off|screen|page"]`、`[data-auto-scroll="on|off"]`。

---

## 2. Android 端待实施适配规格

### 2.1 原生阅读控制插件（`android/app/src/main/java/io/lexipdf/app/ReaderControlsPlugin.java`）

沿用 `SystemBarsPlugin` / `LexiPdfIntentPlugin` 的自研插件模式（**不引入新的 Capacitor 官方插件依赖**），在 `MainActivity.onCreate` 中 `registerPlugin(ReaderControlsPlugin.class)`：

1. **`setKeepScreenOn({ enabled: boolean })`**：在 UI 线程增删 `WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON`；`onPause` 时自动清除，`onResume` 时按最后一次 JS 请求恢复。
2. **`haptic({ kind: 'light' | 'selection' | 'success' })`**：调用 `bridge.getWebView().performHapticFeedback(...)`：
   - `light` → `HapticFeedbackConstants.CLOCK_TICK`；`selection` → `KEYBOARD_TAP`；`success` → API 30+ 使用 `CONFIRM`，以下回退 `LONG_PRESS`；
   - 遵循系统“触摸振动”设置（不使用 `FLAG_IGNORE_GLOBAL_SETTING`），**无需申请 `VIBRATE` 权限**。
3. **`setVolumeKeyPaging({ enabled: boolean })`** + 事件 `volumeKey`：
   - `MainActivity` 覆写 `dispatchKeyEvent`：仅当插件处于启用状态时，拦截 `KEYCODE_VOLUME_UP` / `KEYCODE_VOLUME_DOWN` 的 `ACTION_DOWN`（含长按重复）并通过 `notifyListeners('volumeKey', { direction: 'previous' | 'next', repeat })` 通知 JS，同时消费对应 `ACTION_UP`，避免弹出系统音量条；
   - 未启用时完全透传，音量键保持系统默认行为（声景播放时用户仍需调节媒体音量，因此仅在阅读视图且用户开启该偏好时拦截）。

### 2.2 屏幕常亮桥接（`src/bridge/wakeLockBridge.ts`）

- 运行时特性检测：若 WebView 已原生支持 `navigator.wakeLock`（以真机实测为准），**不做任何替换**；
- 否则注入最小 polyfill：`navigator.wakeLock.request('screen')` 调用 `setKeepScreenOn({ enabled: true })` 并返回符合 `WakeLockSentinel` 形状的对象（`released`、`type`、`release()`、`onrelease` 与 `'release'` 事件）；所有哨兵释放后才调用 `setKeepScreenOn({ enabled: false })`；
- `visibilitychange` 隐藏时按规范自动释放全部哨兵并派发 `'release'` 事件，确保主项目 `wakeLock.ts` 的“重新可见后重新申请”逻辑无差别生效。

### 2.3 触感桥接（`src/bridge/hapticsBridge.ts`）

- 用 `ReaderControlsPlugin.haptic` 替换 `navigator.vibrate`，按主项目 `haptics.ts` 约定的模式映射：单值 `≤ 10ms` → `light`，单值 `11–20ms` → `selection`，数组模式 → `success`，其余时长回退 `light`；`vibrate(0)` / `vibrate([])` 视为取消并直接返回 `true`；
- 替换函数保持 `(pattern: VibratePattern) => boolean` 签名并始终返回 `true`；插件调用失败静默忽略。

### 2.4 音量键翻页桥接（`src/bridge/volumeKeyBridge.ts`）

1. **启用条件**（`MutationObserver` 监听 `.app-shell` 的 `data-reader-open`、`data-volume-keys` 属性与浮层出现）：
   - `data-reader-open="true"` 且 `data-volume-keys !== "off"`，且当前无可见对话框（`dialog[open]`）与 `domHelpers.ts` `escapeLayers` 中任一浮层时，调用 `setVolumeKeyPaging({ enabled: true })`，否则 `false`；
   - 状态变化去抖 `50ms`，只在启用状态真正改变时调用原生方法。
2. **事件处理**：
   - `page` 模式：向 `window` 派发冒泡的 `KeyboardEvent('keydown', { key: ']' | '[' })`，复用主项目既有的“上一页 / 下一页”快捷键处理（与返回键桥接派发 `Escape` 的方式一致）；
   - `screen` 模式：合成键盘事件不会触发浏览器默认滚动，因此直接对激活窗口的滚动容器（优先 `.reader-scroll[data-active-window="true"]`，回退首个 `.reader-scroll`）调用 `scrollBy({ top: ±clientHeight × 0.9, behavior })`，`behavior` 在 `.app-shell[data-motion="reduced"]` 时为 `'instant'`，否则 `'smooth'`；
   - 长按重复事件（`repeat: true`）节流为每 `250ms` 最多一次翻页；
   - 自动滚动进行中（`data-auto-scroll="on"`）按下音量键时先派发 `Escape` 停止自动滚动，不翻页。

### 2.5 返回键与浮层（`src/bridge/domHelpers.ts`、`src/bridge/backButton.ts`）

- `escapeLayers` 补充 `.peek-card`、`.session-end-card`、`.eye-rest-card`、`.auto-scroll-control`、`.app-shell[data-auto-scroll="on"]`（返回键优先逐层派发 `Escape` 关闭这些浮层 / 停止自动滚动，而非触发退出提示）；
- 固定的原位预览卡片（Phase 13 §2.2 Pin）同样以 `.peek-card` 标识，返回键每次关闭最上层一个。

### 2.6 触控样式适配（`src/styles/android-shell.css`）

- 在 `html.lexipdf-android` 下：
  - `.peek-card` 操作按钮、声景胶囊与 `.auto-scroll-control` 的按钮与滑杆最小触控高度 `40px`；
  - 会话结束卡与护眼提醒卡底部留出 `env(safe-area-inset-bottom)` 与手势导航条间距；
  - 边缘调光 HUD 在横屏 / 折叠屏展开态下保持居中，不与 `.split-divider` 触控热区重叠。

### 2.7 桥接注册（`src/bridge/index.ts`）

- 在既有桥接初始化顺序中，于 `launchQueueBridge` 之后注册 `wakeLockBridge`、`hapticsBridge`、`volumeKeyBridge`（均须在主项目脚本执行前完成 `navigator` 层替换，由 `scripts/html-injector.mjs` 现有注入时机保证）。

### 2.8 可选（P2，本计划不强制）

- **系统窗口亮度调光**：将主项目边缘调光遮罩替换为 `WindowManager.LayoutParams.screenBrightness`，在 OLED 屏上更省电。需主项目新增 `data-touch-dim` 契约属性，待 Phase 14 发布后根据用户反馈再立项评估。

---

## 3. 验收标准

1. 主项目源码零变更（`git -C .. diff main -- ':!android-port'` 为空）。
2. `cd android-port && npm run typecheck` → 0 错误。
3. `cd android-port && npm test` → 全部测试通过，新增：
   - `tests/wake-lock-bridge.test.ts`：原生已支持时不替换；polyfill 的 `request` / `release` / `'release'` 事件；多哨兵引用计数；`visibilitychange` 自动释放；
   - `tests/haptics-bridge.test.ts`：振动模式到 `light / selection / success` 的映射、`vibrate(0)` 取消、插件异常静默；
   - `tests/volume-key-bridge.test.ts`：启用条件（阅读视图、偏好、对话框 / 浮层存在时禁用）与去抖；`page` 模式派发 `[` / `]`；`screen` 模式对激活窗口 `scrollBy` 且尊重 `data-motion="reduced"`；长按节流；自动滚动中先派发 `Escape`；
   - `tests/back-button.test.ts` 补充：`.peek-card`、`.session-end-card`、`.eye-rest-card` 与 `data-auto-scroll="on"` 时返回键派发 `Escape` 而非退出提示。
4. 主项目 `npm run build` 产出最新 `../dist/` 后，`cd android-port && npm run build:apk:debug` 成功离线构建并通过 `apksigner verify` 验签。
5. **真机验收（至少一台手势导航 Android 13+ 设备与一台三键导航设备）**：
   - 音量键在阅读视图翻页、在书桌与弹窗中恢复系统音量调节；
   - 阅读时屏幕不熄灭，空闲 10 分钟后按系统超时正常熄屏；
   - 长按选词、书签、收藏生词有细腻触感，系统关闭“触摸振动”后无触感；
   - 右缘边缘调光与系统返回手势互不误触。
6. `android-port/package.json` 与 `android/app/build.gradle` 版本升至 `versionName "0.5.0"`、`versionCode 3`，与主项目 Phase 14 版本收口一致。
