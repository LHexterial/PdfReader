# Phase 4 实施计划：架构与审美精修、快捷键体系与最终交付验收

## 1. 阶段目标

基于架构师对 Phase 1–3 的全量代码与视觉审查意见，完成最终一轮体验精修、细节打磨与全量质量验收，使 **LexiPDF** 达到可直接交付的生产级完成度。

---

## 2. 审查整改与打磨清单

### 2.1 视觉与交互审美精修
1. **顶栏图标语义去重 (`src/components/annotations/AnnotationTools.tsx`)**：
   - 将 `Draw area annotation` 图标由 `<Scan />`（与 `Fit page` 重复）替换为极具框选语义的 `<SquareDashed />`（或 `<BoxSelect />`，确认 `lucide-react` 导出名）；
   - 将 `Inline word gloss` 图标由 `<Languages />`（与 `Translate` 标签重复）替换为更具「词义注音/角标」辨识度的 `<BookType />` 或 `<Captions />` / `<Type />`。
2. **划词悬浮气泡操作栏人体工学优化 (`src/styles/annotations.css`, `src/styles/app.css`)**：
   - 将 `.selection-popover` 宽度适度放宽至 `364px`（窄屏仍自适应 `calc(100vw - 16px)`）；
   - 将 5 枚高亮色点按钮点击热区从 `15px` 提升至 `22px × 26px`（圆点视觉尺寸 `12px` 居中，配优雅 hover 放大/外圈反馈），并将标注组与翻译组保持舒展呼吸感（单行放不下时自然分成干净的两条操作区，绝不挤成一团）。
3. **三主题对比度与细节复检**：
   - 检查 Paper / Sepia / Dark（含反色与非反色）下 `.gloss-chip`、`.annotation-marker`、`.study-card`、模态框与快捷键弹窗的对比度和层次感。

### 2.2 高效键盘快捷键体系与速查弹窗
1. **全局快捷键 (`src/App.tsx` 或独立 `src/utils/shortcuts.ts`)**：
   - 严格守卫：当焦点位于 `<input>`、`<textarea>`、`<select>`、`[contenteditable]` 或打开原生 `<dialog>` 时不劫持输入（`Escape` 除外）；
   - 支持快捷键：
     - `Ctrl/Cmd + O`：打开本地 PDF
     - `Ctrl/Cmd + F`：全文搜索
     - `[` / `]`：上一页 / 下一页（不冲突方向键滚动与文本选区）
     - `+` / `=` 与 `-`：放大 / 缩小；`0`：重置缩放 100%
     - `g`：开关「页内生词注音（Inline word gloss）」
     - `1`–`5`：当划词悬浮气泡打开且存在有效选区时，一键以对应颜色（Amber / Mint / Sky / Rose / Violet）高亮所选文本
     - `Escape`：退出 `area` / `note` 标注工具回到 `select`、关闭快捷键弹窗或收起划词浮窗
     - `?`（或 `Shift + /`）：打开/关闭快捷键速查弹窗
2. **快捷键速查弹窗 (`src/components/layout/ShortcutsModal.tsx`)**：
   - 沿用 `<dialog className="password-dialog ...">` 同一套编辑风设计，在顶栏右侧或帮助按钮可点开（简洁 `<Keyboard />` 图标），以精致 `<kbd>` 键帽清晰分栏展示「导航与视图」「翻译与生词」「标注操作」。

### 2.3 跨文档生词一键直达 (`src/components/vocab/VocabPanel.tsx` & `src/store/`)
- 在 `VocabPanel` 切换到 `All words` 时，若生词关联了其他文档且该文档存在于 `recents` 本地缓存中，允许点击来源徽标直接打开该文档并自动跳至 `entry.pageNumber`（并高亮脉冲定位）。

### 2.4 项目交付文档 (`README.md`)
- 在项目根目录编写清晰、专业的 `README.md`，包含：
  - 项目简介与核心特性（阅读、标注与标准 PDF 写回、三层离线/在线/AI 翻译、生词本与页内注音）
  - 快速启动与构建测试命令（`npm install` / `npm run dev` / `npm run test` / `npm run build`）
  - 架构目录概览与 `plans/`、`resolutions/` 演进记录说明

---

## 3. 最终验收标准

1. `npm run typecheck`、`npm run test`、`npm run build` 全部零错误、零警告通过（原有 122 项测试 + Phase 4 新增快捷键与跨文档生词测试全绿）。
2. 无头浏览器全链路端到端验证通过：欢迎页 → 加载示例 PDF → 三主题切换 → 划词离线秒译 → 快捷键 `1–5` 高亮 & 区域/便签标注 → 收藏生词 & 开启页内注音 → 快捷键弹窗 → 导出带标注 PDF（可重新加载解析）→ 导出 Markdown/Anki TSV → 移动端无遮挡溢出。
3. `plans/` 与 `resolutions/` 完整记录所有阶段决策与审查结论，Git 历史清晰整洁。
