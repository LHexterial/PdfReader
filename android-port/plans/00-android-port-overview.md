# LexiPDF Android 移植总方案（已定稿 — 2026-11-27）

## 1. 目标与强隔离原则

在**完全不修改根目录 LexiPDF Web 主项目（`v0.4.0`）任何文件**的前提下（包括 `src/`、`tests/`、`plans/`、`resolutions/`、`package.json`、`vite.config.ts`、`index.html`、`.gitignore` 与 `.github/`），于 `android-port/` 子目录内建立独立的 **Android Capacitor 原生工程与零侵入桥接层**，产出可在 Android 8.0+ 手机与平板上直接安装的 `.apk`。

---

## 2. 已敲定的 6 项架构决策

| 编号 | 决策项 | 最终方案 |
| :--- | :--- | :--- |
| **D1** | 编译与出包方式 | **仅本地离线编译**：在本机 `~/Android/Sdk` 安装轻量 Android Command-line Tools（约 200 MB，复用已有 OpenJDK 21），100% 不触碰仓库根目录（含 `.github/`）。 |
| **D2** | 原生能力与分期 | **分两期稳步交付**：<br>• **Android Phase 1**：独立 Capacitor 工程、构建同步与 HTML 注入流水线、SW 抑制、状态栏主题联动、硬件返回键分级拦截、图标/启动屏、本地 Debug APK 出包验证；<br>• **Android Phase 2**：外部打开/分享 PDF（`ACTION_VIEW` / `ACTION_SEND` → `window.launchQueue`）、原生导出与分享（`@capacitor/filesystem` + `@capacitor/share` → `navigator.share`）、选择性 `CapacitorHttp` 去 CORS（保留 AI SSE 流式输出）。 |
| **D3** | 超大 PDF 缓存（>40 MiB） | **Phase 1–2 沿用主项目 40 MiB IndexedDB 缓存**：>40 MiB PDF 仍可正常打开流畅阅读；原生私有目录大文件持久化缓存留作后续 **Phase 3 可选增强**。 |
| **D4** | APK 签名与构建形态 | **Debug 优先 + 预留本地 Release 签名入口**：默认产出免密钥 Debug APK 快速真机测试；同时在 Gradle 预留 gitignored 的 `keystore.properties` / 环境变量 Release 签名配置，支持随时产出固定签名 Release APK（覆盖升级保留本地批注与生词本数据）。 |
| **D5** | 应用标识与兼容性 | 应用名 `LexiPDF`，包名 `io.lexipdf.app`，`minSdk 26`（Android 8.0+），`targetSdk 35`，支持手机竖屏与平板/横屏自由旋转。 |
| **D6** | 交付与协作节奏 | 架构师落盘 Phase 1 / Phase 2 详细计划并经用户审阅确认 → 安装本机轻量 Android CLI 工具 → 全部编码与测试交由 **Codex CLI** 在 `android-port/` 内实现 → 架构师逐项审查与真机/构建验签。 |

---

## 3. 零侵入架构设计与主项目契约

主项目（`v0.4.0`）已天然具备移动端触摸交互（Phase 9）及标准 Web 平台契约（Phase 6 & 10）。`android-port/` 仅通过**单向复制 `../dist/` 并在 `android-port/web-dist/index.html` 中于主入口 `<script type="module">` 之前注入独立编译的 `android-bridge.js`**，即可零侵入接管全部原生能力：

```text
../dist/ (主项目只读构建产物)
   │  scripts/sync-web.mjs（单向复制 + 注入 android-bridge.js & android-overrides.css）
   ▼
android-port/web-dist/ (Capacitor webDir，已加入 android-port/.gitignore)
   │  npx cap sync android
   ▼
android-port/android/ (标准 Gradle Android 工程，minSdk 26 / targetSdk 35)
   │  ./gradlew assembleDebug  (或 assembleRelease)
   ▼
android-port/release-artifacts/LexiPDF-<version>-debug.apk
```

### 主项目只读契约映射表

| 原生能力 | 主项目既有接口（只读，不修改） | `android-port/` 桥接实现 | 所属阶段 |
| :--- | :--- | :--- | :--- |
| 平台检测 | `src/platform/runtime.ts` → `window.Capacitor?.isNativePlatform?.()` | Capacitor 原生运行时自动提供 | Phase 1 |
| 禁用重复 SW 缓存 | `src/platform/pwa.ts` → `navigator.serviceWorker.register('./sw.js')` | Bridge 在启动前包装 `navigator.serviceWorker.register` 为 no-op 并清理旧 SW | Phase 1 |
| 状态栏与 Edge-to-Edge 同步 | `src/App.tsx` → `meta[name="theme-color"]` 与 `.app-shell[data-theme]`；`src/styles/app.css` → `--safe-*` | `MainActivity` 通过 `WindowInsetsCompat` 兼容 Android 15 强制 Edge-to-Edge，`MutationObserver` 联动状态栏与导航栏亮/暗色图标 | Phase 1 |
| 硬件/手势返回键 | `src/App.tsx` → `document` `keydown`（`Escape`）+ 原生 `<dialog open>` `onCancel` + 移动端底栏抽屉 | `@capacitor/app` `backButton` 精准 4 级拦截：`<dialog open>` `cancel` → 气泡/工具栏/沉浸态（派发 `Escape` 至 `document.activeElement \|\| document.body`）→ 移动端抽屉 → 双按退出 | Phase 1 |
| 外部打开/分享 PDF | `src/platform/pwa.ts` → `window.launchQueue.setConsumer(...)` | 原生插件 `LexiPdfIntentPlugin` 流式拷贝 `content://` 至私有缓存 + `Capacitor.convertFileSrc` 喂入 `window.launchQueue` | Phase 2 |
| 文件导出与系统分享 | `src/utils/download.ts` → `shareOrDownloadFile()` 与 `<a download="blob:">` | 双层桥接：`navigator.canShare` / `navigator.share` + `HTMLAnchorElement.prototype.click` `blob:` 兜底 → `@capacitor/filesystem` 写入 Cache + `@capacitor/share` 调起系统分享；取消抛出 `AbortError` | Phase 2 |
| 跨域请求去 CORS | `src/platform/sync.ts`（WebDAV `OPTIONS`/`GET`/`PUT`、Gist）与 `src/core/translation/`（AI/词典） | **选择性 `CapacitorHttp` 兜底**：先走原生 WebView `fetch` 保留 AI SSE `ReadableStream`，遇到跨源 `OPTIONS`（含 `Authorization`）或 CORS/网络失败自动切换 `CapacitorHttp`（正确处理 `204 No Content` 与 `redirect: 'error'`） | Phase 2 |

---

## 4. 实施路线与计划索引

1. **[Phase 1 实施计划：独立 Capacitor 壳与本地出包](./01-android-phase1-capacitor-shell.md)**
   - 建立 `android-port/` 独立工程、桥接构建流水线、状态栏与返回键能力、自动化单元测试、本机 Android CLI SDK 初始化及首个可装机 Debug APK 验证。
2. **[Phase 2 实施计划：原生文件互通与选择性去 CORS](./02-android-phase2-native-bridge.md)**
   - 实现外部 PDF 打开插件（无 OOM 流式桥接 `window.launchQueue`）、全量导出系统分享（`navigator.share` 桥接）、保留 SSE 流式输出的去 CORS 网络层，以及完整自动化测试与真机验收。
3. **Phase 3（可选/按需开启）**：超大 PDF（>40 MiB）私有目录持久化缓存增强、自动化签名发布脚本。

---

## 5. 目录隔离与 Git 追踪边界

- `android-port/` 维护独立的 `android-port/.gitignore`（严禁修改根目录 `.gitignore`）：
  - **纳入 Git 版本控制**：`android-port/README.md`、`plans/`、`resolutions/`、`package.json`、`package-lock.json`、`tsconfig.json`、`capacitor.config.ts`、`src/`、`scripts/`、`tests/`、`assets/`、`android/` 源码与 Gradle 配置（不含 build/local.properties）。
  - **严格忽略**：`node_modules/`、`web-dist/`、`release-artifacts/`、`android/.gradle/`、`android/app/build/`、`android/build/`、`android/local.properties`、`*.apk`、`*.aab`、`*.keystore`、`*.jks`、`keystore.properties`。
- 每次提交前必须执行 `git status -s`，确认根目录主项目零变更。
