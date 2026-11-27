# Phase 8 实施计划（v0.4）：内置 FSRS 间隔重复复习、词频智能注音（Auto-Gloss）与个人书架知识库

## 1. 阶段目标

作为 **LexiPDF v0.4** 的核心交付阶段，Phase 8 聚焦于**把“查过/标过”转化为“真正记住与长期沉淀”**，完成语言学习记忆闭环与多文档个人知识库升级，同时继续严守 Warm Editorial Studio 极简审美、零 `PdfPage` Canvas 重绘、主包 `< 500 kB` 零警告与 100% 中英双语界面标准：

1. **内置间隔重复复习（FSRS-lite 抽认卡 + PDF 语境挖空）**：
   - 在 `Vocabulary` 面板中新增「今日复习（Review · N）」入口，无需导出到外部软件即可在应用内完成科学间隔重复复习；
   - 支持「标准词义卡」与「PDF 原句挖空（Cloze）」两种复习视图、一键发音（快捷键 `R`）、4 档记忆评分（`1` 忘记 / `2` 困难 / `3` 记得 / `4` 简单，实时预览下次复习间隔），并可一键跳回原书对应页（已缓存文档自动打开直达）。
2. **词频分级与智能页内注音（Auto-Gloss）**：
   - 在现有「已收藏生词页内注音」之上，新增可选的**按词汇门槛自动页内注音**（`关闭 / GRE+ / IELTS+ / CET-6+`）及当前文档词汇难度分布分析；
   - 每词每页仅在**首次出现处**以克制的虚线微型标签注音（避免满屏干扰），已收藏生词保持优先高亮样式，点击自动注音可一键收藏进生词本；支持导入/管理「已掌握词表（Known words）」，跳过已认识的词。
3. **个人书架（Library View）与跨文档笔记检索**：
   - 将欢迎页「最近阅读」升级为完整的个人书架：支持文档标签（Tags）、置顶（Pin）、累计专注阅读时长统计（后台标签页自动暂停）、批注/生词数角标、按标签筛选与多维排序；
   - 新增**跨文档笔记与书签全局搜索**：在书架中直接搜索全部已读 PDF 的批注、原文摘录与书签（支持按标注颜色筛选），点击已缓存文档的命中项一键打开并跳页脉冲定位。
4. **工程纪律与协作分工**：
   - 本阶段所有业务代码与测试由 **Codex CLI** 实现，架构师负责计划审查、代码/性能/安全审查、复测与签收；
   - 所有新增 UI 弹窗/重模块按需 `React.lazy` 懒加载，保持主入口 `< 500 kB` 零 Vite 体积警告；所有新增文案 100% 接入 `src/i18n/en.ts` 与 `src/i18n/zh-CN.ts`。

---

## 2. 核心模块与接口规格

### 2.1 领域模型向后兼容扩展 (`src/types/vocab.ts`、`src/types/pdf.ts`、`src/types/backup.ts`)

1. **`VocabSrsState` 与 `VocabEntry` 扩展 (`src/types/vocab.ts`)**：
   ```ts
   export type ReviewRating = 1 | 2 | 3 | 4; // 1=Again, 2=Hard, 3=Good, 4=Easy
   export type SrsCardState = 'new' | 'learning' | 'review' | 'relearning';

   export interface VocabSrsState {
     state: SrsCardState;
     /** Memory stability in days */
     stability: number;
     /** Difficulty clamped to [1, 10] */
     difficulty: number;
     reps: number;
     lapses: number;
     /** Epoch ms when the card is next due */
     dueAt: number;
     lastReviewedAt?: number;
   }

   export type VocabDifficultyTier = 'off' | 'gre' | 'ielts' | 'cet6';

   export interface VocabLearningProfile {
     autoGlossTier: VocabDifficultyTier;
     /** Normalized lowercase words the user already knows (excluded from Auto-Gloss). */
     knownWords: string[];
   }
   ```
   - `VocabEntry` 新增可选字段 `srs?: VocabSrsState`（无 `srs` 字段的旧生词自动视为到期新卡，零迁移成本）。

2. **`PdfDocumentMeta` 扩展 (`src/types/pdf.ts`)**：
   - 新增可选字段：
     - `tags?: string[]`（去重短标签，单文档最多 12 个）
     - `pinned?: boolean`（书架置顶）
     - `readingSeconds?: number`（累计专注阅读秒数，非负整数）

3. **备份快照互通 (`src/types/backup.ts` & `src/core/storage/backup.ts`)**：
   - `WorkspaceBackupV1.data` 新增可选字段 `vocabProfile?: VocabLearningProfile`；
   - `isVocabEntryRecord` / `isDocumentMeta` 兼容并校验 `srs`、`tags`、`pinned`、`readingSeconds`；
   - `mergeDocuments` 合并策略：`tags` 取去重并集、`readingSeconds` 取较大值、`pinned` 沿用较新记录；`vocabProfile` 在 `merge` 模式下合并 `knownWords` 并集。

### 2.2 间隔重复调度引擎与语境挖空 (`src/core/vocab/srs.ts`)

1. **纯函数 FSRS-lite 调度器**：
   - `DEFAULT_SRS_STATE`：新卡默认 `state: 'new', stability: 0, difficulty: 5, reps: 0, lapses: 0, dueAt: 0`。
   - `scheduleReview(current: VocabSrsState | undefined, rating: ReviewRating, now = Date.now()): VocabSrsState`：
     - `rating === 1 (Again)`：增加 `lapses`，进入 `learning` / `relearning`，10 分钟后再次出现，降低稳定性并适度上调难度；
     - `rating === 2 (Hard)`：短增长间隔（新卡 12 小时，复习卡 `max(1d, stability * 1.2)`），微增难度；
     - `rating === 3 (Good)`：标准 FSRS 增长曲线（新卡 1 天，学习中 3 天，复习卡按难度系数与稳定性递增，上限 365 天）；
     - `rating === 4 (Easy)`：大幅延长间隔（新卡 4 天，复习卡 `stability * 2.2+`），适度降低难度；
   - `previewReviewIntervals(current: VocabSrsState | undefined, now = Date.now()): Record<ReviewRating, number>`：返回 4 档评分对应的毫秒间隔，配合格式化函数 `formatReviewInterval(ms, locale)` 显示如 `10m / 1d / 4d` 或 `10 分钟 / 1 天 / 4 天`。
   - `selectDueVocab(entries: readonly VocabEntry[], now = Date.now()): VocabEntry[]`：筛选 `(!entry.srs || entry.srs.dueAt <= now)` 的词条，按「逾期最久优先 → 新词次之」稳定排序。
2. **语境例句挖空 (`buildClozeSegments`)**：
   - `buildClozeSegments(sentence: string, word: string, lemma?: string): Array<{ text: string; blank: boolean }>`：
     - 借助 `cleanPdfText` / `selectionMatches` 与词形变化匹配，精准定位例句中的目标词并拆分为纯文本片段数组（纯 React 渲染，零 HTML 字符串拼接），若例句不含目标词则返回原句且自动回退标准词义卡显示。

### 2.3 词频分级、文档难度分析与智能页内注音 (`src/core/vocab/difficulty.ts` & `src/core/pdf/autoGloss.ts`)

1. **分级词库与基础词豁免 (`src/core/vocab/difficulty.ts`)**：
   - 内置轻量高频基础词豁免表（常见功能词、代词、介词、高频基础动词/名词，确保不会对 `because / people / system / different` 等基础词误打注音）；
   - 基于词长、学术词根/词缀特征与内置 `coreLexicon` + 用户导入 `customDict` 的词目映射，将英文词元归类为 `'basic' | 'cet6' | 'ielts' | 'gre'`，并提供 `meetsDifficultyTier(wordTier, threshold: VocabDifficultyTier): boolean`；
   - 支持用户从文本/CSV 导入「已掌握词表（Known words）」（每行一词或逗号分隔），以及在自动注音芯片上点击「已掌握（不再提示）」即时加入 `knownWords`。
2. **页面智能注音提取与文档词汇统计 (`src/core/pdf/autoGloss.ts`)**：
   - `extractPageAutoGloss(page: PDFPageProxy, pageNumber: number, options: { tier: VocabDifficultyTier; knownWords: ReadonlySet<string>; savedWords: ReadonlySet<string>; lookupMeaning: (candidates: string[]) => Promise<string | undefined> }): Promise<AutoGlossItem[]>`：
     - 扫描 `page.getTextContent()`，逐词经过 `getLemmaCandidates` 还原词形，跳过数字、短词（`< 4` 字母）、基础豁免词、`knownWords`、`savedWords`；
     - 仅保留达到 `tier` 门槛且本地离线词库（`customDict` / `coreLexicon`）可查到简明中文释义的词；
     - **每词每页去重（仅标记该词在本页首次出现位置）**，单页上限 25 个以维持清爽排版，利用与 `extractParagraphs.ts` 相同的视口变换精确算出该词的未旋转 `[0, 1]` 归一化矩形 `rect`；
     - 结果按 `(pdfDoc, pageNumber, tier, knownVersion)` 缓存于 `WeakMap` / 内存，切页与缩放零重复计算。
   - `analyzeDocumentDifficulty(pdfDoc: PDFDocumentProxy, options)`: 惰性采样前若干页（或全页，上限 20 页防大文档卡顿）统计唯一词元数、各等级词占比（Basic / CET-6 / IELTS / GRE）与当前门槛下预计生词数。

### 2.4 存储与状态管理扩展 (`src/core/storage/db.ts`、`librarySearch.ts`、`src/store/`)

1. **零破坏持久化 (`src/core/storage/db.ts`)**：
   - 保持 `DB_VERSION = 3`（不改动 store 结构，避免额外版本迁移风险）：
     - `settings` store 新增键 `'vocabProfile'` 存取 `VocabLearningProfile`；
     - `readerStorage.updateDocumentMeta` 扩展支持更新 `tags`、`pinned`、`readingSeconds`；
     - 新增 `vocabStorage.recordReview(id: string, srs: VocabSrsState)` 原子更新生词复习进度；
     - 新增 `readerStorage.getLibraryStats()`（汇总每份文档的 `annotationCount`、`vocabCount`、`bookmarkCount`）。
2. **跨文档笔记与书签检索 (`src/core/storage/librarySearch.ts`)**：
   - `searchLibraryKnowledge(params: { query: string; color?: AnnotationColor; tag?: string; documents: PdfDocumentMeta[]; annotations: AnnotationRecord[]; bookmarks: BookmarkRecord[] }): LibrarySearchGroup[]`：
     - 支持按关键词检索所有文档的标注 `quote` / `comment` 与书签 `title`（空关键词时可按颜色或标签浏览全部笔记）；
     - 按文档聚合分组，排序遵循置顶优先 → 最近修改优先。
3. **专注阅读计时 (`src/store/useReaderStore.tsx`)**：
   - 当有打开文档且 `!document.hidden` 时，每 30 秒通过已有 `queueWrite` 累加 `readingSeconds` 到当前激活文档（在切换文档、关闭文档或页面隐藏时刷新结转，不引起高频状态重渲染，绝不重绘 Canvas）。
4. **`useVocabStore.tsx` 扩展**：
   - 加载并持久化 `vocabProfile`（`autoGlossTier`、`knownWords`）；
   - 新增 `dueCount`、`reviewWord(entry, rating)`、`setAutoGlossTier(tier)`、`markWordKnown(word)`、`importKnownWords(text)`、`clearKnownWords()`。

### 2.5 UI 与交互集成 (`src/components/`)

1. **生词复习弹窗 (`src/components/vocab/VocabReviewModal.tsx`，`React.lazy` 懒加载)**：
   - 顶部进度条（`3 / 12`）+ 视图切换（`语境挖空 / 词义卡`）+ 关闭按钮；
   - 卡片正面展示单词/挖空原句与发音按钮（`R`），点击或按 `Space` 翻面显示完整释义、语境解析、高亮原句与来源 PDF 跳转按钮；
   - 底部 4 枚记忆评分按钮（`1 Again` / `2 Hard` / `3 Good` / `4 Easy`），每枚标注预计下次间隔；
   - 完成队列后呈现本轮统计摘要（复习数、记得率、继续提前复习/关闭按钮）。
2. **`VocabPanel.tsx` & `GlossLayer.tsx` 升级**：
   - `VocabPanel` 顶部新增「今日复习（N）」主操作条、智能注音门槛下拉（`关闭 / GRE+ / IELTS+ / CET-6+`）、文档词汇难度紧凑摘要条以及「已掌握词表」管理入口（导入/清空）；
   - `GlossLayer` 同时渲染已收藏生词注音（实线强调色）与 Auto-Gloss 难词注音（克制的淡底虚线芯片，鼠标悬停/点击可弹出轻量动作条：「收藏生词」/「标记已掌握」）。
3. **个人书架与跨文档知识库 (`WelcomeScreen.tsx` & `src/components/layout/LibrarySection.tsx`)**：
   - 欢迎页下半区升级为双视图书架：**「书架 / Library」** | **「全部笔记 / All notes」**（`All notes` 面板可按需懒加载）；
   - 书架工具栏包含搜索框、标签筛选芯片、排序下拉（`最近阅读 / 阅读进度 / 阅读时长 / 书名`）；
   - 每张文档卡片展示：书名、页码与进度条、阅读时长、批注数/生词数微徽标、置顶按钮（Pin）以及轻量标签编辑弹出框（新增/移除标签）；
   - 「全部笔记」视图支持跨文档关键词搜索 + 5 色筛选，点击命中条目直接打开已缓存 PDF 并跳转脉冲定位。
4. **快捷键扩充 (`src/utils/shortcuts.ts` & `ShortcutsModal.tsx`)**：
   - `VocabReviewModal` 打开时，内部原生处理 `Space`（翻面）、`1–4`（评分）、`R`（发音），外层全局快捷键受 `dialog[open]` 守卫自动让权，无冲突。

---

## 3. 验收标准

1. **类型检查与零警告构建**：
   - `npm run typecheck` 零错误；
   - `npm run build` 零错误且**零 Vite `>500 kB` 体积警告**（`VocabReviewModal` 等新增重模块均通过 `React.lazy` 独立分包）；
   - `src/i18n/en.ts` 与 `src/i18n/zh-CN.ts` 编译期 100% 键对齐。
2. **全量测试通过**：
   - 原有 29 个测试文件 / 187 项测试全部保持通过；
   - 新增 3 个 Phase 8 测试文件：
     - `tests/phase8Srs.test.ts`：FSRS-lite 四档评分调度单调性、遗忘重置、间隔预览、到期排序、`buildClozeSegments` 变形匹配与边界安全、以及 `srs` 字段备份恢复闭环；
     - `tests/phase8AutoGloss.test.ts`：基础词豁免、门槛过滤（`gre`/`ielts`/`cet6`）、已掌握词/已收藏词排除、每词每页首现去重、坐标对齐、文档难度分布统计；
     - `tests/phase8LibraryUi.test.tsx`：书架搜索/标签编辑/置顶/排序、跨文档笔记检索与一键跳回缓存 PDF、`VocabReviewModal` 键盘复习全流程（`Space` 翻面、`1–4` 评分写回 IndexedDB）、Auto-Gloss 芯片一键收藏与标记已掌握、中英文切换验证，以及确认全程**不触发 `PdfPage` Canvas 重绘**。
3. **版本与文档**：
   - `package.json` 版本号更新为 `0.4.0`，同步更新 `README.md`；
   - 架构师完成代码审查后记录 `resolutions/08-phase8-resolution.md`。
