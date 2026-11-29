# 架构审核决议：Android 分支跟进主项目多窗口分屏与 Firefox 级渲染引擎（ADR-Android-03）

- **日期**：2026-11-29
- **决议状态**：**PASSED（签发通过）**
- **合入基线**：`android` 分支已无冲突合并 `main` 至 `6763770`（合并提交 `b99d922`，包含 `9c4ac40` 多窗口分屏与精确滚动保存、`6763770` Firefox 级渲染/缩放/滚动性能优化）。
- **执行分工**：架构师审阅主项目并制定 [04-android-sync-v5-windows-perf.md](../plans/04-android-sync-v5-windows-perf.md) → **Codex CLI** 在 `android-port/` 内实施全部代码与单测变更 → 架构师逐行复审、退回补充边界修复、独立复核全量测试与离线 APK 构建验签。

---

## 1. 零侵入边界核查（ADR-Android-00）

- `git -C .. diff main -- ':!android-port'` 输出为空：主项目源码、测试与配置保持 **零修改**。
- 所有适配改动严格收敛于 `android-port/` 目录内。

---

## 2. 逐项代码审查结论

| 模块 | 文件 | 审查结论 | 说明 |
| --- | --- | --- | --- |
| 硬件加速配置 | `android/app/src/main/AndroidManifest.xml` | 通过 | `<application>` 显式启用 `android:hardwareAccelerated="true"`，并通过 `aapt2 dump xmltree` 在最终 APK 二进制 Manifest 中复核生效。 |
| 硬件返回键多窗口与抽屉适配 | `src/bridge/domHelpers.ts` | 复审通过 | 1) `escapeLayers` 纳入 `.window-chord-hint`（与主项目 `window` 捕获阶段的 `handleWindowChord` 完整对齐）；<br>2) `findWarmupSkipButton()` 优先匹配 `.reader-scroll[data-active-window="true"] .viewer-warmup-overlay button:not(:disabled)` 再回退全局；<br>3) `findExpandedDrawerButton()` 窄屏阈值由 `760px` 放宽至 `950px`；<br>4) **架构审查追加修复**：在 `> 950px` 横屏平板场景下识别 `.workspace[data-right="true"][data-inspector-overlay="true"] #reader-inspector button.narrow-panel-close:not(:disabled)`，确保返回键可关闭浮层右侧检查器且不误关停靠侧栏。 |
| 触控与多窗口样式增强 | `src/styles/android-shell.css` | 通过 | 1) `.zoom-step-presets button` 与 `.zoom-presets button` 触控高度提升至 `32px`，`.zoom-menu-panel` 启用平滑触控滚动与 `overscroll-behavior: contain`；<br>2) `.split-divider` 设 `z-index: 1`（位于窗格之上、`.drawer-backdrop` `z-index: 2` 之下），通过 `::after` 为 `vertical`/`horizontal` 两个方向扩展 `20px` 透明触控热区且保持 `6px` 视觉分割线；<br>3) `.window-winbar` 高度与 `flex-basis` 同步调整至 `32px`，`.window-actions .icon-button` 放大至 `28×28px`。 |
| 构建同步产物门禁 | `scripts/sync-web.mjs`<br>`scripts/verify-web-assets.mjs` | 通过 | 在原子替换 `web-dist/` 前校验 `staging/assets/` 同时存在 `pdf.worker` 与 `pdf.renderer` 脚本文件（`.js`/`.mjs`），缺失时报错中止且保留原有 `web-dist/`。 |
| 单元测试覆盖 | `tests/back-button.test.ts`<br>`tests/cors-fetch-bridge.test.ts`<br>`tests/verify-web-assets.test.ts` | 通过 | 新增覆盖：`.window-chord-hint`、多窗激活窗格预热跳过优先级、761/950px 窄屏抽屉、1200px 浮层检查器正/反例、同源 `pdf.worker`/`pdf.renderer` 直通原生 `fetch`、以及 `verifyWebAssets` 全场景校验。 |

---

## 3. 独立复核验证记录

1. **主项目只读构建**：`cd .. && npm run build` 成功产出最新 `../dist/`（含 `pdf.worker.min-CIqJB0yW.mjs` 与 `pdf.renderer.min-BblVeTCm.mjs`）。
2. **Android 类型检查**：`cd android-port && npm run typecheck` → 0 错误。
3. **Android 单元测试**：`cd android-port && npm test` → **9 个测试文件、59 项测试全部通过**（较 v0.4.0 新增 12 项测试）。
4. **离线 Debug APK 构建与验签**：`cd android-port && npm run build:apk:debug` → `BUILD SUCCESSFUL`，归档产物 `release-artifacts/LexiPDF-debug.apk`（`versionCode=2`、`versionName=0.4.1`，12 MB，SHA-256：`b4f8807648a2197ebaca779b4fb209daad3cbd33f059231f0a7dc93067447a63`）。
5. **APK 签名与包内容核验**：
   - `apksigner verify --verbose` → `Verifies`（APK Signature Scheme v2 = `true`）。
   - `unzip -l` 确认打包包含：
     - `assets/public/assets/pdf.worker.min-CIqJB0yW.mjs`（1,271,915 B）
     - `assets/public/assets/pdf.renderer.min-BblVeTCm.mjs`（121,785 B）
     - `assets/public/android-bridge.js`（77,039 B）
     - `assets/public/android-shell.css`（1,999 B）
   - `aapt2 dump xmltree` 确认二进制 `AndroidManifest.xml` 含 `android:hardwareAccelerated=true` 与 `android:largeHeap=true`。

---

## 4. 主项目审阅附注（仅供主线后续参考，本分支未触碰主项目）

- 审阅主项目 `src/components/viewer/usePageWarmup.ts`（第 86 行）时观察到：
  `const total = pages.length <= 20 ? pages.length : compactTouchUi ? 6 : 12;`
  在移动端（`compactTouchUi = true`）打开 13–20 页 PDF 时，首屏预热页数（13–20）会大于移动端位图缓存上限 `touchBitmapBudget.maxPages`（12），导致预热后半段淘汰包括第 1 页在内的前几页位图缓存。建议主项目后续将移动端判断提前为 `compactTouchUi ? Math.min(pages.length, 6) : pages.length <= 20 ? pages.length : 12`。
