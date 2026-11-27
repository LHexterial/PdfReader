# Phase 9 实现思路与架构审查记录（v0.4-a）

## 1. 架构师设计思路与分工

Phase 9 严格遵循「架构师规划与审查 + Codex CLI 全量实现」模式，围绕 **Android / iOS 触控精读体验、移动浏览器内存安全与跨端 PWA 兼容** 落地：

1. **平台抽象与移动内存预算 (`src/platform/runtime.ts`, `render.ts`, `PdfViewer.tsx`, `useReaderStore.tsx`)**：
   - `getPlatformKind()` 预留 `'web' | 'capacitor' | 'tauri'` 运行时契约；
   - 触控窄屏自动切换安全渲染预算（`maxDpr: 2`、`preloadMarginPx: 320`、`maxActivePdfRuntimes: 1`），防止 iPhone 3× 屏与多页预渲染触发 Safari / WKWebView 内存杀进程；
   - 桌面非触控端完整保留原有高规格渲染预算（`maxDpr: 3`、`800px`、3 活跃文档），零退化。
2. **局域网非 HTTPS 调试零崩溃 (`src/utils/sha256.ts`, `src/utils/id.ts`)**：
   - `sha256.ts` 在缺少 `crypto.subtle` 时无缝回退零依赖纯 TypeScript FIPS 180-4 实现（直接逐块读取原始 `Uint8Array`，不复制大 PDF 内存）；
   - 全仓裸调 `crypto.randomUUID()` 统一收敛为 `createId()`（带 `crypto.getRandomValues` UUID v4 降级）。
3. **原生手感手势与底部单手交互 (`useTouchGestures.ts`, `SelectionPopover.tsx`, `MobileBottomBar.tsx`)**：
   - 双指捏合缩放手势期仅做 `requestAnimationFrame` GPU `transform` 预览，松手后单次高清重绘并按中点补偿滚动偏移；
   - 触控端划词切换 `data-sheet="true"` 底部抽屉（彻底避开 iOS/Android 系统选词菜单遮挡，容忍 `<24px` 小幅滚动），配合 `MobileBottomBar`（`inert={immersive}` 保障无障碍焦点安全）、轻点中央沉浸模式、Safe Area 与 `visualViewport` 软键盘适配。

---

## 2. Codex CLI 委派与架构师独立审查结论

- **委派模型**：`codex-cli 0.169.0`（`gpt-6.2-sol`, `model_reasoning_effort = "high"`, `sandbox = workspace-write`）
- **架构师独立审查（PASSED）**：
  - 全仓 `rg -n "randomUUID" src/` 核查确认仅保留在 `src/utils/id.ts` 内部；
  - 集成测试实测确认捏合预览期不重绘 Canvas、底部抽屉小幅滚动与软键盘缩放不误关、轻点链接/标注不误触沉浸切换；
  - `index.html`、`manifest.webmanifest` 与 `dist/sw.js` 30 项预缓存路径全部对齐校验通过。
- **独立验证结果（ALL PASSED）**：
  - `npm run typecheck`：零错误通过
  - `npm run test`：**31 个测试文件、210 项测试全部通过**（含原有 187 项 + Phase 9 新增 23 项）
  - `npm run build`：生产构建 536ms 零错误、零警告通过，主入口 **`497.39 kB`**（`< 500 kB` 阈值内）。
- **架构师签收结论**：Phase 9 代码简洁稳健、测试覆盖全面、内存与无障碍细节到位，**审查通过并予以签收**。
