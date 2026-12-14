# Phase 22 实现思路与审查记录（v0.13.0）

## 1. 设计思路与实现摘要

Phase 22「读过就记住（learn what you read）」面向 `0.13.0`，闭合 LexiPDF 的「阅读 → 收藏 → 记住」闭环。本阶段以共享的**单页文本模型与词级标记图**为基础，一次落地三项学习能力（活语境与挖空复习、认识的词与分级建议注音及阅读难度、文档术语表与术语预览）以及对应入口。需求与架构见[计划文档](../plans/22-phase22-learn-what-you-read.md)、[实现简报](../design/phase22/brief.md)、[工单列表](../design/phase22/work-orders.md)与[样式规范 v1.6](../design/STYLE_GUIDE.md)。

全阶段坚守三项核心产品原则：**默认安静**（不开启页内注音 `G` 时，PDF 页面不绘制任何新增元素；建议注音还需读者主动选择水平）、**读者决定**（所有自动识别均标注为建议或自动识别，绝不自动收藏、评分、标为认识、加入术语表或自动重译）、**同一份词图**（收藏注音、建议注音与术语下划线全部出自 `computeWordMarks`，共享同一套坐标映射）。

### 1.1 分波次架构与工单摘要

| 波次 / 工单 | 合入提交 | 实现摘要 |
| --- | --- | --- |
| Wave 1 · [WP0 素材与文案](../design/phase22/evidence/WP0/notes.md) | `2c17df5` | 追加 6 枚 `/* @__PURE__ */` 概念图标、导出 5 份插画与小图形 SVG、`EmptyGlossaryIllustration`、合并三主题及纸面令牌到 `tokens.css`、补齐中英文各 148 个新键并建立源码守门测试 |
| Wave 1 · [WP1 契约与存储](../design/phase22/evidence/WP1/notes.md) | `55c9c8f` | 冻结 §3.2 全部数据结构、`vocabularyPreferences`、`contextsRead`、`mergePhase22`、`db.ts` 存取与 D6 删文档解链、`syncMerge`/`backup` 合并与剥离 `level`、`wordMarkSources` 外部接缝、`onceHints`、`openReviewDeck(options?)` 以及 `App.tsx` 空闲懒加载 `<LearningRuntime />` |
| Wave 2 · [WP2 页面文本模型与词标记](../design/phase22/evidence/WP2/notes.md) | `5733bf6` | 固化 8 份 v0.12 原位收藏注音快照；实现分句（200/200 语料通过）、分词、`pageText` 空闲切片缓存、`wordGeometry` 坐标映射、`computeWordMarks`、`useWordMarks` 与重构后的 `GlossLayer` |
| Wave 2 · [WP3 活语境](../design/phase22/evidence/WP3/notes.md) | `8699c1f` | 实现 `contexts.ts`（去重、相似度、5 条容量与优先级保护、每天每文档最多 1 条自动记录）与 `useVocabStore` 语境增删/设为主语境/撤销及 1.5 秒曝光订阅，并在查词 `select()` 接入语境捕获 |
| Wave 2 · [WP4 词频分级、认识的词与阅读难度](../design/phase22/evidence/WP4/notes.md) | `1a67c42` | 离线脚本 `build-word-tiers.mjs` 基于本地 ECDICT（MIT，写入 `NOTICE`）生成可复现的 `wordTiers.json` 与 `tierMeanings.json`；实现懒加载器、`knownWords` 解析/成熟度规则、`useKnownWords` 存储与纯函数 `readingLevel` |
| Wave 2 · [WP5 术语检测与 AI 提示词](../design/phase22/evidence/WP5/notes.md) | `7af6456` | 实现 `terms.ts`（100 行原创语料 60 TP / 0 FP / 0 FN，支持参考文献截断）、`useGlossary` 文档/全局术语存储、`glossaryPrompt` 与 `aiProvider`/`router`/`paragraphTranslation` 集成（R10 沿用 `paragraph-v1` 并按段哈希标记 `outdated`） |
| Wave 3 · [WP6 复习挖空与预习](../design/phase22/evidence/WP6/notes.md) | `f8d589c` | 实现 `clozeFace`（2/3 挖空与语境轮换）、`ClozeCard`（R5 无 JS 测宽、`ink-stroke` 揭晓、可选拼写检验建议评分、`C` 换句、`J` 跳转）、离线 `PreviewDeck`（R16 仅本地词典链、不写 FSRS）及单次提示 |
| Wave 3 · [WP7 生词列表与拇指索引](../design/phase22/evidence/WP7/notes.md) | `42c500a` | 为生词本新增多语境芯片列表、`ContextDetails`（R1 丝带主语境标记、悬停原句预览、R17 添加选中句子、可撤销移除）、A–Z 分组与 `VocabList.css` 竖向拇指索引（R3） |
| Wave 3 · [WP8 生词设置、建议注音与阅读难度](../design/phase22/evidence/WP8/notes.md) | `6bcbc7f` | 落地 `VocabularyRuntime`、设置第 9 个标签「生词」（`VocabularySettings` 与 `KnownWordsImport`）、文档详情阅读难度标尺（`ReadingLevel`）与工作台难度标签、R15 查词弹窗页脚及 `K`/`S` 快捷键 |
| Wave 3 · [WP9 术语表与术语预览](../design/phase22/evidence/WP9/notes.md) | `1b28a98` | 落地 `glossaryView` 轻量请求存储、`GlossaryRuntime`（5 秒扫描调度与术语预览注册）、280 px 术语预览卡 `TermPeek`（支持固定与 `Enter`/`P`/`E`/`Esc`）、目录「目录 · 术语」切换器、R4 书后索引式 `GlossaryPanel`、选区「加入术语表」及 AI「已按你的术语表翻译」/「术语表已更改 · 重新翻译」 |
| Wave 4 · [WP10 命令面板与快捷键](../design/phase22/evidence/WP10/notes.md) | `58b60f3` | 在命令面板新增 5 项学习指令（支持中文拼音首字母检索，动态懒加载 `VocabularyRuntime` 与 `glossaryView`），在快捷键参考「翻译与生词」区补齐 `K`/`S`/`C`/`J`/`E` |
| Wave 5 · [WP11 收官与端到端走查](../design/phase22/evidence/WP11/notes.md) | 当前分支 | 启用全部 90 项源码守门（移除 `skipIf`）、升级至 `0.13.0` 与新版 What's New、在 headless Firefox 下走查 12 页样本、真实 arXiv 论文、300 页长文档及 52 项视觉回归快照、修正 7 项联调与走查缺陷并补齐全部文档 |

> 注：WP0–WP7 由 Codex CLI（`gpt-6.3-astra`，low）完成编码实现；WP7 终验期间 Codex 账户触及配额上限，经用户一次性授权，WP8–WP11 剩余编码与收官由架构师直接完成。

### 1.2 裁决 R1–R21 落地对照

| 裁决 | 内容 | 落地方式 |
| --- | --- | --- |
| R1 | 主语境标记弃用星形，改用丝带缺口 | `src/components/ornaments/art/context-primary.svg` 配 `--context-primary-ink`，用于 `ContextDetails.tsx` 与 `ClozeCard.tsx` |
| R2 | 术语下划线 1 px 虚线，建议注音保持点线 | `src/styles/annotations.css`：`.word-mark[data-kind="suggest"]` 为 `1px dotted`，`.term-mark` 为 `1px dashed` |
| R3 | 竖向拇指索引与三项隐藏条件 | `src/components/vocab/AlphaList.tsx` + `VocabList.css`，经 `--cut-y` 驱动 `translateY`，词数 < 30、面板宽 < 280 px 或无需滚动时隐藏 |
| R4 | 书后索引样式 + 三字段行内编辑 | `src/components/layout/GlossaryPanel.tsx` + `glossary.css`，展示衬线术语、无衬线全称/译名与右侧页码，编辑态展开术语/全称/译名三框 |
| R5 | 挖空宽度不靠 JS 测量 | `ClozeCard.tsx` + `ReviewDeck.css` 使用 `visibility: hidden` 占位，揭晓后转为可见并播放 `ink-stroke` |
| R6 | 铅笔对勾 16 × 12 描线 | `GlossLayer.tsx` 与 `annotations.css` 使用 `known-tick` 路径及 `--known-tick-ink`，完成后淡出并移除节点 |
| R7 | 独立懒加载样式文件 | 新建 `VocabList.css` 与 `ReadingLevel.css`，由各自组件按需引入，入口 CSS 零增量 |
| R8 | `peekPageText(doc, docInstance, page)` 签名 | `src/core/pdf/pageText.ts` 与 `peekPageLayout` 保持一致的键签名 |
| R9 | 术语预览 350 ms 延时与 280 px 宽 | 复用 `PEEK_HOVER_DELAY_MS`（350 ms）与 280 px `TermPeek` 卡片材质 |
| R10 | 段落缓存沿用 `paragraph-v1`，查词仅在非空时附哈希 | `paragraphTranslation.ts` 保留 `paragraph-v1` 并在缓存记录写入 `glossaryHash`；`router.ts` 仅在哈希非空时拼接键 |
| R11 | 收藏词在其来源页仅标注原位，其余页标首次出现 | `computeWordMarks` 与 `GlossLayer` 严格执行每词每页最多一处注音 |
| R12 | 术语每页仅标首次出现且不标定义句内部 | `computeWordMarks` 过滤 `definedAt` 所在句并每页去重 |
| R13 | 阅读难度过期判定含 `knownVersion` 2% 阈值与 `tier` / 档位变化 | `ReadingLevel.tier` 与 `knownVersion` 由 `isStale()` 共同校验 |
| R14 | 拆分为 `glossTier` 与 `suggestGlosses` 两项偏好 | 关闭建议注音只写 `suggestGlosses: false` 并保留 `glossTier`；阅读难度默认使用 `glossTier ?? 'cet4'` |
| R15 | 查词弹窗页脚面向所有单个拉丁词显示 | `TranslationActions` 按未收藏/已收藏/已认识三态展示 `Save word · S`、`I know this · K` 与 `Mark as unknown · K` |
| R16 | 预习模式纯本地零网络请求 | `PreviewDeck.tsx` 仅按自定义词典 → 核心词表 → `tierMeanings` 顺序取义，过滤无义词 |
| R17 | 「添加选中的句子」直接置于语境行末 | `ContextDetails.tsx` 展开行末尾渲染幽灵按钮，仅当当前页选区包含该词时可用 |
| R18 | 放弃命令面板「查看此词的语境」 | 已在 `design/phase22/manifest.json` 注明，仅在卡片详情使用 `WordContexts` |
| R19 | 样式规范升至 v1.6 | 已更新 `design/STYLE_GUIDE.md` 至 v1.6 并记录变更日志 |
| R20 | 落地三幅新插画与预习动图 | `EmptyGlossaryIllustration`、`spot-known-words`、`spot-words-first`、`words-first` 均已接入对应懒加载表面 |
| R21 | 共享单次提示模块并随新手引导重置 | `src/store/onceHints.ts` 统一管理 `cloze` 与 `term-peek`，`replayFirstSteps()` 同步清空 |

### 1.3 体积与资源预算

以合入前的 `5bbb823`（v0.12.0）生产构建为基线，对比最终 v0.13.0 构建：

| 项目 | v0.12 基线 | v0.13 最终值 | 预算 / 变化 |
| --- | ---: | ---: | --- |
| 入口 JS（`index-*.js`） | 248,138 B | **222,369 B**（73.52 kB gzip） | **-25,769 B**（硬上限 `< 500 kB`） |
| 入口 CSS（`index-*.css`） | 125,026 B | **128,419 B** | **+3,393 B**（阶段预算 ≤ +5,000 B，硬上限 ≤ 132,960 B） |
| `dist/index.html` 预加载项数（`CORE_ASSETS`） | 35 | **35** | **不变**（0 个阶段 22 数据或懒加载分包进入预缓存） |
| `wordTiers.json` / 分包 | — | 99,204 B 分包 | 数据 **56,291 B** gzip / 分包 **55.32 kB** gzip（≤ 60 kB） |
| `tierMeanings.json` / 分包 | — | 211,609 B 分包 | 数据 **90,403 B** gzip / 分包 **94.56 kB** gzip（≤ 160 kB） |
| `VocabularySettings` 分包 | — | 9,207 B | **3.29 kB** gzip（≤ 12 kB） |
| `GlossaryPanel` 分包 | — | 8,565 B | **2.96 kB** gzip（≤ 10 kB） |
| `ReadingLevel` JS / CSS | — | 6,450 B / 2,684 B | 2.70 kB gzip，仅展开文档信息时懒加载 |
| `VocabularyRuntime` / `GlossaryRuntime` | — | 7,383 B / 3,860 B | 3.53 kB / 1.96 kB gzip（≤ 12 kB） |
| `ContextDetails` / `TermPeek` | — | 5,670 B / 3,025 B | 均懒加载（≤ 12 kB） |

## 2. 联调与真实浏览器走查发现并修正的问题

在 WP6–WP11 跨工单整合与 headless Firefox（WebDriver BiDi）实机走查中发现并修复 7 项缺陷：

| # | 所属工单 | 发现的问题 | 修正提交与方案 |
| --- | --- | --- | --- |
| 1 | WP6 | `tests/phase22Preview.test.tsx` 在高频执行下偶现按键竞态：`vocab.save` 同步更新存储但 `busy` 在微任务 `finally` 才清除，导致立即按 `ArrowRight` 被丢弃 | `e70185f`：测试等待 `Next` 按钮恢复可用后再按键，消除偶发抖动 |
| 2 | WP4 | 实机打开 12 页样本并开启 IELTS 建议注音时，前 2,000 高频基础词 `well`（释义「井」）与 `suggest`（「提议」）因 ECDICT 标有 `zk gk toefl` 却无 `cet4` 标签而被建议注音，与 `readingLevel.ts` 将 band 1 视为已知词的规则不一致 | `68089ed`：`createTierSource` 的 `above` 增加 `tiers.band(lemma) !== 1` 过滤并补充回归测试，基础高频词不再被误标 |
| 3 | WP6 | 实机截图 `walk-preview-card--paper--en.png` 中，预习卡切换词条后程序将焦点移至非交互标题 `.review-word` 供读屏朗读，浏览器为其绘制了陶土色 `:focus-visible` 矩形边框 | `e91c31f`：`ReviewDeck.css` 补充 `.review-dialog .review-word:focus, .review-dialog .review-word:focus-visible { outline: none; box-shadow: none; }` |
| 4 | WP8 | 实机运行 `design/phase18/tools/hit-audit.js` 报告 `Open Ambience`（109 × 28）、`Preview them`（94 × 28）与 `Words to know first` 词条按钮（28–72 × 28）高度不足 32 px | `9e7b0c3`：`VocabularySettings.css` 与 `ReadingLevel.css` 对应按钮改用 `var(--control-md)`（32 px / 触控 44 px） |
| 5 | WP9 | 实机 `hit-audit.js` 报告术语行 `⋯` 按钮（24 × 24）与 `p. 1` 页码按钮亚像素不足 32 px，且 `@media (hover: none)` 使无鼠标的 headless Firefox 静息态显示操作图标 | `750b58d`：`glossary.css` 为 `.glossary-row-actions .popover-trigger` 增加 `::before` 扩展点击区、`.glossary-pages` 改用 `--control-md`，并将常显媒体查询改为 `@media (pointer: coarse)` |
| 6 | WP8 | `RightInspector.tsx` 静态引入 `ReadingLevelRow`，导致文档打开时顺带提前拉入 `ReadingLevel.css`、`VocabularyRuntime`、`readingLevel`、`wordTiers` 与 `useKnownWords` | `f628a99`：`RightInspector.tsx` 将 `ReadingLevelRow` 改为仅在展开「文档信息」时 `React.lazy` 懒加载，拆出独立 `ReadingLevel` JS/CSS 分包 |
| 7 | WP11 | `tests/phase3Interaction.test.tsx:162` 在等待 `<PdfViewer>` 后同步查询「笔记」标签，高并发下偶发早于 `<RightInspector>` 独立 `<Suspense>` 解析完成 | `14fbc4b`：改为 `await screen.findByRole('tab', { name: '笔记' })` 正确等待懒加载面板（未削弱任何断言） |

## 3. 各工单记录的偏离与说明

- **WP0**：源码守门测试为既有 `App.tsx` `themeColors` 与 `ReviewDeck.css` / `annotations.css` 两处既有动画行设置窄范围白名单；`tests/firstSteps.test.tsx` 仅豁免 `level.sampled` 一项含数字占位的新文案键。
- **WP4**：`wordTiers.json` 采用前沿编码（front-coding）+ 调色板索引格式（脚本头部完整注释并经 `tests/phase22Tiers.test.ts` 全量往返校验），将 18,994 个词元压至 56,291 B gzip。
- **WP8**：因新增第 9 个设置分类「生词」，同步更新既有测试 `tests/phase16Settings.test.tsx` 与 `tests/phase21About.test.tsx` 对标签总数的断言；`VocabularySettings` 与 `KnownWordsImport` 对话框均补充 `scroll-area` 类以满足 `tests/phase19Overflow.test.tsx`。
- **WP9**：`tests/phase13Peek.test.tsx` 1 行补充 `subject.kind === 'internal'` 类型收窄；`src/store/bilingualTranslation.ts` 扩展 `translateParagraph(paragraph, refresh)` 以在重译流式返回前保留旧译文并提供 4 行 `patchParagraphTranslation` 供双语面板实时响应术语编辑；`.glossary-row` 纵向间距改用 `0` 避免 spacing 审计棘轮增长。
- **WP10**：`shellActions.tsx` 中 `openGlossary` 亦走动态 `import()` 保持 `glossaryView` 懒加载；由于 3 枚概念图标组件与 5 项动作描述位于入口，单工单相对 WP9 增长 2,000 B，但总入口 JS 仍比 v0.12 基线低 25,747 B。
- **WP11**：同步将 `src/components/layout/WhatsNewCard.tsx` 中的 `WHATS_NEW_VERSION` 升至 `'0.13'`，确保从 v0.12 升级的老用户能看到新版 What's New 卡片，并更新 `phase7Ui`、`phase14ReadingSession`、`phase16Welcome` 旧版本号断言及 `phase3Interaction` 一处 `<Suspense>` 等待。实机走查与 52 项视觉快照均采用本机 headless Firefox WebDriver BiDi。

## 4. 验证结果

- **类型与构建**：`npx tsc --noEmit` 0 错误；`npm run build` 0 警告。
- **自动化测试**：`npx vitest run --maxWorkers=4` 连续 3 轮全量通过，每轮 **136 个测试文件、1,723 项测试全部通过**（含 90 项无 `skipIf` 的 Phase 22 源码守门与 150 条中英文文案逐字比对）。
- **视觉回归快照**：`node design/phase19/tools/visual-snapshots.mjs --out /tmp/lexipdf-phase22-snapshots` 52/52 全部生成通过，并目检 `settings-general`、`palette` 与 `reader-default` 无回归。
- **对比度与规范审计**：
  - `design/phase22/tools/contrast.py`：**47/47** 通过；
  - `design/phase16/tools/contrast.mjs`：**221/221** 通过；
  - `design/phase17/tools/contrast-depth.mjs`：**45/45** 通过；
  - `design/phase19/tools/spacing-audit.mjs`：**38 处非标准间距（未标注 0 处）**，与 Phase 21 持平未增长；
  - `design/phase18/tools/hit-audit.js`：设置生词页、术语表、阅读难度与预习卡 **0 项新增按钮低于 32 px**。
- **实机浏览器走查**（详表与 16 张截图索引见 [WP11/notes.md](../design/phase22/evidence/WP11/notes.md)）：
  - 12 页生成样本：自动检出 `LLM`、`RLHF` 且跳过第 12 页 References；三主题（纸张/护眼/深色）与双语（en/zh-CN）下点线建议注音、虚线术语下划线、目录/术语切换、阅读难度标尺、预习卡、命令面板与快捷键表均验证通过；切换 `G` 与目录/术语测得 `layout-shift` **CLS = 0**；网络记录确认启动时不加载 `wordTiers` / `tierMeanings`，仅开启建议注音后按需请求。
  - 真实 arXiv 论文（`1706.03762v7.pdf`，*Attention Is All You Need*）：无术语时目录保持与 v0.12 完全一致；开启 `G` 与 IELTS 建议注音后在真实排版与连字上正确标出 13 处建议注音。
  - 300 页长文档样本：滚动 120 帧平稳无卡死，跳转至第 150 页后建议注音在 **260 ms** 内出现（≤ 500 ms 预算）。
- **边界守门**：`android-port/`、`public/`、`vite.config.ts`、`tsconfig.json` 与既有 `design/phase16–21/` 全程未改动；无音效/语音新增代码，无内置示例文档，无残留 `.txt` 临时文件。

## 5. 为后续阶段（Phase 23–25）冻结的契约

以下接口与存储结构已在本阶段冻结并由单元测试守护，后续「文库与跨文档检索（Phase 23）」「边栏笔记（Phase 24）」等阶段直接复用：

1. **页面文本模型与文本源**：`PageTextModel`、`TextParagraph`、`TextSpan`、`TextToken`、`PageTextSource`（`src/types/text.ts`）与 `loadPageText` / `peekPageText` / `createPageTextSource`（`src/core/pdf/pageText.ts`）。
2. **词级标记接缝**：`src/store/wordMarkSources.ts`（`TierSource`、`MarkTerm`、`SavedGlossSeen`、`KnownAnnouncement`、`TermPeekHandler`）。
3. **学习数据与合并规则**：`VocabContext`、`KnownWordRecord`、`ReadingLevel`、`VocabularyPreferences`、`GlossaryTerm`、`DocumentGlossary` 与 `src/core/vocab/mergePhase22.ts`（同步与备份 `version: 1` 向后兼容，`level` 始终剥离，D6 删文档解链）。
4. **轻量视图入口接缝**：`src/components/vocab/reviewDeckState.ts`（`openReviewDeck(options?)`）、`src/store/glossaryView.ts`（`openGlossary(options?)`）与 `src/store/onceHints.ts`（`useOnceHint`）。
