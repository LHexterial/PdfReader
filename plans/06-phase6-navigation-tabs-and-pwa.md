# Phase 6 实施计划（v0.2-b）：阅读导航增强、多标签页与零插件原生 PWA

## 1. 阶段目标

作为 **LexiPDF v0.2** 的第二阶段，Phase 6 聚焦于**长文/学术阅读流畅度、多文档并行工作流与类桌面离线体验**，同时严格守住 LexiPDF 的「Warm Editorial Studio」极简克制审美：

1. **阅读导航增强**：
   - **PDF 原生链接层**：支持点击 PDF 内部交叉引用（章节、图表、参考文献）页内平滑跳转，以及安全的外部链接（`http` / `https` / `mailto`）新标签打开；
   - **跳转历史栈**：记录大跨度跳转（目录、内部链接、搜索结果、书签、页码输入、批注/生词回跳），提供顶栏后退/前进按钮与 `Alt + ← / →` 快捷键；
   - **自定义页面书签**：一键收藏当前页（支持快捷键 `B`），左侧导航栏新增 `Bookmarks` 分区，支持重命名、删除、按页码排序并持久化至 IndexedDB（自动纳入 Phase 5 备份快照）。
2. **智能显隐多标签页阅读**：
   - 仅打开 1 份文档时保持现有 `48px` 极简单行顶栏；打开 ≥ 2 份文档时在顶栏下方自动展开 `32px` 精致文档标签条；
   - 每个标签独立记忆页码、滚动偏移、缩放、搜索结果与跳转历史栈；采用 **LRU（上限 3 个活跃 `PDFDocumentProxy`）** 管控内存，非活跃标签切回时从缓存无感恢复。
3. **零外部插件的原生 PWA 与 File Handling**：
   - 提供标准 `manifest.webmanifest`、PWA 图标集与兼容 Vite 8 的原生 Service Worker（构建期自动生成预缓存清单），离线完整可用；
   - 外部翻译/AI API 请求绝不拦截缓存；检测新版本时弹出轻量「发现新版本，点击刷新」提示条；
   - 注册 `file_handlers` 并接入 `window.launchQueue`，安装为桌面 PWA 后可直接在操作系统中右键用 LexiPDF 打开本地 `.pdf` 文件。

---

## 2. 核心模块与接口规格

### 2.1 数据模型与 IndexedDB v3 零破坏升级 (`src/types/pdf.ts`、`src/core/storage/db.ts`)

1. **`BookmarkRecord` (`src/types/pdf.ts`)**：
   ```ts
   export interface BookmarkRecord {
     id: string;
     documentId: string;
     /** 1-based page index */
     pageNumber: number;
     title: string;
     createdAt: number;
     updatedAt: number;
   }
   ```
2. **IndexedDB `lexipdf-db` 升级（v2 → v3）(`src/core/storage/db.ts`)**：
   - 在 `upgrade(db, oldVersion)` 中仅追加 `if (oldVersion < 3) db.createObjectStore('bookmarks');`（保持外置主键 `id`，完全兼容 v1 → v2 → v3 迁移路径）；
   - 新增 `bookmarkStorage`：`list(documentId)`、`listAll()`、`save(record)`、`updateTitle(id, title)`、`remove(id)`、`mergeMany(records)`、`replaceAll(records)`；
   - 同步接通 Phase 5 `backup.ts` 中的 `data.bookmarks` 备份与恢复。

### 2.2 PDF 链接层与跳转历史 (`src/core/pdf/links.ts`、`src/components/viewer/LinkLayer.tsx`)

1. **链接解析 (`src/core/pdf/links.ts`)**：
   - `extractPageLinks(pdfDoc: PDFDocumentProxy, page: PDFPageProxy): Promise<PdfPageLink[]>`：
     - 从 `page.getAnnotations({ intent: 'display' })` 过滤 `subtype === 'Link'`；
     - **内部链接**：解析 `annot.dest`（支持命名目的地 `pdfDoc.getDestination(dest)` 与显式引用 `pdfDoc.getPageIndex(ref)`），复用现有 `outline.ts` 中的目的地解析逻辑，映射为 `{ kind: 'internal', pageNumber, rect: NormalizedRect }`；
     - **外部链接**：解析 `annot.url` / `annot.unsafeUrl`，严格协议白名单校验（仅允许 `http:`、`https:`、`mailto:`，拦截 `javascript:`、`data:`、`file:` 等危险协议），映射为 `{ kind: 'external', url, rect: NormalizedRect }`。
2. **页面链接叠加层 (`src/components/viewer/LinkLayer.tsx`)**：
   - 挂载于 `PdfPage` 内部（位于 `TextLayer` 上层但保持 `pointer-events: none` 容器，仅 `<a>` / `<button>` 热点区域可点击；当标注工具处于 `'area'` / `'note'` 时自动禁用链接点击，绝不与框选/落点冲突）；
   - 通过 `denormalizeRect(link.rect, effectiveRotation)` 精确对齐四方向旋转与任意缩放；
   - 鼠标悬停展示克制的下划线/淡背景提示与目标提示（如 `Jump to page 14` 或外部域名）；点击外部链接以 `target="_blank" rel="noopener noreferrer"` 打开，点击内部链接触发带历史记录的 `navigateTo(pageNumber)`。
3. **跳转历史栈 (`src/store/navigationHistory.ts`)**：
   - 纯函数数据结构 `NavigationHistory`：`entries: HistoryEntry[]`（`{ page: number; rect?: NormalizedRect }`）、`index: number`（上限 50 步）；
   - 仅在**显式导航**（目录、链接、书签、搜索命中、页码输入、批注/生词跳回）且目标页与当前页不同时入栈；普通滚轮连续滚动不污染历史栈；
   - 连续后退/前进不产生重复历史项，支持 `canGoBack` / `canGoForward`。

### 2.3 自定义书签与左侧导航升级 (`src/store/useBookmarkStore.tsx`、`src/components/layout/LeftSidebar.tsx`)

1. **`src/store/useBookmarkStore.tsx`**：
   - 采用与 `useAnnotationStore` 一致的 `useSyncExternalStore` + `Actions/State` 拆分架构，增删改书签**绝不触发 `PdfPage` Canvas 重绘**；
   - 提供 `toggleCurrentPage(documentId, pageNumber)`（当前页未收藏则默认以 `Page N` 创建；已收藏则定位或取消）、`rename(id, title)`、`remove(id)`。
2. **UI 与快捷键集成**：
   - 顶栏页码区旁提供紧凑的「后退 / 前进」小箭头与「收藏当前页」书签按钮（当前页已收藏时呈现强调色填充态）；
   - 左侧 `LeftSidebar` 分段标签扩展为 4 项：`Outline` | `Pages` | `Bookmarks` | `Search`（窄屏自适应紧凑图标+文字或 tooltip）；
   - `Bookmarks` 面板支持内联双击/按钮重命名书签标题、按页码升序排列、点击平滑跳转并记入历史栈；
   - 快捷键扩充 (`src/utils/shortcuts.ts` & `ShortcutsModal.tsx`)：
     - `B`：一键收藏/取消收藏当前页书签；
     - `Alt + ArrowLeft` / `Alt + ArrowRight`：跳转历史后退 / 前进（兼容浏览器的安全拦截说明与 `preventDefault`）。

### 2.4 智能显隐多标签页架构 (`src/store/readerState.ts`、`src/store/useReaderStore.tsx`、`src/components/layout/DocumentTabs.tsx`)

1. **多标签状态模型 (`src/store/readerState.ts`)**：
   - 将单一 `opened: OpenDocument | null` 演进为：
     ```ts
     export interface ReaderTab {
       tabId: string;
       documentId: string;
       docMeta: PdfDocumentMeta;
       currentPage: number;
       scrollTop?: number;
       effectiveScale: number;
       fitMode: FitMode;
       rotation: Rotation;
       search: SearchState;
       history: NavigationHistory;
       /** 活跃在内存中的文档运行态；被 LRU 回收后为 null，切回时从 IndexedDB 自动重载 */
       runtime: OpenDocument | null;
       lastActiveAt: number;
     }
     ```
   - 保持 `state.opened` 作为只读派生选择器（当前激活标签的 `runtime`），最大限度复用下游组件接口。
2. **LRU 内存治理 (`MAX_ACTIVE_PDF_RUNTIMES = 3`)**：
   - 同时打开多个 PDF 时，最多保留最近活跃的 **3 个** `PDFDocumentProxy` 实例与 `rawBytes`；
   - 超出上限时自动 `destroy()` 最久未使用的后台标签 `runtime`（但保留其 `tabId`、页码、滚动位置、搜索词与历史栈）；
   - 当用户切回已被回收的标签时，从 IndexedDB `documentBlobs` 自动重载并无缝恢复原页码与滚动位置；若原文件大于 40 MiB 未缓存，则保留其内存引用不主动回收（或在超限时提示）。
3. **打开与去重规则**：
   - 通过 `Ctrl/⌘ + O`、拖拽 PDF、欢迎页最近列表或生词本 `All words` 跳转打开新文档时：
     - 若同 SHA-256 文档已在标签栏打开，则直接切换聚焦该标签（若带有 `target` 页码则顺带跳转）；
     - 否则新建标签并设为激活态；
   - 关闭当前标签时自动激活右侧（或左侧）相邻标签；关闭最后一个标签时回到欢迎页；
   - 快捷键：`Ctrl/⌘ + W`（仅在不与浏览器冲突或提供 `Alt + W` / 标签关闭按钮，同时支持 `Alt + 1..9` 快速切标签，并在 `ShortcutsModal` 明确标注）。
4. **智能显隐标签条 (`src/components/layout/DocumentTabs.tsx`)**：
   - 当 `tabs.length <= 1` 时**不渲染标签条**，完整保留现有 `48px` 单行顶栏呼吸感；
   - 当 `tabs.length >= 2` 时，在顶栏下方平滑展开 `32px` 高度的编辑风文档标签条（横向可滚动，隐藏滚动条，支持鼠标中键关闭、右侧 `+` 打开新 PDF 按钮、以及返回欢迎页按钮），三套主题（Paper / Sepia / Dark）视觉完全一致。

### 2.5 零外部插件的原生 PWA 与 File Handling (`public/`、`vite.config.ts`、`src/platform/pwa.ts`)

1. **Web App Manifest (`public/manifest.webmanifest`) 与图标 (`public/icons/`)**：
   - 生成精致的编辑书本风格 SVG/PNG 图标（`icon-192.png`、`icon-512.png`、`icon-maskable-512.png`），配置 `display: "standalone"`、`theme_color` 与 `background_color`；
   - 配置 `file_handlers`：
     ```json
     "file_handlers": [
       {
         "action": "./",
         "accept": { "application/pdf": [".pdf"] }
       }
     ]
     ```
2. **构建期原生预缓存清单插件 (`vite.config.ts`)**：
   - 编写轻量内联 Vite 插件（约 40 行，零第三方 PWA 插件依赖，100% 兼容 Vite 8 与 `base: './'`）：
     - 在 `writeBundle` 阶段扫描 `dist/` 产出的 `index.html`、JS/CSS bundle、字体、图标与 `pdf-assets/`，生成带构建版本号哈希的 `dist/sw.js`；
     - 缓存策略：
       - **App Shell 与同源静态资源**：安装期预缓存（核心壳）+ 运行期 Cache-First（`pdf-assets` 按需缓存），旧版本缓存在 `activate` 阶段自动清理；
       - **HTML 导航请求**：Network-First 降级缓存，保证离线可启动且在线能感知更新；
       - **跨域请求（Free Dictionary / MyMemory / OpenAI 兼容 AI 接口）**：直接透传网络，**绝不缓存或拦截**。
3. **前端注册、更新提示与 File Handling (`src/platform/pwa.ts` & `src/App.tsx`)**：
   - 仅在生产构建（`import.meta.env.PROD`）注册 `./sw.js`；
   - 监听 `waiting` Service Worker 状态，出现新版本时在右下角弹出克制的更新提示条：`A new version of LexiPDF is ready. [Reload] [Dismiss]`，点击后向 SW 发送 `SKIP_WAITING` 并在 `controllerchange` 后平滑刷新；
   - 接入 `window.launchQueue.setConsumer(...)`：当用户通过系统「打开方式 → LexiPDF」打开一个或多个 `.pdf` 文件时，依次读取 `FileSystemFileHandle.getFile()` 并在多标签页中打开。

   - 所有 Phase 6 新增界面文案（书签面板、历史前进/后退提示、链接悬停提示、多标签页按钮、PWA 更新提示条及快捷键说明）均同步接入 Phase 5 的 `src/i18n/` 中英双语词典，无硬编码英文。

---

## 3. 验收标准

1. **类型检查与构建**：`npm run typecheck` 与 `npm run build` 零错误通过，且 `dist/` 包含 `manifest.webmanifest`、`sw.js`（内含真实构建产物路径清单）与完整图标资源。
2. **测试覆盖**：Phase 1–5 全部既有测试保持通过，新增 `tests/phase6Navigation.test.ts`、`tests/phase6Tabs.test.tsx` 与 `tests/phase6Pwa.test.ts`，覆盖：
   - 内部链接解析（命名目的地 + 显式页引用）与外部链接协议安全过滤（拦截 `javascript:` / `data:`，放行 `https:` / `mailto:`）；
   - `NavigationHistory` 入栈、去重、后退/前进、截断未来分支与上限裁剪；
   - IndexedDB v1 → v2 → v3 无损迁移及 `bookmarkStorage` CRUD + 接入 Phase 5 备份恢复闭环；
   - 多标签页状态机：同文档去重聚焦、独立页码/搜索/历史保持、超过 3 个活跃文档触发 LRU 回收并在切回时自动重载恢复、单文档隐藏标签条 / ≥2 文档显示标签条；
   - `B` 快捷键收藏书签与 `Alt + ←/→` 历史跳转守卫（输入框与弹窗内不误触）；
   - `launchQueue` File Handling 回调与 SW 更新提示状态流。
3. **真实浏览器端到端验收**：
   - Chromium 实测点击 PDF 内部链接跳转并用 `Alt + ←` 返回原页、添加/重命名书签、同时打开 3+ 份 PDF 验证智能标签条显隐与切换无残留、三主题与 390px 移动端布局无溢出；
   - 验证生产构建下 Service Worker 成功注册，在模拟断网（Offline）模式下刷新页面仍可打开 LexiPDF 并阅读已缓存 PDF 及示例 PDF。
