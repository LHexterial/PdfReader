# Phase 5 实现思路与验收记录（v0.2-a）

## 1. 核心实现思路

Phase 5 围绕 **“中文界面本土化 + 标准 PDF 批注双向互通 + 工作区数据安全”** 三个支柱落地：

1. **零依赖强类型中英双语引擎 (`src/i18n/`)**：
   - `en.ts` 作为基准键集，`zh-CN.ts` 通过 `Record<MessageKey, string>` 在 TypeScript 编译期保证中英文词条 100% 同步；
   - 默认 `locale: 'auto'` 跟随 `navigator.language`（中文环境自动启用简体中文，英文环境及 jsdom 测试环境保持 English 零破坏）；
   - 在顶栏主题弹出菜单中内嵌「界面语言（自动 / 中文 / EN）」切换器，实时更新 `document.documentElement.lang` 并持久化至 `ReaderPreferences.locale`，同时在 `src/styles/app.css` 补充中文字体回退栈。
2. **标准可编辑 PDF 1.7 批注导出与原生导入 (`src/core/pdf/exportPdf.ts`, `importPdfAnnotations.ts`, `annotationCoords.ts`)**：
   - 将 `exportAnnotatedPdf` 全面升级为写入标准 PDF 1.7 注释字典（`/Highlight`、`/Underline`、`/StrikeOut`、`/Square`、`/Text`），附带 `/QuadPoints`、`/NM`、`/M` 与 `/AP /N` 外观流（高亮使用 `Multiply` ExtGState），确保所有外部阅读器可见且可编辑；
   - 新增 `scanNativeAnnotations` 与 `extractNativeAnnotations`：打开带原生批注的 PDF 时自动探测并在顶栏/笔记栏提示一键导入，自动反查高亮对应的文本层摘录（`quote`）；导入接管后通过 `AnnotationMode.ENABLE_FORMS` 屏蔽 PDF.js 底层重复绘制，彻底杜绝重影；
   - 二次导出时通过 `replaceNativeAnnotIds` 精准替换原文件中已被接管的旧批注，同时完整保留 `/Link`、表单等其他注释对象。
3. **工作区快照备份与 Markdown 模板 (`src/core/storage/backup.ts`, `exporters.ts`, `WorkspaceBackupModal.tsx`)**：
   - 支持导出 `.lexipdf.json` 轻量快照（文档进度、标注、书签、生词本、阅读与翻译设置；默认脱敏移除 AI API Key，不含大体积 PDF 二进制与自定义词典）；
   - 导入前展示快照摘要，默认采用「智能合并（按 ID / 归一化词形与最新 `updatedAt` 合并，且自动保护本地 API Key）」，同时提供二次警告的「完全覆盖」模式，恢复后即时刷新全部 React Store；
   - Markdown 导出支持 `Standard` / `Obsidian`（YAML Frontmatter + Callout + 页码标签） / `Outline` 三套预设及一键复制。

---

## 2. 验收结论（ALL PASSED）

- `npm run typecheck`：零错误通过
- `npm run test`：新增 `phase5I18n.test.tsx`、`phase5PdfInterop.test.ts`、`phase5Backup.test.ts`、`phase5Ui.test.tsx` 全部通过（全量 23 个测试文件 / 153 项测试全绿）
- `npm run build`：生产构建零错误通过
- **Poppler 实测验证**：`pdfinfo` 验证导出文件为标准 PDF 1.7，`pdftoppm` 144 DPI 渲染图像人工核查确认 5 类标准注释外观流（Multiply 高亮、下划线、删除线、半透明框选、便利贴）清晰锐利、坐标严丝合缝。
