# Phase 5 实施计划（v0.2-a）：中英双语界面（i18n）、PDF 批注双向互通与工作区全量备份

## 1. 阶段目标

作为 **LexiPDF v0.2** 的第一阶段，Phase 5 聚焦于**中文界面本土化、数据安全与标准 PDF 生态互通**：

1. **零依赖轻量化中英双语界面（i18n）**：
   - 支持 `auto`（跟随浏览器语言，默认）/ `zh-CN`（简体中文）/ `en`（English），中文系统打开默认呈现自然地道的简体中文界面，英文环境及既有自动化测试默认保持 English 零破坏；
   - 全量覆盖欢迎页、顶栏、左右侧栏、划词悬浮窗、翻译设置、快捷键弹窗、批注与生词本、错误/状态提示及所有 `aria-label` 无障碍文案，同时优化中文排版字体回退栈以保持暖纸编辑美学。
2. **PDF 批注双向互通**：
   - **导出升级**：将 `exportAnnotatedPdf` 升级为写入符合 PDF 1.7 规范的可编辑标准注释对象（`/Highlight`、`/Underline`、`/StrikeOut`、`/Square`、`/Text`），同时生成高质量外观流（`/AP`），确保所有外部阅读器既能准确显示视觉样式，又能二次编辑或删除；
   - **原生批注导入**：打开带有原生批注的 PDF 时，自动探测页内支持的注释数量，通过轻量提示条与右侧 `Notes` 面板提供「一键导入」；导入后接管显示并防重影，后续修改颜色、文字或删除并在再次导出时精确替换旧批注，实现完整无损往返（Round-trip）。
3. **工作区全量备份与恢复（`.lexipdf.json`）**：
   - 一键导出结构化工作区快照（文档元数据与阅读进度、标注、书签、生词本、阅读与翻译配置，含语言偏好；默认脱敏移除 AI API Key，不含大体积 PDF 二进制与自定义大词库）；
   - 一键导入恢复，默认执行「智能合并（按 ID 与 `updatedAt` 保留最新）」，同时提供显式二次确认的「完全覆盖」模式。
4. **Markdown 导出模板增强与一键复制**：
   - 在现有标准笔记基础上提供 3 套内置预设（**Standard** / **Obsidian** / **Outline**），并增加「一键复制到剪贴板」与轻量反馈。

---

## 2. 核心模块与接口规格

### 2.0 轻量化中英双语国际化引擎 (`src/i18n/`、`src/types/pdf.ts`、`src/styles/app.css`)

1. **语言配置与类型 (`src/types/pdf.ts`)**：
   - 新增 `UiLocaleSetting = 'auto' | 'zh-CN' | 'en'` 与 `ResolvedLocale = 'zh-CN' | 'en'`；
   - `ReaderPreferences` 新增可选字段 `locale?: UiLocaleSetting`（`DEFAULT_PREFERENCES` 默认为 `'auto'`，向后兼容旧版 IndexedDB 偏好记录）。
2. **零依赖强类型词典架构 (`src/i18n/`)**：
   - `src/i18n/en.ts`：定义完整基准文案对象（`as const`），提供 TypeScript 编译期 `MessageKey` 键名校验；
   - `src/i18n/zh-CN.ts`：强制 `Record<MessageKey, string>` 类型约束，确保中英文词条 100% 对齐无遗漏；
   - `src/i18n/index.ts`：
     - `resolveLocale(setting: UiLocaleSetting, navigatorLang?: string): ResolvedLocale`：当 `setting === 'auto'` 时检测 `navigator.language`（以 `zh` 开头解析为 `'zh-CN'`，否则 `'en'`）；
     - `createTranslator(locale: ResolvedLocale)`：返回强类型 `t(key, params?)` 函数，支持 `{count}`、`{page}`、`{name}` 等简单占位符插值与单复数辅助；
     - `useI18n()` Hook：从 `useReaderStore().state.preferences.locale` 派生当前 `locale`、`localeSetting`、`setLocale` 与 `t`，并在语言切换时同步更新 `document.documentElement.lang`（`zh-CN` / `en`）与 `<title>`。
3. **全面覆盖范围与中文排版美学**：
   - **UI 覆盖**：`App.tsx`（密码解锁框、拖拽遮罩、错误/加载提示）、`WelcomeScreen.tsx`、`TopBar.tsx`、`LeftSidebar.tsx`、`RightInspector.tsx`、`ShortcutsModal.tsx`、`SelectionPopover.tsx`、`SelectionAnnotationActions.tsx`、`TranslatePanel.tsx`、`TranslationCard.tsx`、`TranslationSettingsModal.tsx`、`AnnotationsPanel.tsx`、`AnnotationTools.tsx`、`VocabPanel.tsx`、以及 Phase 5/6 所有新增组件；
   - **视觉与字体打磨 (`src/styles/app.css`)**：
     - 无衬线与衬线字体栈补充精致中文字体回退（`'DM Sans Variable', 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans SC', 'Microsoft YaHei', sans-serif` 与 `'Newsreader Variable', 'Songti SC', 'Noto Serif SC', serif`）；
     - 核查中文文案在 `48px` 顶栏、分段标签（`目录 / 页面 / 书签 / 搜索`、`翻译 / 笔记 / 生词`）、划词悬浮窗及 320–390px 移动端下的宽度与换行，杜绝截断或挤压。
   - **切换入口**：在顶栏外观/主题弹出菜单（`Reading theme` Popover）中增加精致的「界面语言 / Interface language」分段切换器（`自动` / `中文` / `EN`），无需新增顶栏按钮即可 1 次点击即时切换并持久化。

### 2.1 领域模型扩展 (`src/types/annotation.ts`、`src/types/pdf.ts`、`src/types/backup.ts`)

1. **`AnnotationRecord` 向后兼容扩展 (`src/types/annotation.ts`)**：
   - 新增可选字段 `sourcePdfAnnotId?: string`：记录该批注最初是从原 PDF 哪一个原生注释导入而来（优先取 PDF 注释的 `/NM` 字段，缺失时生成确定性签名 `p{page}:{subtype}:{rectHash}`），用于防止重复导入与导出时精准替换。
   - 新增 `PdfNativeAnnotationSummary`：
     - `totalCount: number`（当前文档中可导入的原生批注总数）
     - `annotIds: string[]`（用于判断是否已导入过）

2. **`PdfDocumentMeta` 扩展 (`src/types/pdf.ts`)**：
   - 新增可选字段 `importedPdfAnnotIds?: string[]`：记录当前文档已被 LexiPDF 导入接管的原 PDF 注释签名集合（即使某条导入的批注随后在 LexiPDF 中被用户删除，也保留其签名在 `importedPdfAnnotIds` 中，从而在重新渲染时避免重影、在重新导出 PDF 时能将其从原 PDF 中干净移除）。
   - 新增可选字段 `pdfAnnotationsSuppressed?: boolean`：标记该文档已进入 LexiPDF 接管模式。

3. **备份快照模型 (`src/types/backup.ts`)**：
   ```ts
   export interface WorkspaceBackupV1 {
     format: 'lexipdf-workspace-backup';
     version: 1;
     exportedAt: number;
     appVersion: string;
     includesApiKey: boolean;
     data: {
       documents: PdfDocumentMeta[];
       annotations: AnnotationRecord[];
       vocab: VocabEntry[];
       bookmarks?: BookmarkRecord[]; // 预留与 Phase 6 书签数据互通
       readerPreferences?: ReaderPreferences;
       translationSettings?: TranslationSettings; // includesApiKey=false 时 ai.apiKey 置空
     };
   }

   export type BackupImportMode = 'merge' | 'replace';

   export interface BackupImportSummary {
     documents: number;
     annotations: number;
     vocab: number;
     bookmarks: number;
     settingsApplied: boolean;
   }
   ```

### 2.2 标准可编辑 PDF 导出与原生批注解析 (`src/core/pdf/`)

1. **坐标逆映射补全 (`src/core/pdf/annotationCoords.ts`)**：
   - 新增 `pdfBoxToNormalizedRect(box: { x: number; y: number; width: number; height: number }, pageWidth: number, pageHeight: number, origin?: { x: number; y: number }): NormalizedRect`：
     - 作为 `normalizedRectToPdfBox` 的严格逆函数，将 PDF 左下角原点用户空间坐标换算为 LexiPDF 统一的未旋转左上角 `[0, 1]` 归一化坐标，并裁剪至合法区间 `[0, 1]`。
   - 新增 `pdfQuadPointsToNormalizedRects(quadPoints: readonly number[], pageWidth: number, pageHeight: number, origin?: { x: number; y: number }): NormalizedRect[]`：
     - 将 PDF `/QuadPoints`（每 8 个数字描述一个四边形，兼容 Acrobat 与 PDF.js 两种顶点顺序）转换为一组规整的 `NormalizedRect[]`。

2. **最近邻配色映射 (`src/core/pdf/annotationStyles.ts`)**：
   - 新增 `nearestAnnotationColor(rgb: readonly [number, number, number]): AnnotationColor`：
     - 支持外部 PDF 的 `[0..1]` 或 `[0..255]` RGB 颜色（如黄色 → `amber`、绿色 → `mint`、蓝色 → `sky`、红/粉 → `rose`、紫 → `violet`），在 RGB/感知加权空间计算最近邻，缺省回退至 `'amber'`。

3. **标准 PDF 批注写回升级 (`src/core/pdf/exportPdf.ts`)**：
   - 签名升级为：
     ```ts
     export async function exportAnnotatedPdf(
       rawBytes: Uint8Array,
       annotations: readonly AnnotationRecord[],
       options?: { replaceNativeAnnotIds?: ReadonlySet<string> },
     ): Promise<Uint8Array<ArrayBuffer>>
     ```
   - **替换已接管旧批注**：若提供 `replaceNativeAnnotIds`，遍历每页 `/Annots` 数组，识别待替换注释（匹配 `/NM` 或确定性签名），仅移除已被接管的同类标记注释（`/Highlight`、`/Underline`、`/StrikeOut`、`/Square`、`/Text`），**完整保留 `/Link`、`/Widget` 等所有其他原生注释**。
   - **写入标准 PDF 注释对象 + 外观流（`/AP`）**：
     - `highlight` → `Subtype: 'Highlight'`，写入 `Rect`（外接包围盒）、`QuadPoints`（逐行选区四边形，标准顺序 `[x1, y2, x2, y2, x1, y1, x2, y1]`）、`C`、`CA: 0.34`、`T: 'LexiPDF'`、`NM: note.id`、`Contents`（如有评论）、`M`（PDF 日期格式），并生成带 `Multiply` 混合模式（ExtGState）的 `/AP /N` Form XObject，保证任何 PDF 渲染器都与 LexiPDF 视觉高度一致且可编辑。
     - `underline` → `Subtype: 'Underline'`，写入 `Rect`、`QuadPoints`、`C`、`Contents`、`NM` 及底线外观流 `/AP /N`。
     - `strikethrough` → `Subtype: 'StrikeOut'`，写入 `Rect`、`QuadPoints`、`C`、`Contents`、`NM` 及删除线外观流 `/AP /N`。
     - `area` → `Subtype: 'Square'`，写入 `Rect`、`C`、`IC`（半透明填充色）、`BS`（1.5pt 边框）、`CA`、`Contents`、`NM` 及矩形外观流 `/AP /N`。
     - `note` → `Subtype: 'Text'`（沿用现有优质 `/AP /N` 便利贴外观流，但不再把静态色块硬烤进页面内容流，使外部阅读器可以自由拖动或删除便利贴）。

4. **原生 PDF 批注探测与导入 (`src/core/pdf/importPdfAnnotations.ts`)**：
   - `scanNativeAnnotations(pdfDoc: PDFDocumentProxy, signal?: AbortSignal): Promise<PdfNativeAnnotationSummary>`：
     - 惰性扫描各页 `page.getAnnotations({ intent: 'display' })`，筛选支持的 `subtype`（`Highlight`, `Underline`, `StrikeOut`, `Square`, `Text`），生成每条注释的稳定 ID（`annot.titleObj` / `annot.id` / 坐标签名，优先与 `pdf-lib` 读取 `/NM` 对齐，确保与导出完全一致）。
   - `extractNativeAnnotations(rawBytes: Uint8Array, pdfDoc: PDFDocumentProxy, documentId: string): Promise<{ records: AnnotationRecord[]; nativeIds: string[] }>`：
     - 结合 `pdf-lib`（读取原始 `/NM`、`/QuadPoints`、`/Rect`、`/C`、`/Contents`、`MediaBox ∩ CropBox`）与 `pdfjs-dist` 文本层坐标（为无文本摘要的外部高亮自动反查选区对应的 `quote` 原文摘录！），产出标准 `AnnotationRecord[]`；
     - 自动处理加密 PDF：若 `pdf-lib` 无法解析加密 PDF，则降级纯用 `pdfjs-dist` 的 `page.getAnnotations()` 读取展示数据。

5. **防重影渲染控制 (`src/core/pdf/render.ts` & `src/components/viewer/PdfPage.tsx`)**：
   - 在 `renderBitmap` 中增加可选参数 `suppressMarkupAnnotations?: boolean`：
     - 未导入原生批注时保持 `AnnotationMode.ENABLE`（外部 PDF 的原生批注正常可见）；
     - 当该文档已执行过原生批注导入接管（`pdfAnnotationsSuppressed === true`）时，渲染切换为 `AnnotationMode.ENABLE_FORMS`（隐藏已由 `AnnotationLayer` 接管的标记批注，同时保留表单控件外观，彻底杜绝双重渲染重影）。

### 2.3 工作区备份与恢复 (`src/core/storage/backup.ts` & `src/core/storage/db.ts`)

1. **`src/core/storage/db.ts` 扩展**：
   - 新增批量/全量读取与原子写入接口（保持 `lexipdf-db` 向前兼容，不破坏 v1/v2 升级链路）：
     - `annotationStorage.listAll()`、`annotationStorage.replaceAll(records)`、`annotationStorage.mergeMany(records)`
     - `vocabStorage.replaceAll(entries)`、`vocabStorage.mergeMany(entries)`
     - `readerStorage.updateDocumentMeta(id, patch)`（更新 `importedPdfAnnotIds`、`pdfAnnotationsSuppressed`）
     - `readerStorage.mergeDocuments(metas)` / `readerStorage.replaceDocumentMetas(metas)`（`replace` 模式下保留仍匹配的本地 `documentBlobs` 或按提示清空元数据，避免误删已缓存的大 PDF 文件，或仅更新元数据索引）

2. **`src/core/storage/backup.ts`**：
   - `createWorkspaceBackup(options?: { includeApiKey?: boolean }): Promise<WorkspaceBackupV1>`：
     - 汇总 `documents`、`annotations`、`vocab`、`bookmarks`（Phase 6 后自动接入）、`reader` 与 `translation` 设置；
     - 默认 `includeApiKey: false` 时清空 `translationSettings.ai.apiKey`，并在 `includesApiKey` 字段如实标记。
   - `parseWorkspaceBackup(rawText: string): WorkspaceBackupV1`：
     - 严格校验 JSON 结构、`format === 'lexipdf-workspace-backup'`、`version === 1` 及每类记录的字段合法性（复用 `isAnnotation` / `isVocabEntry` 守卫，过滤损坏字段并给出清晰错误提示）。
   - `restoreWorkspaceBackup(backup: WorkspaceBackupV1, mode: BackupImportMode): Promise<BackupImportSummary>`：
     - **`merge` 模式（默认）**：
       - `documents`：按 `id` 合并，保留较新的 `lastOpenedAt` 并合并 `importedPdfAnnotIds` 并集；
       - `annotations`：按 `id` 合并，同 ID 保留 `updatedAt` 较大者；
       - `vocab`：按 `normalized` 词形去重合并，保留 `updatedAt` 较大者；
       - `settings`：仅在备份非空时合并，若备份 `includesApiKey === false` 则**保留本地现有 `ai.apiKey` 不被清空**。
     - **`replace` 模式**：在单个事务中清空 `annotations`、`vocab`（及 `bookmarks`）后写入快照内容，覆盖 `settings`（同样保护本地 `ai.apiKey` 若快照未携带），并返回统计摘要。

### 2.4 Markdown 导出模板增强 (`src/core/storage/exporters.ts`)

- 新增类型 `MarkdownExportPreset = 'standard' | 'obsidian' | 'outline'`：
  - **`standard`**（默认，保持与现有导出向后兼容）：按页分组、类型与配色三级标题、引用块 + 批注正文。
  - **`obsidian`**：顶部注入 YAML Frontmatter（`title`、`source: LexiPDF`、`exported_at`、`annotations`、`tags: [pdf-notes]`），每条批注渲染为对应颜色语义的 Obsidian Callout（如 `> [!quote] Page 3 · Highlight (Amber)`），附带页码标签 `#p3`。
  - **`outline`**：紧凑无冗余的层级无序列表（`- **p.3** > 原文 — 批注`），适合直接粘贴到 Notion / 飞书 / 周报。
- 签名扩展为：`exportAnnotationsMarkdown(docName: string, annotations: readonly AnnotationRecord[], preset: MarkdownExportPreset = 'standard'): string`。
- 新增 `copyToClipboard(text: string): Promise<boolean>` 工具函数（优先 `navigator.clipboard.writeText`，提供降级容错与 UI 状态反馈）。

### 2.5 UI 交互集成 (`src/components/`)

1. **原生批注导入提示与入口**：
   - 在阅读工作区顶部（或 `AnnotationsPanel` 顶部）出现一条克制、可关闭的浅色提示横幅（沿用暖纸编辑风格，不遮挡 PDF 正文）：
     - 例：`Found 6 annotations in this PDF. [Import to LexiPDF] [Dismiss]`
   - 若用户点 Dismiss，右侧 `Notes` 面板顶部仍保留一个次级入口按钮「Import PDF notes (6)」，随时可触发导入。
2. **工作区备份与恢复弹窗 (`src/components/layout/WorkspaceBackupModal.tsx`)**：
   - 入口放在顶部栏设置菜单或设置弹窗中（新增「Backup & Restore」入口，不增加顶栏杂乱图标）；
   - **导出区**：展示当前本地数据统计（文档数、批注数、生词数），勾选框「Include AI API key (not recommended for sharing)」（默认不勾选），按钮「Export `.lexipdf.json`」；
   - **导入区**：选择 `.lexipdf.json` 文件后先展示**预览摘要**（快照时间、包含条数），单选导入模式：`Smart merge (recommended)` / `Replace local data`（选 Replace 时展示醒目警告提示），点击确认执行恢复并立即刷新内存中的所有 Store（`Reader`、`Annotation`、`Vocab`、`Translation`）。
3. **Markdown 导出微弹窗/下拉 (`src/components/annotations/AnnotationsPanel.tsx`)**：
   - 点击 Markdown 导出旁的小下拉或弹出菜单，支持切换预设（`Standard` / `Obsidian` / `Outline`，记住上次选择），提供「Download `.md`」和「Copy Markdown」两个动作。

---

## 3. 验收标准

1. **类型检查与构建**：`npm run typecheck` 与 `npm run build` 零错误通过（且 `zh-CN.ts` 与 `en.ts` 键集在编译期严格一致）。
2. **测试覆盖**：原有 140 项测试全部保持通过，新增 `tests/phase5I18n.test.tsx`、`tests/phase5PdfInterop.test.ts`、`tests/phase5Backup.test.ts` 与 `tests/phase5Ui.test.tsx`，覆盖：
   - `resolveLocale`（`auto` 识别 `zh-CN`/`zh-TW`/`zh-HK`/`en-US`、手动覆写 `zh-CN`/`en`）、插值替换、中英词典键完整性校验；
   - 切换中文界面后核心页面（欢迎页、顶栏、侧栏、翻译设置、快捷键弹窗、备份弹窗）实时切换为中文且 `document.documentElement.lang === 'zh-CN'`，重启后从 IndexedDB 恢复所选语言；
   - `pdfBoxToNormalizedRect` 与 `normalizedRectToPdfBox` 的精确互逆（含非零 `CropBox` 与 4 方向页面旋转）；
   - `exportAnnotatedPdf` 输出标准 PDF 注释对象（验证 `/Highlight`、`/Underline`、`/StrikeOut`、`/Square`、`/Text`、`/QuadPoints`、`/AP`、`/NM` 均存在于导出的 PDF 字典中）；
   - 完整 Round-trip 测试：创建 5 类标注 → 导出 PDF → 载入导出的 PDF → 探测并导入原生批注 → 修改 1 条颜色 + 删除 1 条 → 再次导出 PDF → 确认导出的 PDF 仅含最新批注且零重复/零幽灵批注，同时保留原 PDF 内的 `/Link` 注释；
   - `nearestAnnotationColor` 边界颜色测试；
   - `createWorkspaceBackup` 默认脱敏 `apiKey`、`parseWorkspaceBackup` 畸形输入拦截、`restoreWorkspaceBackup` 在 `merge`（冲突按最新 `updatedAt` 胜出 + 保留本地 `apiKey`）与 `replace` 两种模式下的正确性；
   - 3 种 Markdown 预设格式校验与特殊字符转义；
   - UI 交互测试：探测横幅导入流程、防重影 `annotationMode` 切换、导入备份后实时刷新笔记与生词列表。
3. **视觉与外部兼容性验证**：
   - 导出 PDF 经 `pdftoppm` 渲染验证高亮/下划线/删除线/框选/便利贴外观清晰无错位，且在无头 Chromium 实测导入接管后页面无重影。
