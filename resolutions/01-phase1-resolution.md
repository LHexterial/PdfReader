# Phase 1 实现思路与审查记录

## 1. 架构师实现思路

Phase 1 的核心任务是把 **“像正常专业 PDF 查看器一样顺滑、清晰、耐看”** 这件事做到位，并为 Phase 2（划词翻译）和 Phase 3（标注与写回）打下零返工的底座：

1. **渲染与选区对齐（最容易踩坑的点）**：
   - 在 `PdfPage.tsx` 中严格以 `page.getViewport({ scale, rotation })` 驱动 Canvas 逻辑尺寸，再乘以 `dpr` 设物理宽高并通过 `transform` 传给 `page.render()`；TextLayer 严格挂载在同一相对定位容器中，继承相同 `viewport`，并注入精确的 `.textLayer` CSS。
2. **大文档内存与渲染竞态控制**：
   - 使用 `IntersectionObserver` 做窗口化懒渲染，每页提前按各自原始尺寸计算占位高宽；同时保存当前 `RenderTask`，在依赖变更或页面离开视口时立即 `cancel()`。
3. **存储 Schema 一次性前瞻设计**：
   - 在 Phase 1 初始化 IndexedDB (`lexipdf-db`) 时，建好未来 3 个阶段所需的全部 Object Store（`documents`, `documentBlobs`, `annotations`, `vocab`, `translationCache`, `settings`）。
4. **审美基准**：
   - 采用温暖纸张灰底 `#F4F3EF` 衬托纯白纸页，顶部工具栏保持 `48px` 极简单行，三套主题（Paper / Sepia / Dark）视觉克制统一，欢迎页内置 4 页英文技术示例 PDF。

---

## 2. Codex CLI 委派与架构/审美审查结论

- **委派模型**：`gpt-6.2-sol`（`model_reasoning_effort = "high"`）
- **验证结果**：
  - `npm run typecheck`：通过（零错误）
  - `npm run test`：35/35 单元测试通过（覆盖哈希、目录、状态机、示例 PDF、检索、存储、缩放、工作台与阅读器）
  - `npm run build`：生产构建通过，PDF.js Worker 本地打包（`dist/assets/pdf.worker.min-*.mjs`），无外部 CDN 依赖
  - Chromium 实测：2× DPR 下 Canvas 与 TextLayer 边界偏差 `< 0.035 CSS px`，四方向旋转均可精准原生划词；36 页混合尺寸虚拟化回收 Canvas 后滚动位置与高度零漂移；390px 移动端与全屏拖拽均通过。
- **架构审查意见（PASSED）**：
  - 模块边界清晰（`core/pdf`、`core/storage`、`platform/storage`、`store`、`components`），代码拆分与懒加载合理，甚至额外实现了加密 PDF 密码解锁对话框与写队列防并发覆盖。
- **审美审查意见（PASSED）**：
  - 变量字体（`DM Sans Variable` + `Newsreader Variable`）、三主题色彩系统与毛玻璃 48px 顶栏极具编辑出版物美感，欢迎页立体翻页预览精致克制。
  - 后续演进建议：Phase 2 接入划词翻译浮窗时需延续同一套 `--raised` / `--line` / `--float-shadow` 设计语言，并提前在选区事件中产出归一化百分比坐标（`normalizedRects`）供 Phase 3 标注复用。
