# Phase 1 实施计划：核心 PDF 阅读器引擎与编辑级 UI 骨架

## 1. 阶段目标

完成项目工程初始化与 Phase 1 核心能力交付：用户打开应用后可以拖拽/选择本地 PDF 或一键加载内置英文示例 PDF，享受流畅的 HiDPI 阅读、精准文本选择、目录跳转、缩略图浏览、全文搜索、缩放/旋转/双页模式、三套阅读主题以及最近文档持久化。

---

## 2. 技术栈与工程配置

- **项目目录**：`/home/LXshow/Projects/PdfReader`
- **依赖选型**：
  - `react`, `react-dom` (React 19)
  - `vite`, `@vitejs/plugin-react`, `typescript`
  - `tailwindcss`, `@tailwindcss/vite`（Tailwind CSS v4，零配置高效率）
  - `pdfjs-dist`（使用 Vite 本地 worker URL：`new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()`，严禁依赖外部 CDN）
  - `pdf-lib`（本阶段用于生成内置示例 PDF，Phase 3 用于标注写回）
  - `lucide-react`（统一线性图标体系，strokeWidth=1.75）
  - `idb`（IndexedDB 强类型封装）
  - `vitest`, `jsdom`, `@testing-library/react`（单元测试）
- **npm scripts**：
  - `dev`: `vite`
  - `build`: `tsc -b && vite build`
  - `typecheck`: `tsc --noEmit`
  - `test`: `vitest run`

---

## 3. 核心模块与接口规格

### 3.1 领域模型 (`src/types/`)
- `src/types/pdf.ts`：
  - `ReadingTheme = 'light' | 'sepia' | 'dark'`
  - `ViewMode = 'single' | 'double'`
  - `FitMode = 'manual' | 'fit-width' | 'fit-page'`
  - `OutlineItem = { id: string; title: string; pageNumber: number | null; items: OutlineItem[] }`
  - `SearchMatch = { id: string; pageNumber: number; matchIndex: number; snippet: string; query: string }`
  - `PdfDocumentMeta = { id: string; name: string; size: number; numPages: number; lastPage: number; lastOpenedAt: number; scale?: number }`
- `src/types/index.ts`：统一导出，并为 Phase 2（Translation/Vocab）与 Phase 3（Annotation）预留类型扩展位。

### 3.2 PDF 引擎核心 (`src/core/pdf/`)
1. `pdfWorker.ts`：集中配置 `GlobalWorkerOptions.workerSrc`，确保开发与构建环境均离线稳定运行。
2. `samplePdf.ts`：使用 `pdf-lib` 动态生成一份 4 页排版精致的英文技术读物《The Architecture of Modern Document Intelligence》（含清晰章节标题、丰富学术词汇与多段正文），返回 `Uint8Array`，同时提供回退目录结构，确保零门槛体验。
3. `outline.ts`：递归解析 `pdfDoc.getOutline()`，将 `dest`（命名目的地或显式引用）解析为 1-based 页码。
4. `search.ts`：提取各页文本并执行不区分大小写的全文检索，生成带上下文前后文的 `SearchMatch[]`，支持按页聚合与上下匹配跳转。
5. `zoom.ts`：纯函数计算 `fit-width` / `fit-page` 缩放倍率（兼容单页/双页与 90°/270° 旋转后的页面宽高交换）并夹紧在 `[0.5, 3.0]`。

### 3.3 存储层 (`src/core/storage/`)
- `db.ts`：基于 `idb` 建立 `lexipdf-db`（版本化设计，预留 `documents`、`documentBlobs`、`annotations`、`vocab`、`translationCache`、`settings` 6 个 object store）。
- Phase 1 实现最近文档列表读写、PDF 二进制缓存（单文件 ≤ 40MB 自动缓存，超出仅保存元数据）以及阅读进度（`lastPage`）与用户主题/视图偏好持久化。

### 3.4 状态管理 (`src/store/useReaderStore.tsx`)
- 使用轻量化 React Context + `useReducer`（或干净的模块化自定义 hooks）管理：
  - 当前打开文档 (`pdfDoc`, `docMeta`, `rawBytes`)
  - 视图状态 (`currentPage`, `scale`, `fitMode`, `rotation`, `viewMode`, `theme`, `darkPdfInvert`)
  - 导航与面板状态 (`leftSidebarOpen`, `leftTab: 'outline' | 'thumbnails' | 'search'`, `rightInspectorOpen`, `rightTab: 'translate' | 'annotations' | 'vocab'`)
  - 搜索状态 (`searchQuery`, `searchMatches`, `activeMatchIndex`, `isSearching`)

### 3.5 UI 组件与审美规格 (`src/components/`)
1. **`TopBar.tsx`（48px 高度）**：
   - 左侧：左侧栏开关、品牌标识（极简图标 + LexiPDF）、当前文档名（过长截断）+ 打开文件按钮。
   - 中间：页码跳转输入框（`3 / 42`，`tabular-nums`）、缩放控制（`-` / `100%` / `+` / 适应页宽 / 适应整页）、单双页切换、旋转 90°。
   - 右侧：全文搜索开关、三套主题切换（Paper / Sepia / Dark + 暗色反色开关）、右侧检查器开关。
2. **`LeftSidebar.tsx`（可折叠，宽度 260px）**：
   - 顶部简洁分段切换：`目录` / `缩略图` / `搜索`。
   - 目录树支持展开/收起与点击平滑滚动跳转；若 PDF 无内置书签，给出清晰优雅的空状态提示。
   - 缩略图采用 `IntersectionObserver` 懒渲染低倍率 Canvas，当前页有精致高亮边框与页码角标。
   - 搜索面板支持实时/回车检索、显示命中总数、上下文高亮片段，点击跳转对应页并在页面上高亮关键词。
3. **`PdfViewer.tsx` & `PdfPage.tsx`**：
   - **虚拟化/按需渲染**：通过 `IntersectionObserver`（`rootMargin: '800px 0px'`）只渲染可视区域附近的页，离开较远的页释放 Canvas 内存但保留精确宽高占位，滚动条绝不跳动。
   - **HiDPI 清晰渲染**：按 `window.devicePixelRatio` 缩放 Canvas 像素缓冲，缩放/旋转变更时安全 `cancel()` 旧渲染任务，彻底避免渲染竞态和模糊。
   - **官方 TextLayer 对齐**：叠加 `pdfjs-dist` 的 `TextLayer` 并配齐精确 CSS（`--scale-factor`、透明可选中文本层），确保鼠标划词与视觉文字严丝合缝，同时支持搜索词在 TextLayer 中的高亮标记。
   - **滚轮跟踪当前页**：根据视口内可见面积最大的页面自动更新顶部当前页码。
4. **`RightInspector.tsx`（可折叠，宽度 320px）**：
   - 提供 `翻译` / `标注` / `生词` 三个分段标签页骨架，风格与左侧栏统一，Phase 1 展示优雅的引导空态与当前文档元信息摘要（将在 Phase 2/3 填充完整交互）。
5. **`WelcomeScreen.tsx`**：
   - 未打开文档时展示克制、有呼吸感的欢迎工作台：支持拖拽 PDF 到全屏或虚线卡片区、主按钮「打开本地 PDF」、次按钮「加载内置示例文档」、下方展示「最近阅读」卡片列表（可一键恢复或移除）。

---

## 4. 验收标准

1. `npm run typecheck`、`npm run test`、`npm run build` 全部零错误通过。
2. 单元测试覆盖：SHA-256 哈希工具、示例 PDF 生成与可解析性、缩放/适应宽度与旋转计算、全文搜索与片段提取。
3. 视觉与交互达到 Warm Editorial Studio 审美标准：无丑陋默认滚动条/边框堆砌、三主题切换自然协调、页面阴影与留白克制、TextLayer 可精准选中文本。
