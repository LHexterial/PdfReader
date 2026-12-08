# 待排期计划：从“读过”到“记住”——FSRS 复习、语境卡片、按难度注音与个人书架

> 状态：待排期（原编号 Phase 15，已让位于 `plans/15-phase15-paper-reading-and-motion-polish.md`）。正式排期时再确定阶段号与版本号。

## 0. 背景：为什么是这一阶段

LexiPDF 的定位是“精读 + 词汇学习”的阅读桌。Phase 11–14 把**阅读本身**打磨得很完整（续读锚点、阅读灯、原位预览、阅读节律、触控），但**学习闭环**自 Phase 3 以来几乎没有前进：

- `src/types/vocab.ts` 的 `VocabEntry` 仍是 Phase 3 的结构，只有一条 `contextSentence`，没有任何记忆状态；
- `plans/08-phase8-srs-autogloss-and-library.md` 规划的 FSRS 复习、Auto-Gloss 与书架**从未实现**（`src/` 中 `srs` / `autoGloss` / `knownWords` / `readingSeconds` 均为 0 处引用，也没有 `resolutions/08-*`）；
- 生词被收藏之后，唯一的出口是导出到 Anki——学习在 LexiPDF 之外完成。

Phase 15 重启 Phase 8 的目标，但基于 Phase 11–14 已建成的基础设施重新设计，避免重复造轮子：

| Phase 8 原设想 | Phase 15 复用的现有能力 |
| --- | --- |
| 书架“累计专注阅读时长”需新增计时 | Phase 14 `ReadingSession`（`activeSeconds`、`pagesVisited`）已按文档落库，直接聚合 |
| 跳回原书后脉冲定位 | Phase 11 续读锚点 + Phase 13 落点标记 / `↩ Back` |
| 注音新增渲染层 | 现有 `GlossLayer` + Phase 12 渐隐注音（`glossExposure.ts`） |
| 发音 | `src/utils/speech.ts` |
| 复习评分反馈 | Phase 14 `haptics.ts` |

**设计原则延续 Phase 14**：无连续打卡、无惩罚、无红点；复习数据只在本机与用户自己的同步目标之间流动。

---

## 1. 阶段目标

1. **应用内间隔重复复习（FSRS）**：在生词本中直接完成复习，4 档评分并预览下次间隔，可一键跳回原文语境。
2. **多语境卡片**：同一个词在不同文档、不同句子里再次出现时自动积累语境；每次复习换一个语境挖空，训练“在真实文本里认出它”。
3. **按难度自动注音（Auto-Gloss）与已掌握词**：可选按词汇分级自动给生僻词加页内注音；已掌握的词与复习成熟的词自动退场。
4. **文档难度画像**：打开前就知道一份 PDF 对“你”有多难（按你的已知词估算覆盖率）。
5. **个人书架与跨文档检索**：最近阅读升级为书架（置顶、标签、排序、阅读时长、批注 / 生词 / 待复习角标），并可全局搜索所有文档的批注、摘录、书签与生词语境。

**版本**：本阶段交付 v0.6.0 的学习能力主体。继续严守：主入口 `< 500 kB` 零 Vite 体积警告；新增面板全部 `React.lazy`；零可见 `PdfPage` Canvas 重绘；新增文案 100% 进入 `src/i18n/en.ts` 与 `src/i18n/zh-CN.ts` 且键集对齐。

**建议提交顺序（每项独立 PR）**：A §2.1 + §2.7（模型与调度核心，无 UI）→ B §2.2–§2.3（复习界面与多语境）→ C §2.6（书架与检索）→ D §2.4–§2.5（分级数据、注音与难度画像）→ E §2.8 收口发版。A 是 B、D 的前置；C 与 A 无依赖，可并行。

---

## 2. 核心模块与接口规格

### 2.1 FSRS 调度核心（`src/core/vocab/fsrs.ts`，纯函数、零 DOM）

1. **数据模型（`src/types/vocab.ts`）**：
   ```ts
   export type ReviewRating = 1 | 2 | 3 | 4; // Again / Hard / Good / Easy
   export type SrsCardState = 'new' | 'learning' | 'review' | 'relearning';

   export interface VocabSrsState {
     state: SrsCardState;
     stability: number;      // 天
     difficulty: number;     // [1, 10]
     reps: number;
     lapses: number;
     dueAt: number;          // epoch ms
     lastReviewedAt?: number;
     suspended?: boolean;    // 用户“不再复习”
   }

   export interface VocabEntry {
     // …现有字段不变…
     srs?: VocabSrsState;        // 缺省视为新卡，零迁移
     contexts?: VocabContext[];  // 见 §2.3
   }
   ```
2. **算法**：实现 FSRS-5，使用公开默认参数 `w[0..18]`，目标保持率 `desiredRetention` 默认 0.9（设置范围 0.80–0.95）。导出：
   - `scheduleReview(state | undefined, rating, now, params): VocabSrsState`
   - `previewIntervals(state | undefined, now, params): Record<ReviewRating, number>`（用于评分按钮下方“10 分钟 / 1 天 / 3 天 / 8 天”）
   - `retrievability(state, now): number`（书架与注音退场判定共用）
   - 学习期使用分钟级短步长（默认 `1m, 10m`），重学步长 `10m`；间隔加 ±5% 模糊（种子取 `entry.id + reps`，保证测试可复现）。
3. **复习日志（只存本机）**：IndexedDB 升级到 `DB_VERSION = 5`，新增 `reviewLog` 存储（`{ id, vocabId, rating, reviewedAt, elapsedDays, scheduledDays, state }`）。用于将来本地参数优化与统计；不进入云同步，备份时与 Phase 14 阅读统计共用 **Include reading statistics** 勾选项。
4. **每日限额**：新卡每日上限默认 20、复习上限默认 200，按本地日（复用 `glossExposure.localDay`）计数。

### 2.2 复习界面（`src/components/vocab/ReviewDeck.tsx`，懒加载）

1. **入口**：生词本面板顶部「复习 · N」（N = 到期数，为 0 时显示下一张到期时间而非红点）；欢迎页 / 书架顶部同一入口；快捷键 `Shift + R`。
2. **卡面**：
   - **释义卡**：正面单词 + 音标，背面 `summaryZh`、`contextualNote` 与语境句；
   - **语境挖空卡**：正面是语境句、目标词挖空并给首字母提示，背面揭示原词与释义；
   - 调度器在两种卡面间交替（新卡先用释义卡，进入 `review` 后以挖空卡为主）。
3. **操作**：`Space` 翻面；`1–4` 评分（按钮下显示 §2.1 预览间隔）；`R` 发音（`speech.ts`）；`J` 跳到语境原文（文档已缓存则打开并复用 Phase 13 落点标记，未缓存时提示“打开该 PDF 后可跳转”）；`S` 暂停此卡；`Esc` 结束。手机端左右滑动对应 Again / Good，评分时触发轻触感。
4. **结束小结**：复用 Phase 14 结束卡的视觉语言（不复用其数据，复习不计入阅读时长）：本次复习数、记住率、明日到期数。无连续天数。
5. **可撤销**：评分后 5 秒内 `Ctrl/⌘ + Z` 撤销上一张（恢复 `srs` 快照并删除对应 `reviewLog`）。

### 2.3 多语境积累（`src/core/vocab/contexts.ts`）

1. ```ts
   export interface VocabContext {
     sentence: string;
     documentId: string;
     documentName: string;
     pageNumber: number;
     rects?: NormalizedRect[];
     addedAt: number;
   }
   ```
   旧条目的 `contextSentence` 在读取时视为 `contexts[0]`，写回时保留原字段以兼容旧版本与旧备份。
2. **采集时机**：已收藏生词在 `GlossLayer` 中被渲染且满足 Phase 12 的停留判定（`GLOSS_EXPOSURE_DWELL_MS`）时，若该句与已有语境的归一化文本不同，则追加；每词最多 5 条，满额时替换最旧且非用户手动收藏的那条。页面文本走现有 `cleanPdfText` / `extractParagraphs`，按句切分。
3. **用户控制**：生词详情中可查看、删除语境，并“设为主语境”。

### 2.4 分级词表与 Auto-Gloss（`src/core/vocab/wordTiers.ts`、`src/components/viewer/GlossLayer.tsx`）

1. **数据**：由 ECDICT（MIT 许可）的 `tag`（cet4 / cet6 / ielts / toefl / gre）与 `frq` 字段离线生成 `scripts/build-word-tiers.mjs` → `src/data/wordTiers.json`（仅词元 + 分级位 + 频次段，**不含释义**）。懒加载分块，gzip 目标 `< 60 kB`；在 `README` 与 `NOTICE` 中注明来源与许可。生成产物入库，构建时不联网。
2. **设置**：`autoGlossTier: 'off' | 'cet6' | 'ielts' | 'toefl' | 'gre'`，默认 `off`。
3. **渲染**：每页每个词元只在**首次出现**处注音；样式为比已收藏生词更轻的虚线微标签；释义查找顺序沿用现有路由（自定义词典 → 核心词表 → 在线回退仅在用户已开启时）。查不到释义的词不注音。分词与查表在 `requestIdleCallback` 中按可见页增量完成，并按 `documentId + pageNumber` 缓存（参照 Phase 13 引用索引“首次悬停才建索引”的惰性策略）。
4. **点击自动注音**：打开现有查词弹层，可一键收藏（转为正式生词并带上当前语境）或标记“我认识”。
5. **已掌握词（`knownWords`）**：来源三种——手动“我认识”、导入词表（每行一词的 TXT / CSV）、以及 FSRS 中 `stability ≥ 90` 天的成熟卡自动视为已掌握（可在设置中关闭）。已掌握词不再自动注音；已收藏但成熟的生词，其注音直接进入 Phase 12 的“隐藏，悬停可见”状态。

### 2.5 文档难度画像（`src/core/vocab/difficulty.ts`）

1. 首次打开文档后，在空闲时对前 N 页（默认全部页，> 300 页时抽样 60 页）做词元统计，得出：
   - **已知词覆盖率** = 已知词元出现次数 / 总词元次数（已知 = `knownWords` ∪ 低于所选分级的高频词 ∪ 成熟生词）；
   - **生僻词 Top 20**（按本文档出现次数排序，可一键批量收藏）。
2. 书架卡片显示一个覆盖率刻度：≥ 98% “轻松”、95–98% “适中”、< 95% “吃力”（阈值参考泛读研究中常用的 98% 覆盖率经验值，可在设置中调整）。画像存入 `documents` 元数据，`knownWords` 变化后标记为过期并在下次空闲时重算。

### 2.6 个人书架与跨文档检索（`src/components/library/`，懒加载）

1. **`PdfDocumentMeta` 扩展**：`pinned?: boolean`、`tags?: string[]`（去重，最多 12 个）、`difficulty?: DocumentDifficulty`。累计阅读时长**不新增字段**，由 Phase 14 会话记录按 `documentId` 聚合。
2. **书架视图**：替换 `WelcomeScreen` 中的最近阅读列表；卡片显示缩略图、进度、累计阅读时长、批注 / 生词 / 待复习角标、难度刻度；支持置顶、标签编辑、按标签筛选，排序为“最近阅读 / 进度 / 阅读时长 / 名称 / 待复习数”。
3. **跨文档检索**：书架顶部搜索框同时检索文档名、批注文本与摘录、书签标题、生词及其语境句。打开书架时从 IndexedDB 一次性建立内存倒排索引（含中文按字二元切分），结果按类型分组并支持按高亮颜色筛选；点击命中项打开已缓存文档并定位到对应位置（复用 Phase 11 锚点与 Phase 13 落点标记）。未缓存文档的命中项显示“需重新打开原 PDF”。
4. **移动端**：书架卡片在 < 600px 下为单列紧凑列表，标签编辑走底部抽屉。

### 2.7 同步、备份与兼容

1. **云同步**：`srs` 与 `contexts` 随 `vocab` 记录同步。合并规则在 `syncMerge.ts` 中细化：`srs` 取 `lastReviewedAt` 较新者；`contexts` 按归一化句子并集后截取最新 5 条；`knownWords` 与 `pinned` / `tags` 进入偏好与文档元数据的同步。
2. **不同步**：`reviewLog`、自动注音缓存、难度画像（可本地重算）。
3. **备份**：`.lexipdf.json` 快照版本号 +1；旧版本快照导入后生词视为新卡；新快照被旧版本导入时多余字段被忽略（补一条回归测试）。
4. **导出**：Anki TSV 增加可选列“全部语境”；CSV 增加 `due`、`stability` 列。

### 2.8 收口

- 版本号 `0.6.0`；`README` 新增 “New in v0.6 — learn what you read” 小节；快捷键速查表加入 `Shift + R` 与复习内按键。
- `resolutions/15-phase15-resolution.md` 记录偏差、测试数与构建产物体积。
- 同时补写 `resolutions/08-phase8-resolution.md`，注明 Phase 8 由 Phase 15 接替交付，保持计划 / 签收记录完整。

---

## 3. 验收标准

1. 新收藏的词在复习中按 Again / Hard / Good / Easy 得到的下次间隔与 FSRS-5 默认参数的参考计算一致（固定样例快照）。
2. 复习全程可用键盘完成；撤销、暂停卡、跳回原文在桌面与 375×812 移动视口均可用。
3. 同一个词在两份不同 PDF 中停留阅读后，生词详情出现两条语境，复习时轮换挖空。
4. 开启 `ielts` 级 Auto-Gloss 后，示例文档每页同一词元最多注音一次；标记“我认识”后该词在所有文档中立即不再自动注音；滚动帧中零额外 Canvas 重绘。
5. 书架能按标签筛选、置顶排序，并显示由会话聚合的阅读时长；跨文档检索能命中另一份已缓存文档中的批注并跳转定位。
6. 两台设备分别复习同一个词后同步，较新的复习状态胜出且不丢语境。
7. `npm run typecheck`、`npm run test`、`npm run build` 全部零错误零警告；主入口仍 `< 500 kB`；分级词表分块 gzip `< 60 kB` 且不在应用外壳预缓存之外被意外打进入口。

## 4. 测试计划

- `tests/phase15Fsrs.test.ts`：状态转移、预览间隔、模糊可复现、每日限额跨午夜、暂停卡、撤销。
- `tests/phase15ReviewDeck.test.tsx`：卡面交替、键盘与滑动评分、跳回原文、结束小结、`Esc` 层级与焦点归还。
- `tests/phase15Contexts.test.ts`：语境去重、上限替换、旧 `contextSentence` 兼容。
- `tests/phase15AutoGloss.test.tsx`：分级判定、词元化与词形还原、每页首次出现、已掌握词与成熟卡退场、空闲增量与缓存。
- `tests/phase15Library.test.tsx`：排序筛选、标签、会话聚合时长、跨文档检索与中文二元切分、定位跳转。
- `tests/phase10SyncMerge.test.ts` / `tests/phase5Backup.test.ts`：补充 `srs` / `contexts` 合并与新旧快照互导用例。

## 5. 风险与对策

| 风险 | 对策 |
| --- | --- |
| 分级词表体积与许可 | 只保留词元与分级位；离线生成并入库；明确标注 ECDICT MIT 来源；懒加载分块 |
| 自动注音拖慢滚动 | 空闲回调增量处理 + 页级缓存；只处理可见页 ± 1；复用 `GlossLayer` 的定位，不新增图层 |
| PDF 文本质量（连字符断词、双栏错序） | 复用 `cleanPdfText` 与段落提取；难度画像只做统计近似，界面文案注明“估计” |
| FSRS 实现偏差 | 纯函数 + 固定样例快照；参数集中在一个常量，后续可接入本地参数优化 |
| 复习与“无打卡”理念冲突 | 不显示连续天数、不推送通知、到期数为 0 时不制造任何提示 |

## 6. 非目标

- 不做服务端账户或排行榜；不做推送提醒。
- 不默认使用 AI 生成卡片或例句（可作为后续可选项，见下）。
- 不在本阶段做 FSRS 参数个性化优化（`reviewLog` 已为其留好数据）。

---

## 7. 后续阶段候选（Phase 16+）

按价值 / 成本排序，供下一轮规划挑选：

1. **Android 原生壳收编**：`android-port/` 目前未纳入版本控制，只有 debug APK。将其整理为受控的子项目（或独立仓库），补齐 release 签名、音量键翻页 / 屏幕常亮 / 触感桥接（Phase 14 已输出 DOM 契约）、Android “打开方式”PDF 关联，与主项目共用版本号。
2. **跟读朗读（Read-aloud with follow）**：基于 `speechSynthesis` 按段朗读，当前句高亮并与阅读灯联动、自动翻页；可调语速，点击任意段落从此处开始。对语言学习者价值高、实现成本低。
3. **与文档对话（Ask this PDF）**：在已配置的 AI 提供方上，对当前文档做本地分块检索，回答附页码引用并可点击跳转（复用 Phase 13 预览卡）。所有文本仅发往用户自己配置的提供方。
4. **手机重排阅读模式（Reflow）**：对文字型 PDF 提供单栏重排视图，字号可调，标注与生词在两种视图间映射。小屏阅读论文的最大痛点。
5. **手写墨迹批注**：平板 / 触控笔的自由墨迹，导出为标准 `/Ink` 注释，与现有 PDF 回写链路一致。
6. **文献元数据与引用导出**：识别 DOI / arXiv 号，导出 BibTeX，与 Obsidian 笔记导出联动。
7. **无障碍专项审计**：屏幕阅读器下的页面文本层、键盘可达性与高对比度主题系统性验收。
