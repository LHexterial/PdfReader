# Phase 2 实现思路与审查记录

## 1. 架构师实现思路

Phase 2 围绕**“离线毫秒级响应 + 上下文精准翻译 + 与 PDF 渲染零耦合”**展开：

1. **避免重渲染污染 PDF 画布**：
   - 将翻译与选区状态完全收敛于独立的 `useTranslationStore.tsx`（基于 `useSyncExternalStore` 并拆分 `useTranslationActions` 与 `useTranslationState`），保证打开/更新浮窗绝不触发 `PdfPage` Canvas 重绘。
2. **选区归一化坐标前瞻打通**：
   - `src/utils/selection.ts` 在读取选区时同步通过 `normalizeSelectionRect()` 将四个旋转方向下的视口矩形反算回页面未旋转 `[0, 1]` 归一化坐标，为 Phase 3 的高亮、下划线、区域框选和行内注音做好数据复用准备。
3. **L0 → L1 → L2 渐进增强**：
   - 单词查询先经词形还原命中本地 L0 离线词库（816 词条）或用户导入词库后立即出结果，同时按需异步补充 L1 Free Dictionary 音标/音频或 L2 OpenAI 兼容上下文 AI 精译；新选词立即取消在途请求，彻底杜绝竞态。

---

## 2. Codex CLI 委派与架构/审美审查结论

- **委派模型**：`gpt-6.2-sol`（`model_reasoning_effort = "high"`）
- **验证结果**：
  - `npm run typecheck`：通过（零错误）
  - `npm run test`：99/99 单元测试通过（含 Phase 1 全部 35 项测试、IndexedDB v1→v2 迁移测试、选区不重绘 Canvas 测试、文本清洗/词形还原/词典/AI 解析/定位测试）
  - `npm run build`：通过（`dist/` 540ms 构建完成）
  - 实时与浏览器验证：三主题与移动端浮窗防溢出通过、确认选词不重绘 PDF Canvas、Free Dictionary API 与 MyMemory API 均实测 HTTP 200 可用。
- **架构审查意见（PASSED）**：
  - `reconstructText` 基于 PDF.js TextLayer 实际坐标精准还原了断行与段落边界，上下文例句提取准确率极高；
  - `useTranslationStore` 通过 `useSyncExternalStore` 彻底解耦了阅读器主树；
  - `TranslationRouter` 当无自定义词库时跳过 IndexedDB 往返，保证离线查词亚毫秒级响应。
- **审美审查意见（PASSED）**：
  - 悬浮气泡、右侧翻译检查器与设置弹窗沿用了 Phase 1 的暖纸编辑风格与视觉层次，窄屏工具栏重叠也在浏览器自检中被主动发现并修复。
  - Phase 3 演进指引：复用现有 `SelectionPopover` 顶部操作条融合 5 色高亮/下划线/删除线/批注/收藏生词按钮，同时 `annotations` 和 `vocab` 使用已有 IndexedDB store（保留外置主键 `id`），避免破坏既有数据库结构。
