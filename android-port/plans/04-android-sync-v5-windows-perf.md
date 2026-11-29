# Android 分支跟进计划：同步主项目多窗口分屏与 Firefox 级渲染引擎（v0.4.0 → `6763770`）

- **日期**：2026-11-29
- **目标基线**：`android` 分支已合并 `main`（`9c4ac40` 多窗口分屏与精确滚动保存 + `6763770` Firefox 级渲染/缩放/滚动性能优化）。
- **零侵入边界（ADR-Android-00）**：全部代码、样式与测试改动严格收敛于 `android-port/` 内，严禁修改上级主项目源码（`../src/`、`../tests/`、`../package.json`、`../vite.config.ts` 等）。
- **协作分工**：架构师制定本规格 → **Codex CLI** 在 `android-port/` 内编码与补充测试 → 架构师逐行代码审查、独立复核全量测试与 APK 构建验签并出具 `resolutions/03-android-v5-sync-resolution.md`。

---

## 1. 主项目变更审阅摘要

1. **`9c4ac40`（精确滚动保存 + Neovim 风格多窗口分屏）**：
   - 引入 `ViewportAnchor` 精确保存与恢复每个 buffer/window 的像素或比例阅读位置；
   - 新增 `windowTree.ts`、`SplitWorkspace.tsx`、多窗口 `winbar`、拖拽分割线 `.split-divider`、TopBar 垂直/水平分屏按钮与 `Alt+W` 组合键提示胶囊 `.window-chord-hint`（触屏手机自动单窗回退）。
2. **`6763770`（Firefox 级流畅度重构）**：
   - 新增 PDF.js 独立渲染器 Worker（`pdf.renderer.min.mjs`）并在 `loadPdf.ts` 启用 `enableHWA: true`；
   - `PdfPage` 升级为双缓冲 Canvas（front/back）+ 异步空闲 `createImageBitmap` 捕获 + `MAX_CANVAS_PIXELS` 上限；
   - `scrollActivity.ts` 全局协调滚动/缩放/分屏拖拽与后台预热；
   - `TopBar` 的 `ZoomMenu` 新增缩放步长配置 `.zoom-step-setting`（`.zoom-step-presets` + 自定义步长输入）。

---

## 2. Android 端待实施适配规格（交由 Codex CLI 实现）

### 2.1 显式启用硬件加速（`android/app/src/main/AndroidManifest.xml`）
- 在 `<application>` 标签显式配置 `android:hardwareAccelerated="true"`，确保所有 Android 定制 ROM 的 WebView 均启用 GPU 硬件加速以匹配 `loadPdf.ts` 的 `enableHWA: true` 与双缓冲 Canvas / `ImageBitmap` 管线。

### 2.2 硬件返回键多窗口与平板窄屏适配（`src/bridge/domHelpers.ts` + `src/bridge/backButton.ts`）
- `escapeLayers` 补充 `.window-chord-hint`（平板/DeX 外接键盘进入 `Alt+W` 窗口组合键态时，按返回键优先派发 `Escape` 取消，不误触发退出提示）。
- `findWarmupSkipButton()` 在多窗口场景优先匹配当前激活窗格内的预热跳过按钮：先查 `.reader-scroll[data-active-window="true"] .viewer-warmup-overlay button:not(:disabled)`，再回退全局 `.viewer-warmup-overlay button:not(:disabled)`。
- `findExpandedDrawerButton()` 将抽屉关闭按钮的窄屏判定宽度由 `760px` 扩展为 `950px`（与主项目 `app.css` `@media (max-width: 950px)` 浮层抽屉断点完全对齐），确保 761–950px Android 平板/折叠屏按返回键同样能关闭浮层侧边栏。

### 2.3 新增控件的 Android 触控与小屏样式适配（`src/styles/android-shell.css`）
- **缩放菜单步长设置**：在 `html.lexipdf-android` 下增强 `.zoom-step-presets button` 与 `.zoom-presets button` 的触控最小高度（`min-height: 32px`），并确保 `.zoom-menu-panel` 在矮屏/键盘弹出时平滑内部滚动（`-webkit-overflow-scrolling: touch; overscroll-behavior: contain;`）。
- **平板/折叠屏多窗口分屏触控增强**：在 `html.lexipdf-android` 下为 `.split-divider` 增加扩展透明触控热区（`::after` 扩展至少 14px 拖拽热区，不改变 6px 视觉宽度），并将 `.window-winbar` 高度微调至 `32px`、`.window-actions .icon-button` 放大至 `28×28px` 便于手指操作。
- 保留既有对 `<= 760px` 手机竖屏 `.mobile-reader-redundant` / `.touch-only-hide` 的兜底隐藏及 `.viewer-warmup-panel` 保护。

### 2.4 同步脚本新增 PDF Renderer Worker 完整性校验（`scripts/sync-web.mjs`）
- 在原子替换 `web-dist/` 之前，校验 `staging/assets/` 内存在构建产出的 `pdf.worker` 与 `pdf.renderer` 脚本文件（若缺失直接抛出清晰错误中断同步），防止新渲染管线 worker 漏同步导致真机渲染失败。

### 2.5 单元测试补齐（`tests/`）
- `tests/back-button.test.ts`：
  - `.window-chord-hint` 存在时派发冒泡 `Escape`；
  - 多窗口同时存在多个 `.viewer-warmup-overlay` 时优先点击 `data-active-window="true"` 内的跳过按钮；
  - `761–950px` 窄屏（无 `.mobile-bottom-bar`、非 `data-mobile-reader`）展开抽屉时，返回键通过 `.narrow-panel-close` 关闭抽屉。
- `tests/cors-fetch-bridge.test.ts`：
  - 验证同源 `https://localhost/assets/pdf.renderer.min-test.mjs` 与 `pdf.worker.min-test.mjs` 直通原生 `fetch`、不走 `CapacitorHttp`。

---

## 3. 验收标准

1. 主项目源码零变更（`git -C .. diff main -- ':!android-port'` 为空）。
2. `cd android-port && npm run typecheck` → 0 错误。
3. `cd android-port && npm test` → 全部测试通过。
4. 主项目 `npm run build` 产出最新 `../dist/` 后，`cd android-port && npm run build:apk:debug` 成功离线构建并通过 `apksigner verify` 验签，且 `web-dist/assets/` 包含 `pdf.worker` 与 `pdf.renderer` 产物。
