# Phase 3 实施计划：完整标注系统、标准 PDF 写回导出与生词本

## 1. 阶段目标

在 Phase 1（专业阅读）与 Phase 2（分层翻译）基础上，补齐完整的 **PDF 批注、标准 PDF 写回导出、生词本与页内生词注音（Ruby Gloss）** 闭环：
- **多形态标注**：支持 5 色文本高亮（Amber / Mint / Sky / Rose / Violet）、下划线、删除线、区域框选（面向公式/图表）以及页面自由批注点（Sticky Note），所有标注在任意缩放倍率与四方向旋转下严丝合缝。
- **双轨持久化与标准写回**：实时结构化保存至 IndexedDB，支持在右侧 `Notes` 面板筛选/检索/编辑/点击跳转/导出 Markdown；同时通过 `pdf-lib` 支持**标准 PDF 写回导出**，导出的 `.pdf` 在 Chrome、Adobe Acrobat、macOS 预览等第三方阅读器中均可正常呈现标注与批注内容。
- **查词—标注—生词一体化**：在划词悬浮气泡顶部操作栏无缝集成「5 色高亮 / 下划线 / 删除线 / 批注 / 收藏生词」，一键将不认识的词连同音标、译文、上下文例句和页码收入生词本。
- **生词本与页内生词注音（Inline Gloss）**：在右侧 `Vocabulary` 面板支持筛选、发音、**点击原位跳回 PDF 对应页**、导出 Anki TSV / CSV / Markdown，并支持开启轻量「页内生词注音」，在已收藏生词上方以克制微型标签展示中文提示。

---

## 2. 核心模块与接口规格

### 2.1 领域模型 (`src/types/annotation.ts`、`src/types/vocab.ts`，统一从 `src/types/index.ts` 导出)
- `AnnotationKind = 'highlight' | 'underline' | 'strikethrough' | 'area' | 'note'`
- `AnnotationColor = 'amber' | 'mint' | 'sky' | 'rose' | 'violet'`
- `AnnotationTool = 'select' | 'area' | 'note'`
- `AnnotationRecord`：
  - `id: string`
  - `documentId: string`
  - `pageNumber: number`（1-based）
  - `kind: AnnotationKind`
  - `color: AnnotationColor`
  - `rects: NormalizedRect[]`（未旋转页面 `[0, 1]` 归一化坐标，与 Phase 2 `normalizeSelectionRect` 坐标系完全一致）
  - `quote: string`
  - `comment: string`
  - `createdAt: number`
  - `updatedAt: number`
- `VocabEntry`：
  - `id: string`
  - `word: string`
  - `normalized: string`（小写去重键）
  - `lemma?: string`
  - `phonetic?: string`
  - `audioUrl?: string`
  - `summaryZh: string`
  - `contextualNote?: string`
  - `contextSentence?: string`
  - `documentId?: string`
  - `documentName?: string`
  - `pageNumber?: number`
  - `rects?: NormalizedRect[]`
  - `createdAt: number`
  - `updatedAt: number`

### 2.2 坐标反算与标准 PDF 写回导出 (`src/core/pdf/`)
1. `annotationCoords.ts`：
   - `denormalizeRect(rect: NormalizedRect, rotation: number): NormalizedRect`：`normalizeSelectionRect` 的严格逆变换，将存储的未旋转 `[0, 1]` 坐标映射到当前显示旋转角度（`0 | 90 | 180 | 270`）下的百分比 CSS 坐标（`x, y, width, height ∈ [0, 1]`）。
   - `normalizedRectToPdfBox(rect: NormalizedRect, pageWidth: number, pageHeight: number, pageRotate: number)`：将未旋转 `[0, 1]` 坐标精确换算到 `pdf-lib` 页面左下角原点的 PDF 点位坐标 `{ x, y, width, height }`（兼容原 PDF 自身带 `CropBox` 或固有页面旋转角度的情况）。
2. `exportPdf.ts`：
   - `exportAnnotatedPdf(rawBytes: Uint8Array, annotations: AnnotationRecord[]): Promise<Uint8Array>`：
     - 使用 `pdf-lib` 载入原始 PDF 字节流，按页遍历该文档的全部 `AnnotationRecord`：
       - `highlight`：绘制对应配色半透明矩形（`opacity: 0.34`）；若包含 `comment`，同步挂载标准 PDF `/Text` 批注对象写入 `/Contents`；
       - `underline`：沿选区底边绘制对应配色清晰下划线；
       - `strikethrough`：沿选区中线绘制对应配色删除线；
       - `area`：绘制半透明底色 + 1.5pt 边框矩形，若有 `comment` 同步写入 PDF 批注；
       - `note`：在锚点位置绘制精致批注标记并写入标准 PDF `/Text` 便利贴批注（含 `/Contents` 与 `/T` 标题），确保外部阅读器可见。
     - 返回标准 PDF `Uint8Array`，并在前端提供工具触发安全下载（`<原文件名>-annotated.pdf`）。
3. `src/core/storage/exporters.ts`：
   - `exportAnnotationsMarkdown(docName: string, annotations: AnnotationRecord[]): string`：按页码有序分组，输出干净的 Markdown（含页码标题、类型/颜色标识、原文引用块与批注正文）。
   - `exportVocabAnkiTsv(entries: VocabEntry[]): string`：输出 Anki 可直接导入的制表符分隔 TSV（正面：单词+音标；背面：中文释义+语境解析+原句；标签/来源）。
   - `exportVocabCsv(entries: VocabEntry[]): string`：标准 RFC 4180 转义 CSV（带 UTF-8 BOM 防止 Excel 中文乱码）。
   - `exportVocabMarkdown(entries: VocabEntry[]): string`：结构化 Markdown 生词笔记。

### 2.3 存储与解耦状态管理 (`src/core/storage/db.ts`、`src/store/`)
- **IndexedDB 零破坏扩展**：直接复用 `lexipdf-db` 中已预留的 `annotations` 与 `vocab` object store（均为外置主键 `id`，无需重建 store，兼容 v1/v2 升级测试），并补齐强类型 `annotationStorage` 与 `vocabStorage` CRUD 方法（同时在 `removeDocument` 时保留用户生词本，可选清理或保留关联数据，保证用户学习沉淀不误删）。
- **`src/store/useAnnotationStore.tsx`**（采用 `useSyncExternalStore` + `Actions/State` 拆分，绝不触发 `PdfPage` Canvas 重绘）：
  - 管理当前文档的标注列表 `annotations`、当前工具 `activeTool: 'select' | 'area' | 'note'`、当前默认色 `activeColor`、当前选中/高亮聚焦的 `focusedAnnotationId`（点击侧栏条目时跳转并短暂脉冲提示对应标注）、导出中状态。
- **`src/store/useVocabStore.tsx`**（同样采用 `useSyncExternalStore` 解耦）：
  - 管理全量生词 `entries`、快速去重判断 `isSaved(word)`、页内注音开关 `showInlineGloss`（持久化至 localStorage 或 `settings` store），支持一键增删改与按当前文档/全部文档筛选。

### 2.4 页面叠加层组件 (`src/components/viewer/`)
1. **`AnnotationLayer.tsx`**（挂载于每个 `PdfPage` 内部）：
   - 按 `denormalizeRect(rect, effectiveRotation)` 以百分比绝对定位渲染当前页全部标注：
     - `highlight`：柔和编辑级半透明色带（Paper/Sepia 使用 `mix-blend-mode: multiply` 保证文字清晰锐利，Dark 模式下使用柔和半透明高亮不糊字）。
     - `underline` / `strikethrough`：细腻彩色线条。
     - `area`：柔和底色 + 1.5px 实线边框。
     - 带 `comment` 的标注与 `note` 标注：在右上角或锚点渲染精致微型批注气泡徽章，点击可弹出轻量批注编辑/查看浮层或联动右侧 `Notes` 面板。
   - **指针事件纪律**：
     - 当 `activeTool === 'select'` 时，叠加层容器 `pointer-events: none`，仅批注徽章/操作点可点击，**完全不干扰 TextLayer 原生划词**。
     - 当 `activeTool === 'area'` 时，切换为十字准星，支持在页面上拖拽框选区域（实时半透明预览框），松手创建 `area` 标注并自动打开右侧 `Notes` 聚焦编辑评论。
     - 当 `activeTool === 'note'` 时，点击页面任意位置落下批注点，并自动聚焦编辑评论。
     - 按 `Escape` 随时回到 `'select'` 模式。
2. **`GlossLayer.tsx`**（可选「页内生词注音」叠加层）：
   - 仅当 `showInlineGloss === true` 时渲染当前文档、当前页已收藏且带 `rects` 的生词。
   - 在单词第一块归一化矩形正上方渲染极克制的微型中文释义芯片（`pointer-events: none`，单行截断约 10 字以内，不遮挡原文、随缩放和旋转精准贴合）。

### 2.5 悬浮气泡、顶栏与右侧检查器集成
1. **`SelectionPopover.tsx` 融合升级**：
   - 在顶部轻操作条左侧无缝融合：
     - 5 枚精致圆形配色圆点（点击直接为当前选区创建对应颜色高亮）；
     - 下划线（Underline）、删除线（Strikethrough）、添加批注（MessageSquarePlus，高亮并打开批注编辑）；
     - 收藏/取消收藏生词（Bookmark，已收藏时呈现高亮填充态）；
   - 右侧保留 Phase 2 的朗读、复制、AI 语境、固定到右侧栏与关闭按钮，用细竖线清晰分组。
2. **`TopBar.tsx` 增强**：
   - 打开文档时，在工具栏增加紧凑优雅的标注工具组：选择 / 区域框选 / 批注点、页内生词注音开关（带激活态）、以及「导出带标注 PDF」快捷按钮（点击即生成并下载，带轻量成功/失败状态提示）。
3. **`RightInspector.tsx` 完整填充**：
   - **`Notes` 标签页 → `AnnotationsPanel.tsx`**：
     - 顶部颜色圆点筛选条（All + 5 色）+ 批注关键词搜索框；
     - 快捷导出按钮：「导出 PDF（写回）」与「导出 Markdown」；
     - 按页码分组列出标注卡片（左侧配色细竖条、类型标签、页码、原文摘录、可实时编辑保存的批注输入框、删除按钮），点击卡片平滑跳回对应 PDF 页并短暂高亮脉冲指示位置。
   - **`Vocabulary` 标签页 → `VocabPanel.tsx`**：
     - 顶部「页内注音」开关 + 范围切换（当前文档 / 全部生词）+ 生词搜索框；
     - 导出菜单/按钮：Anki TSV / CSV / Markdown；
     - 生词卡片展示单词、音标、发音按钮、中文主释义、原文上下文例句，以及来源页码徽标（点击直接跳回当前文档对应页并脉冲定位，支持删除）。

---

## 3. 验收标准

1. `npm run typecheck`、`npm run test`、`npm run build` 全部零错误通过（Phase 1 + Phase 2 原有 99 项测试继续全绿）。
2. 新增全面单元测试覆盖：
   - 四方向旋转下 `normalizeSelectionRect` 与 `denormalizeRect` 的严格互逆性；
   - `normalizedRectToPdfBox` 坐标系转换精度；
   - `exportAnnotatedPdf` 真实 `pdf-lib` 写回（含高亮、下划线、删除线、区域、批注，且输出的 PDF 可被 `pdf-lib` 与 `pdfjs-dist` 正常重新加载无损解析）；
   - Markdown / Anki TSV / CSV（含特殊字符转义）导出格式校验；
   - `annotationStorage` & `vocabStorage` 持久化与去重读写；
   - 交互组件测试：划词高亮创建、收藏生词与跳回、批注编辑删除、且整个过程不触发 PDF Canvas 重绘。
3. 三套主题（Paper / Sepia / Dark）下 5 色高亮清晰耐看、文字可读性高，区域框选、批注徽章、页内注音与侧栏卡片视觉和谐统一。
