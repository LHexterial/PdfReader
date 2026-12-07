# Android 分支跟进计划：v0.5 沉浸式阅读的原生配合（Phase 13–14 音量键翻页、浮层返回与收口）

- **日期**：2026-12-06（2026-12-07 随 Phase 11–12 同步更新）
- **目标基线**：Phase 11–12 相关的屏幕常亮桥接（`wakeLockBridge`）、原生零权限触感（`ReaderControlsPlugin.haptic` + `hapticsBridge`）、挖孔安全区注入及阅读标尺手势排除区已于 [06-android-sync-phase11-12-touch.md](./06-android-sync-phase11-12-touch.md)（`v0.4.2`）提前落地；本计划聚焦主项目完成 `plans/13` 至 `plans/14` 并合并至 `android` 分支后的剩余原生配合（音量键翻页、Phase 13–14 浮层返回键、触控样式及 `v0.5.0` 收口）。
- **零侵入边界（ADR-Android-00）**：全部代码、样式与测试改动严格收敛于 `android-port/` 内，严禁修改上级主项目源码（`../src/`、`../tests/`、`../package.json`、`../vite.config.ts` 等）。主项目与本子项目之间**只通过** `.app-shell` 上的 `data-*` 属性、浮层类名与标准 Web API（`navigator.wakeLock`、`navigator.vibrate`、键盘事件）交互。
- **协作分工**：架构师制定本规格 → 贡献者在 `android-port/` 内编码与补充测试 → 架构师代码审查、独立复核全量测试与 APK 构建验签，并出具 `resolutions/05-android-v5-immersive-resolution.md`。

---

## 1. 主项目变更审阅摘要

1. **Phase 11–12（已合入 `android` 并在 `v0.4.2` 完成原生适配）**：
   - `src/platform/wakeLock.ts` 已由 `wakeLockBridge.ts` + `ReaderControlsPlugin.setKeepScreenOn` 接管；
   - 阅读台灯、阅读标尺、傍晚暖光、静态纸纹与渐隐注音已完成触控与手势排除适配（原计划的环境声景已在主线 Phase 12 移出，不再实现）。
2. **Phase 13（`plans/13-phase13-peek-and-spatial-navigation.md`，待主线落地）**：
   - 新增原位预览卡片 `.peek-card`（长按内部链接 450ms 触发）、返回标记与边栏标记地图。
3. **Phase 14（`plans/14-phase14-reading-rhythm-and-touch.md`，待主线落地）**：
   - 新增触控翻页热区、边缘调光（起点避开右缘 `28px` 系统手势区）、自动滚动、会话结束卡 `.session-end-card`、护眼提醒 `.eye-rest-card`；
   - 新增 `src/utils/haptics.ts`，通过 `navigator.vibrate` 发出 `8ms / 12ms / [10, 60, 18]` 三种触感模式（已由 `v0.4.2` `hapticsBridge.ts` 预接管）；
   - 暴露 DOM 契约：`.app-shell[data-reader-open]`、`[data-volume-keys="off|screen|page"]`、`[data-auto-scroll="on|off"]`。

---

## 2. Android 端待实施适配规格（Phase 13–14 合入后实施）

### 2.1 扩展 `ReaderControlsPlugin.java` 与 `MainActivity.java`

在 `v0.4.2` 已建立的 `ReaderControlsPlugin`（已含 `setKeepScreenOn`、`haptic`、`setGestureExclusionRects`）基础上补充：

1. **`setVolumeKeyPaging({ enabled: boolean })`** + 事件 `volumeKey`：
   - `MainActivity` 覆写 `dispatchKeyEvent`：仅当插件处于启用状态时，拦截 `KEYCODE_VOLUME_UP` / `KEYCODE_VOLUME_DOWN` 的 `ACTION_DOWN`（含长按重复）并通过 `notifyListeners('volumeKey', { direction: 'previous' | 'next', repeat })` 通知 JS，同时消费对应 `ACTION_UP`，避免弹出系统音量条；
   - 未启用时完全透传，音量键保持系统默认行为。

### 2.2 屏幕常亮与触感桥接（已在 `v0.4.2` 落地，本阶段复核即可）

- `src/bridge/wakeLockBridge.ts` 与 `src/bridge/hapticsBridge.ts` 已在 `v0.4.2` 完成实现并接管 `navigator.wakeLock` 与 `navigator.vibrate`；Phase 14 落地 `src/utils/haptics.ts` 后需核对是否移除 `hapticsBridge.ts` 中与主项目重复触发的 DOM 兜底触感，避免双次振动。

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
  - `.peek-card` 操作按钮与 `.auto-scroll-control` 的按钮与滑杆最小触控高度 `40px`；
  - 会话结束卡与护眼提醒卡底部留出 `env(safe-area-inset-bottom)` 与手势导航条间距；
  - 边缘调光 HUD 在横屏 / 折叠屏展开态下保持居中，不与 `.split-divider` 触控热区重叠。

### 2.7 桥接注册（`src/bridge/index.ts`）

- 在既有 `wakeLockBridge`、`hapticsBridge` 之后注册 `volumeKeyBridge`。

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
6. `android-port/package.json` 与 `android/app/build.gradle` 版本升至 `versionName "0.5.0"`、`versionCode 4`，与主项目 Phase 14 版本收口一致。
