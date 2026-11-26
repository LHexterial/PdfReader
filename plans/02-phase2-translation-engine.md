# Phase 2 实施计划：分层智能翻译引擎与划词悬浮气泡

## 1. 阶段目标

在 Phase 1 稳定阅读器的基础上，完成 LexiPDF 的核心差异化体验——**无打扰查词与上下文翻译系统**：
- 在 PDF 页面内双击单词或拖选短语/句子，自动清洗 PDF 断行与连字符，在选区旁弹出高审美悬浮翻译卡片（永不超出视口裁切）。
- 零配置开箱即用：内置精选学术/高频英汉离线词库 + 英文词形还原 + IndexedDB 缓存，常见词 `< 5ms` 毫秒级响应；支持导入自定义 JSON/CSV（含 ECDICT 格式）离线词库；联网时自动补充权威音标、发声音频与在线翻译兜底。
- 支持配置任意 OpenAI 兼容大模型 API（OpenAI / DeepSeek / OpenRouter / 本地 Ollama），自动附带提取的当前 PDF 原文上下文句子，给出精准的**语境释义与整句翻译**。
- 完善右侧检查器 `Translate` 标签页（手动查词框、当前查词完整详情、上下文原句高亮、会话查词历史）与精致的翻译设置弹窗。

---

## 2. 核心模块与接口规格

### 2.1 类型定义 (`src/types/translation.ts`，并从 `src/types/index.ts` 导出)
- `NormalizedRect = { x: number; y: number; width: number; height: number }`（0..1 页面归一化坐标，面向 Phase 3 标注/注音无缝复用）
- `SelectionPayload = { text: string; cleanedText: string; isSingleWord: boolean; pageNumber: number; contextSentence: string; anchorRect: { top: number; left: number; right: number; bottom: number; width: number; height: number }; normalizedRects: NormalizedRect[] }`
- `AiProviderConfig = { enabled: boolean; baseUrl: string; apiKey: string; model: string }`
- `TranslationSettings = { targetLang: string; autoPopupOnSelect: boolean; enableOnlineFallback: boolean; ai: AiProviderConfig }`
- `TranslationSource = 'cache' | 'custom-dict' | 'offline' | 'online-dict' | 'online-mt' | 'ai'`
- `TranslationMeaning = { partOfSpeech?: string; zh?: string; en?: string; examples?: string[] }`
- `TranslationResult = { query: string; cleanedText: string; lemma?: string; phonetic?: string; audioUrl?: string; summaryZh: string; contextualNote?: string; sentenceTranslation?: string; meanings: TranslationMeaning[]; synonyms?: string[]; source: TranslationSource; isWord: boolean; contextSentence?: string; timestamp: number }`
- `DictEntry = { word: string; phonetic?: string; pos?: string; zh: string; en?: string }`

### 2.2 PDF 文本清洗与词形还原 (`src/core/text/`)
1. `cleanPdfText.ts`：
   - 规范化常见连字（`ﬁ -> fi`, `ﬂ -> fl`, `ﬀ -> ff`, `ﬃ -> ffi`, `ﬄ -> ffl`）与弯引号/长破折号。
   - 智能修复 PDF 换行连字符断词（如 `algo-\nrithm` → `algorithm`，保留正常复合词如 `real-time`、`well-known`）。
   - 合并单换行产生的多余断行空格，保留自然段换行。
   - `isSingleWord(text)`：判断是否为单个英文单词（允许常见连字符或撇号，排除整句）。
   - `extractContextSentence(pageText, selectedText)`：从当前页文本提取包含选中内容的完整上下文句子（自动裁剪至合理长度约 280 字符内）。
2. `lemmatizer.ts`：
   - `getLemmaCandidates(word: string): string[]`：返回按优先级排序的原型候选列表。
   - 内置常见不规则动词与不规则复数映射表（`ran->run`, `written->write`, `criteria->criterion`, `indices->index`, `analyses->analysis`, `phenomena->phenomenon` 等）。
   - 支持规则变形还原：复数（`-ies`, `-es`, `-s`）、过去式/分词（`-ied`, `-ed`, 双写尾字母）、进行时（`-ing`, 去双写、补 `e`）、比较级/最高级（`-er`, `-est`）、副词（`-ly`）。

### 2.3 分层翻译引擎 (`src/core/translation/`)
1. `coreLexicon.ts`（**L0 内置离线核心英汉词库**）：
   - 覆盖内置 4 页示例 PDF 中的全部重点英文学术/技术词，以及 500+ 高频科研/工程/通用阅读词汇，提供音标、词性、精准中文释义与简洁英文释义。
   - 纯本地 `Map` 索引，零延迟查询。
2. `customDict.ts`（**用户自定义离线词库导入**）：
   - 支持解析 JSON（数组或键值对象）与 CSV（兼容 `skywind3000/ECDICT` 常见列：`word,phonetic,definition,translation`）导入至 IndexedDB（使用 `lexipdf-db` 存储，版本安全升级新增 `customDict` store 或结构化键值），提供导入计数、查询与清空能力。
3. `onlineProviders.ts`（**L1 免费在线词典与翻译兜底**）：
   - 调用 Free Dictionary API（`https://api.dictionaryapi.dev/api/v2/entries/en/<word>`）补全权威 IPA 音标、发音音频 URL、英英释义与同义词。
   - 调用 MyMemory 免费翻译接口（`https://api.mymemory.translated.net/get`）作为离线未命中词与短语/长句的免 Key 中文翻译兜底。
   - 严格支持 `AbortSignal` 与超时控制（如 6s），离线或请求受限时优雅降级不报错崩溃。
4. `aiProvider.ts`（**L2 OpenAI 兼容上下文 AI 翻译**）：
   - 支持 OpenAI / DeepSeek / OpenRouter / 本地 Ollama 等 `/chat/completions` 接口。
   - 将 `selectedText` 与 `contextSentence` 一同提交，要求返回结构化 JSON（兼容去除 markdown 代码块包裹），提供：精准语境中文释义（`summaryZh`）、词性/音标、语境解析（`contextualNote`）与整句译文（`sentenceTranslation`）。
   - 提供 `testAiConnection(config)` 供设置面板测试连通性。
5. `router.ts`（**分层翻译路由器**）：
   - 单词查询优先走 `Cache -> Custom Dict -> L0 Core Lexicon`，若有命中**立即返回**（`< 5ms`），同时可按需异步从 L1 补全音标/音频/扩展释义或按需触发 L2 AI 语境精译。
   - 短语/长句优先走 `Cache -> L2 AI（若已启用）-> L1 在线翻译`，并缓存结果至 `translationCache` store。
   - 任何新选词自动中止上一次未完成的网络请求（防乱序竞态）。

### 2.4 音频朗读与视口定位工具 (`src/utils/`)
- `speech.ts`：优先播放词典返回的真实发音 `audioUrl`，失败或无音频时平滑回退到浏览器 `window.speechSynthesis`（`en-US`）。
- `positioning.ts`：纯函数计算悬浮气泡相对于选区矩形和当前视口的最终位置（优先置于选区上方 10px，空间不足自动翻至下方，水平方向严格防溢出左右边界）。
- `selection.ts`：从浏览器 `window.getSelection()` 提取选区是否在 `.pdf-page .textLayer` 内、获取 `anchorRect`、`normalizedRects`（兼容四方向旋转页面）以及页面完整文本用于抽取上下文句子。

### 2.5 存储与状态扩展 (`src/core/storage/` & `src/store/`)
- 扩展 `lexipdf-db`（平滑升级 version 2，新增 `customDict` store 存自定义离线词库，不破坏 Phase 1 既有 6 个 store 与数据）：
  - `translationCache` 读写与清理
  - `settings` 新增 `'translation'` key 持久化 `TranslationSettings`
- 新增 `src/store/useTranslationStore.tsx`（或模块化集成于 Provider 树，保持状态解耦、不导致 PDF 画布无谓重渲染）：
  - 管理当前选中 `activeSelection`、浮窗显隐、翻译中状态、当前 `TranslationResult`、查词历史（最近 50 条）、翻译设置与自定义词库统计。

### 2.6 UI 与审美规范 (`src/components/translation/` & 顶栏/检查器集成)
1. **`SelectionPopover.tsx`**：
   - 位于 PDF 视口顶层的精致浮动卡片（`max-width: 348px`，`var(--raised)` + `1px solid var(--line)` + `var(--float-shadow)` + `border-radius: 12px`，微动效 `appear`）。
   - **顶部轻操作条**：发音按钮（Volume2）、复制译文、AI 语境精译按钮（Sparkles，若未配置 Key 点击可直达设置）、固定到右侧栏、关闭按钮（并为 Phase 3 标注/生词按钮预留整洁扩展位）。
   - **主体排版**：清晰主词头（`Newsreader` 或高辨识度粗体）+ IPA 音标 + 词形还原提示（如 `← run`）+ 极简来源徽标（`离线词库` / `自定义词库` / `在线词典` / `在线翻译` / `AI 语境`）+ 醒目中文主释义 + 折叠/紧凑展示多词性释义、AI 语境解析与整句译文。
   - **交互礼仪**：点击浮窗内部不触发关闭也不清除视觉反馈；按 `Escape` 或点击页面空白处立即优雅收起；滚动 PDF 时自动收起或隐藏浮窗避免悬空错位。
2. **`TranslatePanel.tsx`**（接入 `RightInspector` 的 `Translate` 标签页）：
   - 顶部简洁查词/翻译输入框（支持手动输入单词或粘贴英文句子回车翻译）。
   - 当前查词完整卡片：主释义、发音、全量词性与同义词、**PDF 原文上下文句子**（高亮当前查词）、AI 语境深度解析、切换/重译操作。
   - 底部「查词记录」列表，点击任意历史条目可立即回看结果；右上角提供快捷打开「翻译设置」按钮。
3. **`TranslationSettingsModal.tsx`**（接入 `TopBar` 右侧设置按钮与 `TranslatePanel`）：
   - 与 `PasswordDialog` 风格一脉相承的 `<dialog>` 弹窗：
     - 划词自动弹出气泡开关、联网词典/翻译兜底开关、目标语言选择
     - AI 上下文翻译配置区：一键预设填充芯片（OpenAI / DeepSeek / Ollama）、Base URL、API Key、Model，带「测试连接」按钮与即时状态反馈
     - 离线自定义词库导入区（支持 `.json` / `.csv` / ECDICT 格式），显示已导入词条数与清空缓存/词库按钮

---

## 3. 验收标准

1. `npm run typecheck`、`npm run test`、`npm run build` 全部零错误通过（Phase 1 原有 35 个测试继续全绿）。
2. 新增单元测试覆盖：PDF 断行/连字符/连字清洗、上下文句子提取、英文词形还原、L0 离线词库与自定义 CSV/JSON 词库导入、分层翻译路由与竞态取消、视口防裁切定位算法、AI JSON 响应解析。
3. 在内置示例 PDF 中双击或划选英文单词（如 *ubiquitous*, *architecture*, *ephemeral*, *heuristics*）或整段文字，浮窗定位精准不裁切，离线秒出中文释义，发音可用，右侧栏同步展示详情与历史。
4. 三套主题（Paper / Sepia / Dark）下浮窗、右侧翻译栏与设置弹窗视觉高度一致、对比度清晰。
