# Phase 4 实现思路与最终审查记录

## 1. 架构师精修思路

Phase 4 聚焦于架构与审美审查意见的闭环整改，重点完成了四项打磨：
1. **顶栏图标语义去重**：将区域框选更换为 `<SquareDashed />`，页内生词注音更换为 `<BookType />`，彻底消除与 `Fit page`（`<Scan />`）及 `Translate`（`<Languages />`）的视觉混淆。
2. **划词悬浮气泡人体工学精修**：将桌面最大宽度调整至 `364px`，5 色高亮圆点命中热区提升至 `22 × 26px`（12px 居中圆点），操作区舒展平衡且三主题与移动端下均无裁切。
3. **安全键盘快捷键与速查弹窗**：新增 `src/utils/shortcuts.ts`（严格兼容 IME 输入法组合、`contenteditable` 与原生 `<dialog>` 守卫）与编辑风 `ShortcutsModal`，支持 `[` / `]` 翻页、`+`/`=`/`-`/`0` 缩放、`G` 切换页内注音、`1–5` 快速高亮、`Esc` 退出与 `?` 开关快捷键速查。
4. **跨文档生词跳转与交付文档**：在 `Vocabulary → All words` 视图中点击其他已缓存 PDF 的生词可直接重新打开目标文档、跳至对应页并脉冲定位；补齐根目录 `README.md`。

---

## 2. Codex CLI 委派与最终交付验收结论

- **委派模型**：`gpt-6.2-sol`（`model_reasoning_effort = "high"`）
- **最终验收结果（ALL PASSED）**：
  - `npm run typecheck`：零错误通过
  - `npm run test`：**19 个测试文件、140 项单元测试全部通过**（覆盖 PDF 渲染/缩放/检索/目录/哈希、文本清洗/词形还原、L0/L1/L2 分层翻译与竞态取消、坐标四方向互逆变换、标准 `pdf-lib` 写回与 UTF-16 中文/Emoji 批注、Markdown/CSV/Anki TSV 导出、快捷键守卫与跨文档生词跳转）
  - `npm run build`：生产构建零错误通过，PDF.js Worker 与本地字体全量自托管打包至 `dist/`
  - 端到端浏览器与 Poppler 实测：Chromium 实测 Paper / Sepia / Dark（反色与非反色）以及 320–390px 移动端布局全链路通过；导出 PDF 经 `pdfinfo` 与 `pdftoppm` 验证为标准 PDF 1.7 且标记清晰可读。
- **架构师最终签收**：项目代码解耦清晰、视觉克制耐看、功能闭环完整、`plans/` 与 `resolutions/` 演进记录齐全，**达到最终交付标准**。
