# 架构验收决议：Android 分支跟进 Phase 11–12 沉浸氛围、性能优化与触屏深化（ADR-Android-04）

- **日期**：2026-12-07
- **决议状态**：**PASSED（验收通过）**
- **合入基线**：`android` 分支已合并 `main` 至 `1f140fe`（合并提交 `2384b2d`，仅解决 `plans/12-phase12-focus-atmosphere.md` 的 `add/add` 冲突并采纳主线移除声景后的终版），包含 Phase 11（阅读微交互、精确续读、章节进度、屏幕常亮）、Phase 12（阅读台灯、阅读标尺、傍晚暖光、静态纸纹、渐隐注音、氛围设置面板）及 Stage 1–3 懒加载/运行时/模块化优化。
- **实施规格**：[06-android-sync-phase11-12-touch.md](../plans/06-android-sync-phase11-12-touch.md)（并同步修订 [05-android-immersive-reading-bridge.md](../plans/05-android-immersive-reading-bridge.md) 聚焦后续 Phase 13–14 承接）。

---

## 1. 零侵入边界核查（ADR-Android-00）

- `git -C .. diff main -- ':!android-port'` 输出为 **0 行**：主项目源码、测试、脚本与配置保持 **100% 零修改**。
- 全部原生代码、桥接层、触屏样式、构建校验与单元测试均严格收敛于 `android-port/` 内。

---

## 2. 逐项交付清单

| 模块 | 文件 | 实现要点 |
| :--- | :--- | :--- |
| 原生阅读控制插件 | `android/app/src/main/java/io/lexipdf/app/ReaderControlsPlugin.java` | 新增 `LexiPDFReaderControls`（零新依赖、零新权限）：1) `setKeepScreenOn`；2) `haptic({ kind: 'light' \| 'selection' \| 'success' })` 基于 `WebView.performHapticFeedback`（遵守系统触摸振动设置，无需 `VIBRATE` 权限）；3) `setGestureExclusionRects` 接收 CSS 矩形并在 API 29+ 换算为物理坐标。 |
| Activity 生命周期与沉浸挖孔 | `android/app/src/main/java/io/lexipdf/app/MainActivity.java` | 1) 注册 `ReaderControlsPlugin`；2) 保存 `keepScreenOn` 状态，在 `onPause()` 清除 `FLAG_KEEP_SCREEN_ON`、在 `onResume()` 按需恢复；3) 兼容 Android 9–14（透传 Insets）与 Android 15（Edge-to-Edge），仅在沉浸态将 `displayCutout` dp 值注入 `--lexipdf-cutout-top/right/bottom/left`（正常态归零），既保 PDF 真全屏又让顶部浮层自动避让挖孔；4) 落地 `setWebViewGestureExclusionRects`。 |
| 屏幕常亮桥接 | `src/bridge/wakeLockBridge.ts`<br>`src/bridge/statusBarSync.ts`<br>`src/bridge/readerControls.ts` | 1) 移除 `statusBarSync.ts` 中基于 `isReaderActive()` 的硬编码常亮，彻底解除与 Phase 11 开关及 10 分钟空闲息屏的冲突；2) `wakeLockBridge.ts` 在 Android WebView 无条件覆写 `navigator.wakeLock`，支持哨兵引用计数、串行化原生状态同步、后台 `visibilitychange` 自动释放与 `'release'` 事件派发，优先走 `LexiPDFReaderControls` 并兼容回退 `LexiPDFSystemBars`。 |
| 硬件返回键补全 | `src/bridge/domHelpers.ts` | `escapeLayers` 新增 `.bookmark-ribbon-popover`，确保书签丝带重命名浮层优先响应返回键关闭；确认 `AmbienceSettingsPanel`（`<dialog open>`）走原生 `cancel` 事件关闭并补齐回归单测。 |
| 原生触感桥接 | `src/bridge/hapticsBridge.ts` | 1) 接管 `navigator.vibrate(pattern)` 并按 `light / selection / success` 映射（含 `150ms` 按类型节流与异常静默），为 Phase 14 `haptics.ts` 铺路；2) 提供克制的阅读关键点触感：书签丝带落下/收回、收藏生词（`.vocab-fly-chip` 与减少动效下 `.vocab-count-badge` 增长，避开初始挂载误触）、阅读标尺手柄开始拖动、轻点章节进度条。 |
| 触屏增强桥接 | `src/bridge/touchEnhancements.ts`<br>`src/bridge/index.ts` | 1) 监听 `.reading-ruler-handle` 挂载/拖动/视口变化，按帧合批同步至 Android `setGestureExclusionRects`（`≥ 56dp` 抓握高度覆盖右缘，卸载立即清空），避免拖动标尺误触系统侧滑返回；2) 为 `.chrome-progress-hit` 增加触屏点看章节剩余时间胶囊（2.5s 自动收起，再次点击/点外部/滚动/`Escape` 立即关闭）并触发 `light` 触感。 |
| 触屏与小屏样式 | `src/styles/android-shell.css` | 1) 沉浸态 `.chapter-card` 叠加 `--lexipdf-cutout-top` 避让前摄挖孔；2) `.reading-ruler-handle` 贴右缘不遮正文且通过 `::after` 扩展 `46×48px` 触控区；3) `.bookmark-ribbon` 保持 `18×36px` 视觉燕尾与焦点环不变同时扩充至 `40×44px` 点击区，放大浮层输入框与按钮；4) `.chrome-progress-hit` 居中扩大热区并支持 `[data-android-peek="true"]`；5) 放大主题菜单与 `AmbienceSettingsPanel` 开关/滑块/分段/时间输入，手机竖屏（`<= 760px`）自动转为贴底 Bottom Sheet。 |
| 同步产物门禁 | `scripts/verify-web-assets.mjs` | 除 `pdf.worker` / `pdf.renderer` 外，增补校验 `index.js`、`index.css` 及关键懒加载分包（`AmbienceSettingsPanel`、`coreLexicon`、`pageFigures`）。 |
| 单元测试覆盖 | `tests/wake-lock-bridge.test.ts`<br>`tests/haptics-bridge.test.ts`<br>`tests/touch-enhancements.test.ts`<br>`tests/status-bar-sync.test.ts`<br>`tests/back-button.test.ts`<br>`tests/verify-web-assets.test.ts` | 新增 3 个测试文件、补强 3 个既有测试文件，全量共 **12 个测试文件、73 项测试**（较 v0.4.1 新增 14 项）。 |

---

## 3. 独立复核验证记录

1. **主项目只读核验**：
   - `npm run typecheck` → 0 错误
   - `npm test` → **55 个测试文件、609 项测试全部通过**
   - `npm run build` → 成功产出 `../dist/`（主入口 `index-B-xvJkeV.js` `150.57 kB`，零 Vite 警告）
2. **Android 类型检查与单元测试**：
   - `cd android-port && npm run typecheck` → 0 错误
   - `cd android-port && npm test` → **12 个测试文件、73 项测试全部通过**
3. **离线 Debug APK 构建与验签**：
   - `cd android-port && npm run build:apk:debug` → `BUILD SUCCESSFUL`（10s），归档产物 `release-artifacts/LexiPDF-debug.apk`
   - 版本元数据：`package='io.lexipdf.app'`、`versionCode='3'`、`versionName='0.4.2'`、`targetSdkVersion='35'`
   - 大小与校验：`8.4 MB`，SHA-256：`aeb0590ed1e1870f2577614f1a9599eb1c6a3dbf1fcecf35546a4a0754c68d67`
   - `apksigner verify --verbose` → `Verifies`（APK Signature Scheme v2 = `true`）
   - `aapt2 dump xmltree` 确认 `android:hardwareAccelerated=true`、`android:largeHeap=true`，未新增 `VIBRATE` 等敏感权限
   - `unzip -l` 确认打包包含：
     - `assets/public/android-bridge.js`（96,997 B）
     - `assets/public/android-shell.css`（6,577 B）
     - `assets/public/assets/index-B-xvJkeV.js`（150,598 B）与 `index-BybBAReD.css`（101,717 B）
     - `assets/public/assets/pdf.worker.min-CIqJB0yW.mjs`（1,271,915 B）与 `pdf.renderer.min-BblVeTCm.mjs`（121,785 B）
     - `assets/public/assets/AmbienceSettingsPanel-C01jsTnM.js`（5,438 B）、`coreLexicon-D1j-576y.js`（70,438 B）、`pageFigures-4LpzXBUD.js`（7,559 B）
4. **真机手工验证建议清单**：
   - 全面屏手势导航设备上开启阅读标尺，贴右缘上下拖动确认不误触系统返回，而标尺上下方边缘仍可正常侧滑返回；
   - 挖孔屏手机进入沉浸模式跨章节滑动，确认章节卡片避开前摄挖孔且正文真全屏铺满；
   - 关闭「保持常亮」或静置超过 10 分钟后确认屏幕正常熄屏，切后台/回前台正常释放与恢复；
   - 手机竖屏打开「阅读氛围」确认呈底部抽屉形态、返回键可逐层关闭书签重命名浮层与氛围抽屉；
   - 系统关闭「触摸振动」后确认书签/生词/标尺均无振动，开启后手感克制细腻。

---

## 4. 主项目审阅附注（仅供后续 `main` 主线参考，本分支遵守零侵入未修改 `src/`）

1. **W-01 · 移动端静态纸纹开关无感知**：`src/App.tsx` 中 `data-paper-texture={paperTexture && !compactTouchUi || undefined}` 在手机端静音关闭了纸纹，但 Stage 2 已将纸纹替换为极轻量的 64×64 静态 PNG（3.1 kB，零 SVG 滤镜开销），且 `AmbienceSettingsPanel` 仍允许手机用户切换该开关。建议主线放开手机端静态纸纹（或在设置面板中明确禁用说明）。
2. **W-02 · 阅读台灯触屏滑动误切栏**：`src/components/viewer/ReadingLampLayer.tsx` 在 `follow-scroll` 模式下于 `pointerdown` 立即调用 `chooseColumn`，触屏开始上下滑动或双指缩放时也会先触发栏位切换。建议主线对 `pointerType === 'touch'` 改为单指低位移 `pointerup`（位移 `< 8px`）再切栏。
3. **W-03 · 移动端预热页数超预算 & 低内存事件监听**：沿用 `03-android-v5-sync-resolution.md` §4 的观察，`src/components/viewer/usePageWarmup.ts` 对 13–20 页 PDF 在移动端预热页数仍超过 `touchBitmapBudget`（12 页）；此外 `MainActivity.onTrimMemory` 派发的 `lexipdf:trim-memory` 事件目前尚无主项目监听方，建议主线后续接入释放非可见页位图与 `paragraphCache`。
