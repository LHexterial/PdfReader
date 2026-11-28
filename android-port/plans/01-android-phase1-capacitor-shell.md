# Android Phase 1 实施计划：独立 Capacitor 工程、核心壳桥接与本地出包

- **前置条件**：遵循 [ADR-Android-00 边界规范](../resolutions/00-boundary-rules.md)、[ADR-Android-01 架构评审决议](../resolutions/01-architecture-review.md) 与 [总方案](./00-android-port-overview.md)（D1–D6）。
- **核心目标**：在不修改主项目任何文件的前提下，在 `android-port/` 内搭建独立 Capacitor 工程与零侵入桥接层，实现状态栏主题同步与 Android 15 Edge-to-Edge 兼容、硬件返回键精准 4 级拦截、SW 重复缓存抑制、旧版 WebView 防白屏检测、应用图标/启动屏、Debug/Release 签名配置，并通过本机轻量 Android Command-line Tools 编译出首个可直接装机的 `LexiPDF` Debug APK。
- **实现分工**：架构师审定本计划 → 本机初始化轻量 Android SDK CLI（`~/Android/Sdk`）→ **Codex CLI** 在 `android-port/` 内完成全部代码、脚本与单元测试 → 架构师审查 diff、运行测试、验证 APK 产物并出具 `resolutions/02-android-phase1-resolution.md`。

---

## 1. 目标目录结构（全部位于 `android-port/` 内）

```text
android-port/
├── .gitignore
├── README.md
├── package.json                       # 独立依赖：@capacitor/core, @capacitor/cli, @capacitor/android, @capacitor/app, @capacitor/status-bar, @capacitor/splash-screen, esbuild, vitest, typescript
├── tsconfig.json
├── capacitor.config.ts                # appId: 'io.lexipdf.app', appName: 'LexiPDF', webDir: 'web-dist'
├── plans/
│   ├── 00-android-port-overview.md
│   ├── 01-android-phase1-capacitor-shell.md
│   └── 02-android-phase2-native-bridge.md
├── resolutions/
│   ├── 00-boundary-rules.md
│   └── 01-android-phase1-resolution.md  # Phase 1 审查完成后生成
├── scripts/
│   ├── sync-web.mjs                   # 1) 校验/可选构建 ../dist 2) 复制至 web-dist 3) esbuild 打包 bridge 4) 幂等注入 index.html
│   ├── html-injector.mjs              # 纯函数 HTML 注入器（便于单元测试覆盖）
│   ├── check-android-env.mjs          # 检测 JAVA_HOME / ANDROID_HOME / ~/Android/Sdk / sdkmanager / gradle 环境
│   └── build-apk.mjs                  # 一键 sync + cap sync android + gradlew assembleDebug / assembleRelease + 归档至 release-artifacts/
├── src/
│   ├── bridge/
│   │   ├── index.ts                   # Android 原生环境启动入口（仅在 Capacitor Android 原生环境激活）
│   │   ├── swGuard.ts                 # 抑制原生壳内 Service Worker 注册并注销残留 SW
│   │   ├── statusBarSync.ts           # 监听 meta[name="theme-color"] 与 .app-shell[data-theme] 联动系统状态栏
│   │   ├── backButton.ts              # 硬件/手势返回键分级策略 + 轻量二次返回退出提示 Toast
│   │   └── domHelpers.ts              # 纯函数：判定当前是否存在打开的弹层/抽屉/弹窗、提取主题色
│   └── styles/
│       └── android-shell.css          # 仅针对 Android 原生壳的轻量兜底样式（如退出提示 Toast、禁用异常 overscroll 闪烁）
├── tests/
│   ├── html-injector.test.ts          # 注入顺序、幂等性、缺失 <head>/<script> 错误处理测试
│   ├── sw-guard.test.ts               # SW 拦截与残留清理测试
│   ├── status-bar-sync.test.ts        # light/sepia/dark 主题映射与 MutationObserver 同步测试
│   └── back-button.test.ts            # 返回键分级响应（弹窗→抽屉→沉浸/焦点→双按退出）测试
├── web-dist/                          # [gitignored] 打包产物 + 注入后的桥接脚本
├── release-artifacts/                 # [gitignored] 归档输出的 .apk 文件
├── keystore.properties.example        # Release 签名配置模板（真实 keystore.properties 严格 gitignored）
└── android/                           # Capacitor 生成的标准 Android Gradle 工程
```

---

## 2. 技术规格与关键设计细节

### 2.1 本机轻量 Android SDK 准备（不污染项目仓库）

- 复用宿主已安装的 **OpenJDK 21**（`/usr/bin/java`）。
- 将官方 Android `commandlinetools-linux` 安装至用户目录 `~/Android/Sdk/cmdline-tools/latest`（完全在 Git 仓库外）。
- 仅安装编译必需的最小组件（约 200–350 MB，无需 Android Studio）：
  - `platform-tools`
  - `platforms;android-35`
  - `build-tools;35.0.0`
- `scripts/check-android-env.mjs` 自动按以下优先级探测 SDK：`ANDROID_HOME` → `ANDROID_SDK_ROOT` → `~/Android/Sdk`，并输出清晰诊断信息。

### 2.2 `capacitor.config.ts` 规格

```ts
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.lexipdf.app',
  appName: 'LexiPDF',
  webDir: 'web-dist',
  server: {
    androidScheme: 'https', // 使用 https://localhost，确保 crypto.subtle / IndexedDB / ES Modules 处于安全上下文
  },
  android: {
    adjustMarginsForEdgeToEdge: 'auto', // 兼容 Android 15 (targetSdk 35) 强制 Edge-to-Edge，防止顶栏/底栏遮挡
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 600,
      backgroundColor: '#f4f3ef',
      showSpinner: false,
    },
    CapacitorHttp: {
      enabled: false, // 明确关闭全局盲目劫持，避免破坏 AI SSE 流式响应（Phase 2 使用选择性调用）
    },
  },
};

export default config;
```

> **安全上下文优势**：设置 `server.androidScheme: 'https'` 后，WebView 运行在 `https://localhost`，使主项目既有的 Web Crypto API、IndexedDB、Clipboard API 与标准 ES Module 全部处于 Secure Context，且不会触发混合内容或非 HTTPS 降级限制。

### 2.3 构建同步与零侵入 HTML 注入（`scripts/sync-web.mjs` + `html-injector.mjs`）

1. 检查主项目 `../dist/index.html` 是否存在；若不存在或传入 `--rebuild-web`，在主项目目录以只读方式执行 `npm run build`（仅产出已 gitignored 的 `../dist/`，不改动主项目源码）。
2. 清空并复制 `../dist/` 全部静态产物至 `android-port/web-dist/`。
3. 使用 `esbuild` 将 `android-port/src/bridge/index.ts` 编译为单文件 IIFE 或 ESM 产物 `android-port/web-dist/android-bridge.js`（内联打包 `@capacitor/core`、`@capacitor/app`、`@capacitor/status-bar` 调用），并将 `src/styles/android-shell.css` 复制到 `android-port/web-dist/android-shell.css`。
4. 通过 `injectAndroidBridge(html)`（纯函数）对 `android-port/web-dist/index.html` 进行幂等注入：
   - 在 `</head>` 前注入 `<link rel="stylesheet" href="./android-shell.css" data-lexipdf-android-bridge="style" />`；
   - 在首个 `<script type="module"` **之前**同步注入 `<script src="./android-bridge.js" data-lexipdf-android-bridge="script"></script>`，确保在主项目 `main.tsx` 执行 `registerServiceWorker()` 和 `consumeLaunchQueue()` 之前，原生桥接已完成挂载！
   - 重复执行 `injectAndroidBridge(html)` 必须幂等，不产生重复标签。

### 2.4 Phase 1 原生桥接模块规格

#### A. Service Worker 抑制器（`src/bridge/swGuard.ts`）
- 仅在原生 Capacitor 环境（`Capacitor.isNativePlatform()`）生效。
- 拦截 `navigator.serviceWorker.register` 返回一个 resolved 的最小占位 Promise（不报错、不阻塞主应用），避免原生本地静态资源被 SW 二次缓存导致更新滞后。
- 若存在历史已注册 SW（`getRegistrations()`），后台静默执行 `unregister()`。

#### B. 状态栏/导航栏主题联动与 Android 15 Edge-to-Edge 适配（`src/bridge/statusBarSync.ts` + `MainActivity.java`）
- 主题映射（与主项目 `src/App.tsx` 第 33 行 `themeColors` 完全对齐）：
  - `light` / `#f4f3ef` → 背景色 `#f4f3ef`，`Style.Light`（浅底深色文字图标）
  - `sepia` / `#eae2d0` → 背景色 `#eae2d0`，`Style.Light`（暖纸浅底深色文字图标）
  - `dark` / `#141517` → 背景色 `#141517`，`Style.Dark`（深底浅色文字图标）
- 启动时立即读取 `<meta name="theme-color">` 与 `.app-shell[data-theme]` 应用一次，并通过 `MutationObserver` 持续监听属性变化自动更新，确保切换主题时状态栏零闪烁同步。
- **Android 15（`targetSdk 35`）强制 Edge-to-Edge 兼容**：
  - 不可仅依赖在 Android 15 已废弃/失效的 `StatusBar.setOverlaysWebView({ overlay: false })`；
  - 在 `capacitor.config.ts` 中启用 `android: { adjustMarginsForEdgeToEdge: 'auto' }`（或兼容版本时在 `MainActivity.java` 通过 `ViewCompat.setOnApplyWindowInsetsListener` 为 WebView 宿主容器应用系统栏 + IME insets 边距），同时通过 `WindowInsetsControllerCompat` 保持状态栏与底部导航栏图标随主题同步，避免 Android 15 顶部遮挡及旧机型双重留白。

#### C. 硬件/手势返回键精准 4 级拦截（`src/bridge/backButton.ts`）
监听 `App.addListener('backButton', () => ...)`，严格对齐主项目真实 DOM 与事件契约：
1. **优先级 1 — 原生模态对话框（`dialog[open]`）**：主项目 4 个弹窗（密码框、快捷键、备份同步、翻译设置）均采用原生 `<dialog open>` 且响应 `onCancel` 而非 JS 合成 `Escape`。检测最后一个可见 `dialog[open]`，对其派发 `new Event('cancel', { cancelable: true })`（若仍保持 `open` 且存在关闭按钮则回退关闭）。
2. **优先级 2 — 浮层气泡 / 工具模式 / 沉浸态**：检测打开的 `.selection-popover`、`.annotation-popover`、`.popover-panel`、`.tool-mode-banner` 或 `.app-shell[data-immersive="true"]`，向 **`document.activeElement || document.body || document`**（严禁仅派发到 `window`，因主项目 `App.tsx` 监听在 `document` 上）派发 `KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })`。
3. **优先级 3 — 移动端侧边抽屉**：检测 `.mobile-bottom-bar button[aria-expanded="true"]`（或移动端窄屏下的 `.workspace[data-left="true"]` / `.workspace[data-right="true"]`），触发对应已展开按钮点击以收起抽屉，确保不误退 App。
4. **优先级 4 — 根界面双按退出**：2000ms 内首次按返回键时，展示轻量底部提示（根据 `<html lang>` 自动双语：`再按一次返回退出 LexiPDF` / `Press back again to exit LexiPDF`）；2000ms 内再次按返回键则调用 `App.exitApp()`。

### 2.5 Android 原生工程配置（`android-port/android/`）

- `variables.gradle`：`minSdkVersion = 26`，`compileSdkVersion = 35`，`targetSdkVersion = 35`。
- `AndroidManifest.xml`：
  - `android:label="LexiPDF"`；
  - `<application>` 启用 `android:largeHeap="true"`，降低手机端渲染大体积高分辨率 PDF 时的 OOM 风险；
  - `MainActivity` 保留完整 `configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode"`（避免横竖屏切换或暗黑模式切换导致 WebView 重载丢失阅读位置！）；
  - 不锁定 `screenOrientation`，支持手机竖屏与平板/横屏自由旋转；
  - 遵循最小权限原则（仅声明 `INTERNET`）。
- **旧版 System WebView 防白屏检测（`MainActivity.java`）**：启动期通过 `WebViewCompat.getCurrentWebViewPackage(this)` 解析 WebView Chromium 主版本号，若低于 `110` 则弹出简洁提示对话框引导用户更新「Android System WebView」（避免 `pdfjs-dist` v6 在老旧内核上无声白屏）。
- **应用图标与启动屏**：以只读方式复用主项目 `../public/icons/icon-512.png` / `icon-192.png` 生成标准 Android `mipmap-*` 图标资源与启动屏背景（`#f4f3ef`）。
- **Debug + Release 签名预留**：
  - 在 `android/app/build.gradle` 中支持检测 `android-port/keystore.properties`（或环境变量 `LEXIPDF_KEYSTORE_PATH` / `LEXIPDF_KEYSTORE_PASSWORD` / `LEXIPDF_KEY_ALIAS` / `LEXIPDF_KEY_PASSWORD`）；
  - 未配置 keystore 时，`assembleDebug` 零配置直接成功；配置后 `assembleRelease` 自动使用固定签名打包。
  - 提供 `android-port/keystore.properties.example`（仅含占位注释，严禁存放任何真实密钥）。

---

## 3. 自动化测试与验收标准

### 3.1 单元测试（`cd android-port && npm test`）
- `tests/html-injector.test.ts`：验证桥接脚本注入位置（必须位于主模块 `<script type="module">` 之前）、样式注入、重复运行幂等性、以及异常 HTML 报错。
- `tests/sw-guard.test.ts`：验证原生环境下 `serviceWorker.register` 被安全接管、旧 SW 被注销；非原生环境不干扰。
- `tests/status-bar-sync.test.ts`：验证 `light` / `sepia` / `dark` 主题到状态栏颜色与图标亮暗风格映射、`MutationObserver` 动态更新与清理。
- `tests/back-button.test.ts`：验证 4 级返回键优先级——`dialog[open]` 派发 `cancel` 事件不退出、气泡/沉浸态向 `document.activeElement || document.body` 派发 `Escape`（可被 `document` 监听捕获）、移动端底栏已展开按钮触发收起、根界面首按提示双语 Toast、2 秒内二按调用 `exitApp()`、超时后重置状态。

### 3.2 构建与隔离验收标准
1. `cd android-port && npm run typecheck` → 0 错误。
2. `cd android-port && npm test` → 全部单元测试通过。
3. `cd android-port && npm run build:apk:debug` → 成功产出 `android-port/release-artifacts/LexiPDF-debug.apk`（体积合理、含有效签名与 `assets/public/android-bridge.js`）。
4. 仓库根目录执行 `git status -s` → **除 `android-port/` 外零文件修改、零新增未追踪文件**；主项目现有 241 项测试保持完全不受影响。
