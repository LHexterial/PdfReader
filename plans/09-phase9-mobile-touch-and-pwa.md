# Phase 9 实施计划（v0.4-a）：Android / iOS 移动端触控内核、性能防护与跨端 PWA

## 1. 阶段目标

面向 **Android（Chrome / Edge / Firefox）与 iOS（Safari / 添加到主屏幕 PWA）** 深度重构移动阅读与精读体验，使 LexiPDF 在手机、平板与桌面端拥有一致优雅的 Warm Editorial Studio 质感，同时在架构层通过 `src/platform/` 预留未来平滑接入 Capacitor 原生壳的边界：

1. **防系统菜单冲突的底部抽屉划词交互（Bottom Sheet）**：
   - 在触控设备（`pointer: coarse` 或窄屏 `<= 760px`）上，长按选中 PDF 文本后不再弹出紧贴选区、极易与 iOS/Android 系统「拷贝/查询」气泡重叠的悬浮窗，而是平滑升起**底部半屏抽屉卡片（Bottom Sheet）**；
   - 支持单手拇指点选 5 色高亮、下划线、删除线、批注、生词收藏、发音、AI 语境精译与展开完整右侧面板，且微幅手指滚动不误关闭抽屉。
2. **原生手感双指捏合缩放与双击缩放**：
   - 支持双指捏合缩放（Pinch-to-Zoom）：缩放手势进行中用 GPU `transform: scale()` 实时跟手预览，松手后再触发一次精准的 PDF.js HiDPI 重绘并保持缩放中心稳定；
   - 支持双击 PDF 页面在「适合宽度（Fit width）」与「局部放大（约 1.75×）」之间平滑切换。
3. **沉浸阅读模式、底部单手导航栏与安全区适配**：
   - 补齐 `viewport-fit=cover`、`apple-mobile-web-app-capable`、`apple-touch-icon` 与 `env(safe-area-inset-top/bottom/left/right)`，完美适配 iPhone 灵动岛、刘海屏、底部手势条与 Android 全面屏；
   - 窄屏/触控阅读状态下，提供紧凑克制的**底部单手操作栏**（目录 / 翻译 / 笔记 / 生词 / 更多视图）与**轻点页面中央切换沉浸全屏**（自动隐藏/唤出顶栏与底部栏），并将弹窗与输入区绑定 `visualViewport` 防移动端软键盘遮挡。
4. **iOS / Android 内存与非 HTTPS 调试防护**：
   - 移动端自动启用低内存渲染配置：Canvas DPR 封顶 `<= 2`（防止 iPhone 3× 屏单页 48 MB 触发 Safari/WKWebView 杀进程白屏）、收紧 `IntersectionObserver` 预渲染窗口（`rootMargin: '320px 0px'`）、动态收紧多标签活跃 `PDFDocumentProxy` 上限至 `1`（或平板 `2`）；
   - 为 `src/utils/sha256.ts` 与 UUID 生成补齐纯 JS 兜底（当手机通过局域网 HTTP `http://192.168.x.x:5173` 访问本机 `vite --host` 时 `crypto.subtle` 不可用，兜底后仍可正常打开 PDF 与保存标注）。
5. **平台边界预留与静态 HTTPS 部署指引**：
   - 新增 `src/platform/runtime.ts`（统一封装环境探测 `isTouchDevice()`、`isMobileViewport()`、`isStandalonePwa()`、`getPlatformKind(): 'web' | 'capacitor' | 'tauri'` 与设备渲染预算 `getRenderBudget()`），为后续零侵入接入 Capacitor 原生壳做好抽象；
   - 补齐静态 HTTPS 部署配置说明（Cloudflare Pages / Vercel / GitHub Pages 及局域网调试指引），并保持 100% 中英双语（`src/i18n/`）与主入口 `< 500 kB` 零警告。

---

## 2. 核心模块与接口规格

### 2.1 运行时环境、渲染预算与加密兜底 (`src/platform/runtime.ts`、`src/utils/sha256.ts`、`src/utils/id.ts`)

1. **`src/platform/runtime.ts`**：
   ```ts
   export type PlatformKind = 'web' | 'capacitor' | 'tauri';

   export interface RenderBudget {
     maxDpr: number;
     preloadMarginPx: number;
     maxActivePdfRuntimes: number;
     compactTouchUi: boolean;
   }

   export function getPlatformKind(): PlatformKind;
   export function isTouchViewport(): boolean;
   export function isStandalonePwa(): boolean;
   export function getRenderBudget(): RenderBudget;
   ```
   - 桌面非触控环境保持现有高规格参数：`{ maxDpr: 3, preloadMarginPx: 800, maxActivePdfRuntimes: 3, compactTouchUi: false }`；
   - 移动窄屏/粗指针触控环境自动切换安全预算：`{ maxDpr: 2, preloadMarginPx: 320, maxActivePdfRuntimes: 1, compactTouchUi: true }`；
   - `getPlatformKind()` 探测 `window.Capacitor?.isNativePlatform?.()` 与 `window.__TAURI_INTERNALS__`，当前纯 Web/PWA 返回 `'web'`，为后续 Capacitor 阶段零改动衔接预留契约。

2. **`src/utils/sha256.ts` 纯 JS 兼容兜底**：
   - 优先使用 `globalThis.crypto?.subtle?.digest('SHA-256', bytes)`；
   - 当运行在非安全上下文（如手机访问局域网 HTTP `http://192.168.x.x`）导致 `crypto.subtle` 不可用时，无缝切换至经过标准向量验证的纯 TypeScript FIPS 180-4 SHA-256 实现（约 50 行，零外部依赖），输出与 WebCrypto 逐比特完全一致的小写 64 位十六进制哈希。
3. **`src/utils/id.ts`**：
   - 提供 `createId(): string`：优先 `crypto.randomUUID()`，非安全上下文降级 `crypto.getRandomValues` 构造标准 UUID v4（并替换核心 store 中裸调 `crypto.randomUUID()` 处，彻底杜绝局域网 HTTP 调试崩溃）。

### 2.2 移动端手势引擎 (`src/components/viewer/useTouchGestures.ts` & `PdfViewer.tsx`)

1. **双指捏合缩放（Pinch-to-Zoom）**：
   - 在 `.reader-scroll` 监听双指 `touchstart` / `touchmove` / `touchend`（或 Pointer Events 多点追踪）：
     - 捕获初始两指距离 `d0` 与中点 `(cx, cy)`；
     - 捏合过程中，仅对 `.page-stack` 应用轻量 CSS 视觉变换（`transform-origin` 对齐中点 + `transform: scale(ratio)`），**绝不在每帧触发 PDF.js Canvas 重绘**，保证 60fps 丝滑跟手；
     - 松手后将 `clampScale(scale * ratio)` 提交至 `setPreferences({ fitMode: 'manual', scale: nextScale })`，清除临时 CSS transform，并按中点比例补偿 `scrollLeft / scrollTop` 防止画面跳动。
2. **双击智能缩放与轻点沉浸全屏**：
   - 在非选区、非链接、非标注按钮区域：
     - **双击（间隔 `< 280ms` 且位移 `< 16px`）**：若当前为 `fit-width` 或 `fit-page`，切换为 `manual` `clampScale(effectiveScale * 1.65)`；若已放大，恢复 `fit-width`；
     - **单击（触控窄屏模式，且未产生文本选区、未点中链接/标注/工具）**：切换 `immersiveChrome`（隐藏/显示顶栏与底部单手栏），让手机阅读拥有无遮挡视野。
3. **动态内存预算接入 (`PdfViewer.tsx`, `render.ts`, `useReaderStore.tsx`)**：
   - `renderBitmap` 使用 `Math.min(dpr, budget.maxDpr)` 封顶物理像素密度；
   - `PdfViewer` 的 `IntersectionObserver` 使用 `rootMargin: `${budget.preloadMarginPx}px 0px``；
   - `useReaderStore` 的 LRU 活跃文档上限读取 `budget.maxActivePdfRuntimes`。

### 2.3 底部抽屉查词/标注（Bottom Sheet）与移动端底部单手栏

1. **`SelectionPopover.tsx` 触控自适应改造**：
   - 当 `compactTouchUi === true`（`pointer: coarse` 或视口宽度 `<= 760px`）时：
     - `.selection-popover` 切换为 `data-sheet="true"` 底部抽屉样式（固定贴合视口底边 + `padding-bottom: env(safe-area-inset-bottom)` + 顶部柔和拖拽把手提示 + 圆角上边 + 最大高度 `56dvh` 内部可滚）；
     - 放宽触控交互容忍度：触控端轻微滚动（`< 24px`）不立即关闭抽屉，仅当用户点击关闭按钮、点击抽屉外空白处或显式大跨度翻页滚动时收起，并同步兼容 iOS Safari 延迟触发的 `selectionchange` 事件；
     - 保留完整 5 色高亮（放大触控热区至 `32 × 32px`）、下划线、删除线、加批注、收藏生词、朗读、复制、AI 精译与「在翻译面板展开」动作。
2. **移动端底部单手导航栏 (`src/components/layout/MobileBottomBar.tsx`)**：
   - 仅在窄屏（`<= 760px`）且打开文档时渲染，高度 `52px + env(safe-area-inset-bottom)`，遵循毛玻璃暖纸风格：
     - 4 枚单手高频入口：**目录（Outline）** / **翻译（Translate）** / **笔记（Notes）** / **生词（Vocabulary）**，点击即展开对应侧栏抽屉（并自动互斥关闭另一侧栏）；
     - 1 枚快捷页码/沉浸指示，在 `immersiveChrome === true` 时随顶栏同步柔和滑出隐藏。
3. **软键盘与 Safe Area 适配 (`index.html`, `src/styles/app.css`, `src/styles/annotations.css`)**：
   - `index.html` 更新 viewport 为 `width=device-width, initial-scale=1.0, viewport-fit=cover`，新增：
     - `<meta name="apple-mobile-web-app-capable" content="yes" />`
     - `<meta name="mobile-web-app-capable" content="yes" />`
     - `<meta name="apple-mobile-web-app-status-bar-style" content="default" />`
     - `<meta name="apple-mobile-web-app-title" content="LexiPDF" />`
     - `<link rel="apple-touch-icon" href="./icons/icon-192.png" />`
   - 监听 `window.visualViewport` 动态写入 `--visual-viewport-height` CSS 变量，确保 iOS/Android 弹出软键盘填写批注、搜索或 AI 追问时底部抽屉与对话框始终完整可见不被键盘截断；
   - `.top-bar`、`.document-tabs`、`.reader-sidebar`、`.mobile-bottom-bar` 与 `.pwa-update-toast` 全面适配 `env(safe-area-inset-*)`。

### 2.4 i18n 与静态 HTTPS 部署文档

- 所有 Phase 9 新增提示与无障碍文案（底部栏按钮、沉浸模式提示、双击/捏合提示等）完整接入 `src/i18n/en.ts` 与 `src/i18n/zh-CN.ts`；
- 更新 `README.md` 增加「在 Android / iOS 手机上使用（PWA 添加到主屏幕 + Cloudflare Pages / Vercel / GitHub Pages 静态部署 + 局域网 `vite --host` 调试）」小节；
- `package.json` 保持 `0.4.0-alpha.1` 或随 Phase 10 合并升级至 `0.4.0`（本阶段可先升至 `0.4.0` 或保持语义清晰）。

---

## 3. 验收标准

1. **类型检查与零警告构建**：
   - `npm run typecheck` 零错误；
   - `npm run build` 零错误且**主入口保持 `< 500 kB` 零 Vite 体积警告**，`dist/sw.js` 与 `dist/manifest.webmanifest` 完整包含最新静态资源；
   - `src/i18n/en.ts` 与 `src/i18n/zh-CN.ts` 编译期 100% 键对齐。
2. **全量测试通过**：
   - 原有 29 个测试文件 / 187 项测试全部保持通过；
   - 新增 Phase 9 测试文件：
     - `tests/phase9MobileCore.test.ts`：
       - 纯 JS SHA-256 兜底与 WebCrypto 对空字节、ASCII、中文 UTF-8 与大二进制块产出逐字符完全一致的哈希；
       - `createId()` 在无 `crypto.randomUUID` 时的降级格式校验；
       - `getRenderBudget()` 在桌面端与触控窄屏端返回正确 DPR 封顶、预加载边距与活跃 PDF 上限；
       - 捏合缩放倍率计算、边界钳制（`MIN_SCALE..MAX_SCALE`）与缩放中心滚动偏移补偿纯函数测试；
     - `tests/phase9MobileUi.test.tsx`：
       - 触控窄屏下选中文本渲染 `data-sheet="true"` 底部抽屉且小幅滚动不误关闭；
       - 底部单手栏 `MobileBottomBar` 正确切换目录 / 翻译 / 笔记 / 生词且左右抽屉互斥；
       - 轻点页面中央切换沉浸模式（隐藏/恢复顶栏与底栏），点击链接/标注时不误触发沉浸切换；
       - 中英文切换下移动端新增组件文案全部正确渲染且不增加 `PdfPage` Canvas 重绘次数。
3. **分工与审查**：
   - 全量代码与测试由 **Codex CLI** 实现，架构师负责代码审查、实测验证与 `resolutions/09-phase9-resolution.md` 签收。
