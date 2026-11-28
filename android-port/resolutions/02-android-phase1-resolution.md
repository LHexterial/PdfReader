# Android Phase 1 架构审查与签收决议（ADR-Android-02）

- **日期**：2026-11-27
- **审查范围**：`android-port/` Phase 1 全部代码、脚本、Android 原生工程、单元测试与 Debug APK 构建产物
- **签收结论**：**通过签收（Approved）**，可启动真机试装或进入 Phase 2

---

## 1. 架构契约与 ADR-Android-01 合规性审查

| 审查项 | 实现位置 | 审查结果 |
| :--- | :--- | :--- |
| 主项目零侵入隔离 | `android-port/.gitignore`、`scripts/sync-web.mjs` | **通过**：所有新增文件、依赖、脚本、Gradle 缓存与 APK 产物均 100% 收敛在 `android-port/` 内，未修改主项目任何源码。 |
| 幂等 HTML 注入与执行顺序 | `scripts/html-injector.mjs`、`scripts/sync-web.mjs` | **通过**：采用 `parse5` AST 偏移注入，`android-bridge.js` 位于主模块 `<script type="module">` 之前，`android-shell.css` 位于 `</head>` 之前；暂存目录原子替换 `web-dist/`。 |
| Service Worker 抑制 | `src/bridge/swGuard.ts` | **通过**：仅在原生 Capacitor 环境生效，启动同步接管 `navigator.serviceWorker.register` 并在后台静默注销历史注册。 |
| Android 15 Edge-to-Edge 与三色系统栏联动 | `MainActivity.java`、`SystemBarsPlugin.java`、`src/bridge/statusBarSync.ts` | **通过**：API 35+ 通过 `WindowInsetsCompat`（`systemBars \| displayCutout \| ime`）与 `setNavigationBarContrastEnforced(false)` 避免遮挡与灰条；全版本通过 `WindowInsetsControllerCompat` 同步状态栏与导航栏亮/暗色图标，精确映射 `light`（`#f4f3ef`）、`sepia`（`#eae2d0`）、`dark`（`#141517`）。 |
| 硬件/手势返回键 4 级闭环 | `src/bridge/backButton.ts`、`src/bridge/domHelpers.ts` | **通过**：严格按 `dialog[open]`（`cancel` 事件 + 关闭按钮回退）→ 气泡/工具栏/沉浸态（向 `document.activeElement \|\| document.body` 派发冒泡 `Escape`）→ 移动端抽屉收起 → 根界面 2 秒双按退出（中/英双语提示）执行。 |
| 大文档稳定性与旧版 WebView 防护 | `AndroidManifest.xml`、`MainActivity.java` | **通过**：启用 `android:largeHeap="true"`、保留完整 `configChanges`（横竖屏/暗黑切换不重载）、`singleTask`、`adjustResize`、仅声明 `INTERNET` 权限；启动期校验 WebView 主版本（`< 110` 弹出非阻塞升级提示）。 |
| 纯阅读范围收敛 | 全部模块 | **通过**：未引入原生 TTS 朗读等冗余能力。 |
| Debug/Release 签名与 SDK 规格 | `android/variables.gradle`、`android/app/build.gradle`、`keystore.properties.example` | **通过**：`minSdk 26 / compileSdk 35 / targetSdk 35`，Debug 零配置构建，Release 预留 `keystore.properties` 与 `LEXIPDF_KEYSTORE_*` 环境变量签名入口。 |

---

## 2. 独立复核验证记录

在 `android-port/` 内独立复跑验证，全部通过：

1. `npm run typecheck` → **0 错误**
2. `npm test` → **4 个测试文件 / 26 项单元测试全部通过**（`sw-guard` 3、`html-injector` 4、`status-bar-sync` 5、`back-button` 14）
3. `npm run check:env` → **OpenJDK 21 + `~/Android/Sdk`（`platform-tools`、`platforms;android-35`、`build-tools;35.0.0`）全部 `[OK]`**
4. `npm run build:apk:debug` → **11s 离线构建成功**，`apksigner verify` 验签通过，产出 `release-artifacts/LexiPDF-debug.apk`（8.1 MiB）
5. 解包校验 `assets/public/index.html` → 确认 `android-bridge.js` 位于主模块脚本前、`android-shell.css` 位于 `</head>` 前，且包含完整 PDF.js 资源。

---

## 3. 备忘与后续建议

- 首次在无 Gradle 缓存的新机器上打包时，按脚本提示执行一次 `LEXIPDF_GRADLE_ONLINE=1 npm run build:apk:debug` 预热 `.tool-cache/gradle` 缓存，之后可全程离线构建。
- Phase 1 已签收完成；待真机试装确认或按需指令，即可交由 Codex CLI 实施 [Phase 2：外部打开 PDF、双层导出分享与选择性去 CORS](../plans/02-android-phase2-native-bridge.md)。
