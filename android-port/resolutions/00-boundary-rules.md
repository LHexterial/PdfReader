# Android 移植子项目边界与协作规范（ADR-Android-00）

## 1. 强隔离约束

1. **主项目只读原则**：根目录下的 `src/`、`tests/`、`plans/`、`resolutions/`、`public/`、`package.json`、`vite.config.ts`、`index.html` 在 Android 移植期间**禁止修改**。
2. **全部新增资产收敛于 `android-port/`**：
   - 移植方案与阶段计划：`android-port/plans/`
   - 技术决策与审查记录：`android-port/resolutions/`
   - 独立 Node/Capacitor 工程、Android 原生代码、Bridge 注入脚本与移植测试：均位于 `android-port/` 内。
3. **与主项目的契约接口**：
   - 静态产物输入：只读复制 `../dist/` 至 `android-port/web-dist/`；
   - 运行时注入点（零侵入主项目）：
     - 外部 PDF 打开 → 通过 `android-port` 注入的 `window.launchQueue` 实现与主项目 [pwa.ts](../../src/platform/pwa.ts) 对接；
     - 移动端文件分享 → 通过 `navigator.share` / `navigator.canShare` 桥接 `@capacitor/filesystem` + `@capacitor/share` 与主项目 [download.ts](../../src/utils/download.ts) 对接；
     - 跨域网络请求 → 通过 `CapacitorHttp` 透明接管 WebView 跨域 `fetch`；
     - 系统返回键与状态栏 → 在原生桥接脚本中监听 `@capacitor/app` 与 `.app-shell[data-theme]`。

## 2. 架构师与 Codex CLI 分工

- **架构师职责**：在 `android-port/plans/` 制定规格、把控主项目零侵入红线、审查 Codex CLI 产出的 `android-port/` 代码与构建产物，并在 `android-port/resolutions/` 记录审查结论。
- **Codex CLI 职责**：严格在 `android-port/` 目录内实现脚本、Bridge 注入层、Capacitor Android 工程与测试（绝不修改主项目文件）。
