# Phase 7 实施计划（v0.3）：AI 流式精译、多轮上下文追问、按页双语对照与框选多模态解析

## 1. 阶段目标

作为 **LexiPDF v0.3** 的核心交付阶段，Phase 7 将翻译与精读体验从“单次划词查词”升级为**学术与外文文献深度精读工作台**，全面覆盖长难句精读、整页段落双语对照以及数学公式/图表/扫描件 PDF 的视觉多模态解析，同时保持 Warm Editorial Studio 克制美学与 100% 中英双语界面支持：

1. **AI 流式输出（SSE Streaming）与实时响应**：
   - L2 AI 翻译层支持 OpenAI 兼容 `stream: true` SSE 流式解析（兼顾不支持流式或返回纯 JSON 体的服务商自动降级兼容）；
   - 长段/整句翻译与多轮追问实时逐字输出，支持随时点击「停止生成（Stop）」立即 `AbortController.abort()` 取消在途请求，彻底消除长时间等待焦虑。
2. **上下文快捷精读动作与多轮追问（Follow-up Study Thread）**：
   - 在右侧 `Translate` 面板的译文卡片下方，针对当前查词/划选段落提供 3 个一键精读动作芯片：
     - **语法拆解（Grammar）**：拆解长难句主干、从句与修饰关系；
     - **语境解析（Explain）**：结合原文上下文深入解释专业术语/隐喻/背景含义；
     - **地道表达（Expressions）**：提炼同义表达、学术搭配与可复用句式；
   - 支持继续输入自由问题进行多轮追问（自动携带当前选中文本与所在上下文例句，切换新选词或点击清空可重置对话），且可将任意一条 AI 回复一键保存为当前页批注或复制到剪贴板。
3. **当前页按段双语对照流（Page Bilingual Mode）**：
   - 在右侧 `Translate` 面板新增简洁子视图切换：**「查词 / 追问（Lookup）」** 与 **「本页双语（Page）」**；
   - 切至「本页双语」后，基于 `pdfjs-dist` `getTextContent()` + 现有断行清洗算法（`cleanPdfText`）自动将当前 PDF 页切分为干净的语义段落（带归一化边界框 `rect` 以便点击段落反向滚动定位并脉冲高亮 PDF 对应位置）；
   - 支持「翻译整页（Translate page）」或「单段点译」，优先使用 L2 AI 流式翻译，未配置 AI 时自动降级至 L1 在线机器翻译，按 `(docId, page, paragraphHash, targetLang, model)` 缓存至 `translationCache` 避免重复计费，并支持随时中止。
4. **框选区域多模态识别（公式 / 图表 / 扫描页 OCR）**：
   - 复用现有区域框选标注（`area`）能力：
     - 方式 A：在 `Notes` 面板中，每条 `area` 类型标注卡片增加「AI 识别（Recognize）」入口；
     - 方式 B：顶栏或 `AnnotationLayer` 新增「框选 AI 识别（Area AI）」快捷动作——框选完成后直接离屏渲染并裁剪该区域为高分辨率 PNG Data URL（严格兼容 4 方向页面旋转与 `CropBox`），自动切换到右侧 `Translate` 面板展示结果；
   - 支持 3 种识别模式切换：**自动（Auto）** / **数学公式（Formula → LaTeX）** / **图表与扫描件（Chart / OCR）**；
   - `TranslationSettingsModal` 的 AI 设置区新增可选字段 `visionModel`（留空时自动复用主模型 `ai.model`），并同步纳入工作区备份/恢复与脱敏逻辑；
   - 识别结果支持结构化展示（代码块/LaTeX 原文带一键「复制 LaTeX / 复制全文」按钮，并支持一键「写入此区域批注」）。
5. **100% 中英双语界面（i18n）与零重绘底线**：
   - Phase 7 新增的所有按钮、标签、占位符、提示、错误文案与 `aria-label` 均完整加入 `src/i18n/en.ts` 与 `src/i18n/zh-CN.ts`；
   - 流式输出、多轮追问、双语对照与视觉识别状态严格收敛在外部 store（`useSyncExternalStore`），**绝不触发 `PdfPage` Canvas 重绘**。

---

## 2. 核心模块与接口规格

### 2.1 领域模型扩展 (`src/types/translation.ts`)

1. **`AiProviderConfig` 向后兼容扩展**：
   ```ts
   export interface AiProviderConfig {
     enabled: boolean;
     baseUrl: string;
     apiKey: string;
     model: string;
     /** Optional dedicated vision model for cropped area recognition; falls back to `model`. */
     visionModel?: string;
     /** Enable SSE streaming for AI translation, follow-ups, and multimodal analysis (default true). */
     streaming?: boolean;
   }
   ```
   - `defaultTranslationSettings.ai` 默认 `visionModel: ''`, `streaming: true`；
   - `src/core/storage/backup.ts` 的 `sanitizeTranslationSettings` 同步保留 `visionModel` 与 `streaming` 字段。

2. **追问、双语段落与多模态识别类型 (`src/types/translation.ts`)**：
   ```ts
   export type StudyPromptPreset = 'grammar' | 'explain' | 'expressions';

   export interface StudyTurn {
     id: string;
     role: 'user' | 'assistant';
     content: string;
     preset?: StudyPromptPreset;
     pending?: boolean;
     error?: string;
   }

   export interface PageParagraph {
     id: string;
     pageNumber: number;
     index: number;
     text: string;
     rect: NormalizedRect;
   }

   export interface ParagraphTranslation {
     paragraphId: string;
     translatedText: string;
     source: 'ai' | 'online-mt' | 'cache';
     pending?: boolean;
     error?: string;
   }

   export type VisionTaskMode = 'auto' | 'formula' | 'ocr-chart';

   export interface AreaVisionResult {
     id: string;
     documentId: string;
     pageNumber: number;
     rect: NormalizedRect;
     mode: VisionTaskMode;
     imageDataUrl: string;
     content: string;
     latex?: string;
     annotationId?: string;
     pending: boolean;
     error?: string;
   }
   ```

### 2.2 OpenAI 兼容 SSE 流式与多模态视觉引擎 (`src/core/translation/aiProvider.ts`)

1. **通用 SSE 解析器 `readSseDeltaStream(response: Response, onDelta: (chunk: string) => void, signal?: AbortSignal): Promise<string>`**：
   - 正确处理跨 chunk 拆分的 UTF-8 字节与不完整行缓冲（`TextDecoder({ stream: true })`）；
   - 解析 `data: {...}` 行，读取 `choices[0].delta.content`（支持字符串或数组片段），忽略注释行与 `[DONE]`；
   - 若服务端返回 `Content-Type: application/json`（不支持 SSE 的兼容接口），自动平滑降级为单次 JSON 读取并调用一次 `onDelta(fullText)`，保证 100% 兼容所有 OpenAI 兼容服务商。
2. **流式文本接口**：
   - `streamChatCompletion(config, messages, options: { timeoutMs?: number; modelOverride?: string; onDelta?: (delta: string, accumulated: string) => void; signal?: AbortSignal }): Promise<string>`：
     - 支持 `content` 为纯字符串或 OpenAI Vision 多模态数组（`Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string; detail?: 'high' | 'auto' } }>`）；
     - 保留对 `api.deepseek.com` 关闭思考模式的兼容参数；
     - 兼容 `config.streaming === false` 时走非流式请求。
3. **三大高阶业务函数**：
   - `translateWithAi(..., onStreamPreview?: (partialText: string) => void)`：
     - 在 `config.streaming !== false` 时开启流式接收，并从增量 JSON 文本中尽力实时提取已输出的 `summaryZh` 片段回调 `onStreamPreview`（做到“既保留严格 JSON 结构化结果，又在首字到达后立刻呈现流式译文”）；流结束后照常走 `parseAiResponse` 返回强类型 `AiTranslation`。
   - `streamStudyFollowUp(config, context: { selectedText: string; contextSentence?: string; targetLang: string; history: readonly StudyTurn[] }, prompt: string, onDelta, signal)`：
     - 结合当前选中文本、上下文例句和历史对话流式回答追问（输出简洁清晰的 Markdown）。
   - `streamParagraphTranslation(config, paragraphText: string, targetLang: string, onDelta, signal)`：
     - 面向双语对照的高效纯译文流式接口（直接输出自然流畅的目标语言译文，无多余寒暄与 JSON 开销）。
   - `analyzePdfAreaWithVision(config, imageDataUrl: string, mode: VisionTaskMode, targetLang: string, onDelta, signal)`：
     - 选用 `config.visionModel?.trim() || config.model.trim()`；
     - 按 `mode` 构造精准提示词：
       - `formula`：优先提取标准 LaTeX（用 `$$ ... $$` 或 ```latex 代码块包裹），再用目标语言简明解释变量与物理/数学含义；
       - `ocr-chart`：高保真转录扫描文字并翻译，或总结图表坐标轴/趋势/核心结论；
       - `auto`：自动识别是公式、图表还是扫描正文，给出结构化解读与目标语言翻译；
     - 提供纯函数 `extractLatexBlock(markdown: string): string | undefined` 便于 UI 一键复制 LaTeX。

### 2.3 PDF 页面语义分段提取与高精度区域裁剪 (`src/core/pdf/`)

1. **`src/core/pdf/extractParagraphs.ts`**：
   - `extractPageParagraphs(page: PDFPageProxy, pageNumber: number): Promise<PageParagraph[]>`：
     - 读取 `page.getTextContent()` 与未旋转视口 `page.getViewport({ scale: 1, rotation: 0 })`；
     - 基于行高、垂直间距（`> 1.45×` 行高分新段）与列/缩进跳变将文本项聚类为自然语义段落；
     - 对每段调用 `cleanPdfText` 修复 PDF 断行与连字符，过滤纯页码/过短噪声行，并计算整段联合归一化外接框 `rect: NormalizedRect`；
     - 为每段生成确定性 ID（基于 `pageNumber` 与清洗后文本哈希），便于精准缓存。
2. **`src/core/pdf/cropAreaImage.ts`**：
   - `cropPdfAreaToDataUrl(page: PDFPageProxy, rect: NormalizedRect, options?: { scale?: number; maxEdge?: number }): Promise<string>`：
     - 在离屏 `<canvas>` 上按高精度（默认 `scale = 2`，长边上限 `1600px` 控制 token 成本）渲染目标 PDF 页并精确裁剪 `rect` 对应区域（严格基于未旋转页面规范坐标系，**不受用户当前缩放或旋转影响，且永不污染可见页面的 `PdfPage` Canvas**）；
     - 导出 `image/png` Data URL；在无 Canvas 2D 上下文的测试环境优雅抛出可读错误。

### 2.4 状态管理扩展 (`src/store/`)

1. **`src/store/useTranslationStore.tsx` 扩展**：
   - 新增流式预览字段 `streamPreview?: string`、支持 `stop()` 主动取消在途翻译/追问/视觉识别；
   - 新增 **多轮追问状态**：`studyTurns: StudyTurn[]`、`studyPending: boolean`，提供 `askFollowUp(prompt: string, preset?: StudyPromptPreset)`、`clearStudyThread()`（当切换到全新选词/手动查词时自动重置追问线程）；
   - 新增 **视觉区域识别状态**：`visionResult?: AreaVisionResult`，提供 `analyzeArea(params: { page: PDFPageProxy; documentId: string; pageNumber: number; rect: NormalizedRect; mode: VisionTaskMode; annotationId?: string })`、`clearVision()`、`setVisionMode(mode)`；
   - 新增 **本页双语对照状态**：`inspectorMode: 'lookup' | 'bilingual'`、`bilingualPageKey?: string`、`paragraphs: PageParagraph[]`、`paragraphTranslations: Record<string, ParagraphTranslation>`、`bilingualRunning: boolean`、`bilingualLoading: boolean`，提供 `setInspectorMode(mode)`、`loadPageParagraphs(opened, pageNumber)`、`translateParagraph(paragraph)`、`translateAllParagraphs()`、`stopBilingual()`（受控并发队列，每次 1–2 段流式翻译，支持中断与缓存复用）。
2. **`TranslationRouter` 扩展 (`src/core/translation/router.ts`)**：
   - `TranslationObserver` 新增可选 `onStreamPreview?: (preview: string) => void`，透传给 `translateWithAi`；
   - 保持现有全部缓存策略、L0/L1/L2 降级与 `tests/translationRouter.test.ts` 100% 兼容。

### 2.5 UI 交互与审美集成 (`src/components/`)

1. **`TranslatePanel.tsx` 升级**：
   - 顶部增加克制的双段子标签切换：**「查词与追问 / Lookup」** | **「本页双语 / Page」**；
   - 在 **Lookup** 视图中：
     - 若存在 `visionResult`，优先以精致编辑风卡片展示裁剪缩略图、模式切换（`自动 / 公式 / 图表与OCR`）、流式识别正文、一键「复制 LaTeX / 复制全文」与「保存为区域批注」按钮；
     - 在 `TranslationCard` 中支持展示流式 `streamPreview` 及「停止」按钮；
     - 当存在当前查词/划选内容时，展示 3 枚精读快捷芯片（`语法拆解` / `语境解析` / `地道表达`）与紧凑多轮追问输入栏 + 对话记录（回复支持一键复制或存为当前页批注）；
   - 在 **Page Bilingual** 视图中：
     - 顶部显示当前页码、段落数、「翻译本页 / 停止」按钮；
     - 逐段呈现原文 + 译文双语对照卡，点击任意段落卡片平滑滚动定位到 PDF 对应位置并短暂脉冲提示，单段支持单独点击翻译/重试。
2. **`AnnotationsPanel.tsx` 与 `AnnotationLayer.tsx` 集成**：
   - `AnnotationsPanel` 中所有 `kind === 'area'` 卡片头部新增 `<Sparkles />` 按钮（「AI 识别此区域 / Recognize area with AI」），点击后直接裁剪该 `area` 区域，自动打开右侧 `Translate` 面板流式解析公式/图表/OCR，且解析完成后可一键将结果追加/写回该标注的 `comment`；
   - `AnnotationTools` 在框选工具旁保持极简不堆砌图标，同时在区域框选新建后的注释卡片上立刻可见 AI 识别入口。
3. **`TranslationSettingsModal.tsx` 升级**：
   - AI 配置区新增「启用流式输出（Stream responses）」勾选框与「视觉识别模型（可选，留空复用主模型 / Vision model (optional)）」输入框。
4. **样式 (`src/styles/app.css`、`src/styles/annotations.css`)**：
   - 延续 Warm Editorial Studio 令牌（`--raised`、`--surface`、`--line`、`--accent-fill`），在 Paper / Sepia / Dark 三主题及 390px 移动端下均保持清晰对比度与呼吸感。

---

## 3. 验收标准

1. **类型检查与构建**：`npm run typecheck` 与 `npm run build` 零错误通过，且 `src/i18n/en.ts` 与 `src/i18n/zh-CN.ts` 键集严格 100% 对齐。
2. **全量测试通过**：原有 26 个测试文件 / 162 项测试全部保持通过，新增 Phase 7 测试文件：
   - `tests/phase7StreamingAndVision.test.ts`：
     - SSE 分片/粘包/UTF-8 跨块流式解析 + 纯 JSON 非流式降级兼容 + `AbortSignal` 中止；
     - `translateWithAi` 流式预览提取与最终 JSON 解析；
     - `streamStudyFollowUp` 与 `streamParagraphTranslation` 请求体与流式回调校验；
     - `analyzePdfAreaWithVision` 多模态 `image_url` payload、`visionModel` 覆盖与回退、`extractLatexBlock` 提取；
   - `tests/phase7Paragraphs.test.ts`：
     - `extractPageParagraphs` 断行拼接、多段落切分、页码噪声过滤与归一化外接矩形精度；
     - `cropPdfAreaToDataUrl` 坐标映射与离屏裁剪尺寸上限约束；
   - `tests/phase7Ui.test.tsx`：
     - 查词流式响应 + 快捷精读芯片（语法拆解）+ 多轮追问对话与停止生成；
     - 切换「本页双语」加载段落、点击翻译本页（含缓存复用与停止）与点击段落跳回定位；
     - 区域标注卡片触发「AI 识别」→ 展示识别结果、复制 LaTeX、一键写回区域批注；
     - `TranslationSettingsModal` 持久化 `streaming` 与 `visionModel` 且同步经过 `backup.ts` 备份/恢复；
     - 全程验证不触发 `PdfPage` Canvas 重绘，且中英文切换下新界面文案全部正确呈现。
3. **版本与文档**：将 `package.json` 版本号更新为 `0.3.0`，同步更新 `README.md` 中的 v0.3 特性说明。
