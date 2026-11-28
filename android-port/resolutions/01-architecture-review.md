# Android 移植架构评审决议（ADR-Android-01）

- **日期**：2026-11-27
- **状态**：已定稿，作为 Codex CLI 实施 Phase 1 与 Phase 2 的补充强制约束

## 1. 产品范围收敛

- 围绕用户核心目标「**纯粹、顺手的文档阅读体验**」收敛：
  - **明确不做**：原生 TTS / 单词朗读桥接（`window.speechSynthesis` polyfill），保持原生层极简、零冗余复杂度。
  - **重点保障**：快速开书、横竖屏与大文档稳定阅读、Android 8–15 全面屏适配、系统返回键自然交互、外部打开 PDF 与导出/同步可靠可用。

## 2. 主项目源码核验后补齐的 5 项强制技术修订

1. **返回键契约修正（Phase 1）**：
   - 主项目全部 4 个模态弹窗使用原生 `<dialog open>`（响应 `cancel` 事件而非合成 `Escape` 键盘事件）；
   - 主项目全局快捷键监听绑定在 `document` 而非 `window`；
   - 因此返回键必须按 `dialog[open]`（派发 `cancel`）→ 气泡/工具栏/沉浸态（向 `document.activeElement || document.body` 派发 `Escape`）→ 移动端底栏抽屉（点击 `aria-expanded="true"` 按钮）→ 根界面双按退出 4 级执行。
2. **Android 15（`targetSdk 35`）Edge-to-Edge 兼容（Phase 1）**：
   - 不可仅依赖已废弃的 `StatusBar.setOverlaysWebView(false)`；需配合 Capacitor Edge-to-Edge 配置 / `WindowInsetsCompat` 与 `WindowInsetsControllerCompat` 同步状态栏和导航栏图标亮暗风格。
3. **大 PDF 阅读稳定性与旧版 WebView 兜底（Phase 1）**：
   - `AndroidManifest.xml` 启用 `android:largeHeap="true"`；
   - `MainActivity` 启动期检测 Android System WebView 主版本（`< 110` 给出友好升级提示），防范 `pdfjs-dist v6` 在陈旧内核白屏。
4. **平板 / 外接键鼠（DeX）导出兜底（Phase 2）**：
   - 除桥接 `navigator.share` / `navigator.canShare` 外，还需拦截 `HTMLAnchorElement.prototype.click` 的 `blob:` `download` 链接并路由至原生 Cache + Share 流程。
5. **WebDAV `OPTIONS` 与 `204 No Content` 修复（Phase 2）**：
   - 适配 `src/core/sync/webdavProvider.ts` 真实使用的 `OPTIONS` / `GET` / `PUT` 方法；
   - 将 `CapacitorHttp` 响应封装为 `Response` 时，对 `101`/`204`/`205`/`304` 状态码强制传 `body = null`，并保留 `disableRedirects: true` 防止 `redirect: 'error'` 安全边界被绕过。
