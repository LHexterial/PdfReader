# Phase 3 实现思路与审查记录

## 1. 架构师实现思路

Phase 3 将把「看、译、标、记、存」彻底融为一体，技术设计上有四个必须死守的关键点：

1. **四方向旋转与 PDF 写回坐标绝对精确**：
   - Phase 2 已约定存储未旋转 `[0, 1]` 归一化坐标；Phase 3 的页面渲染叠加层必须使用严格的逆变换 `denormalizeRect(rect, effectiveRotation)`，而 `pdf-lib` 写回必须考虑原 PDF 的 `CropBox` 偏移与页面自身固有 `Rotate` 属性，确保无论文档横版、竖版还是用户旋转阅读，屏幕标注与导出 PDF 标注都 100% 严丝合缝。
2. **原生文本选择与标注叠加层零冲突**：
   - 很多 Web PDF 标注器一加高亮层就导致鼠标选不中文字。
   - 方案：在 `'select'` 模式下，将高亮/下划线/删除线/区域视觉层设为 `pointer-events: none`（仅微小的批注气泡角标保留 `pointer-events: auto`），高亮视觉位于 TextLayer 下方（或配合 `mix-blend-mode: multiply`），让原生文本选择永远丝滑如初；仅在用户主动切换至 `'area'` 或 `'note'` 工具时激活画布级指针捕获层，按 `Esc` 一键退出。
3. **不破坏现有 IndexedDB 结构**：
   - `lexipdf-db` 在 Phase 1 已创建了 `annotations` 与 `vocab` 两个外置键 store，直接以 `record.id` 作为 key 存取即可，零破坏性迁移，所有 Phase 1/2 测试自然保持全绿。
4. **审美克制的高亮配色**：
   - 避开高饱和荧光黄/荧光绿，选用 5 组低刺眼度的编辑出版物水彩质感色调（Amber / Mint / Sky / Rose / Violet），在 Paper、Sepia、Dark 三套主题下独立调校透明度与混合模式，确保高亮美观且绝不遮挡正文锐度。

---

## 2. Codex CLI 委派与审查记录

- **委派模型**：`gpt-6.2-sol`（`model_reasoning_effort = "high"`）
- **状态**：待执行并审查。
