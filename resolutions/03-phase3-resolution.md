# Phase 3 实现思路与审查记录

## 1. 架构师实现思路

Phase 3 将阅读、翻译、标注、PDF 标准写回与生词沉淀整合为一个完整闭环，重点保障四项工程底线：
1. **四方向旋转与 PDF 写回坐标绝对精确**：`denormalizeRect` 与 `normalizeSelectionRect` 严格互逆，`exportAnnotatedPdf` 基于 `MediaBox ∩ CropBox` 可见边界换算至 `pdf-lib` 左下角坐标系；
2. **标注叠加层零干扰原生文本选择**：`'select'` 模式下视觉层 `pointer-events: none`，仅角落批注徽标响应点击，`'area'` / `'note'` 工具独立启用捕获层；
3. **零破坏复用 IndexedDB**：沿用 `lexipdf-db` 既有 `annotations` 与 `vocab` 外置键 store，不破坏 v1/v2 升级兼容性；
4. **低刺眼编辑级配色**：Amber / Mint / Sky / Rose / Violet 五组水彩质感配色适配三套主题。

---

## 2. Codex CLI 委派与架构/审美审查结论

- **委派模型**：`gpt-6.2-sol`（`model_reasoning_effort = "high"`）
- **验证结果**：
  - `npm run typecheck`：通过（零错误）
  - `npm run test`：122/122 单元测试通过（含原有 99 项测试与新增 23 项标注/坐标/写回/导出/生词测试）
  - `npm run build`：通过（580ms 构建完成，代码按需分包）
  - 浏览器与 Poppler 实测：Chromium 实测四方向标注、选词与画布不重绘；导出的 PDF 经 `pdftoppm` 渲染验证，高亮、下划线、删除线、区域框选及带中文/Emoji 的 `/Text` 批注外观流均完整可读。
- **架构审查意见（PASSED，发现 4 处 Phase 4 打磨项）**：
  1. 顶栏图标去重：`TopBar` 的 `Fit page` 与 `AnnotationTools` 的 `Draw area annotation` 均使用了 `<Scan />`，且 `Inline word gloss` 与 `Translate` 共用了 `<Languages />`；需在 Phase 4 替换为高辨识度专属图标。
  2. 悬浮气泡操作区点击舒适度：`SelectionPopover` 顶部操作条的色点命中宽度仅 `15px`，在 Phase 4 需放宽触控/点击热区至 `22px–24px` 并优化双行/分组留白，使操作从容不拥挤。
  3. 快捷键体系补齐：补全阅读与标注高频快捷键（缩放、翻页、开关页内注音、`1–5` 快速高亮、`Esc` 退出工具、`?` 快捷键速查面板）。
  4. 跨文档生词跳转与项目文档：在 `All words` 模式下支持点击其他已缓存文档的生词直接打开并跳页，并补充 `README.md` 完成交付闭环。
