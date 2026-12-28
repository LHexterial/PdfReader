# LexiPDF 阶段 25–27 开源 Agent 基础设施调研与架构评估

2026-12-19 · 基线 [v0.15.0 / f939f0e](https://github.com/LHexterial/PdfReader/tree/f939f0e) · **供审议，尚未采纳**。本文没有改变三个已批准阶段的范围、顺序或预算。

## 1. 给项目负责人的结论

**建议采用 F（选择性复用），以 E 的最小执行循环连接现有模块。** 保留现有 Chat Completions 请求层、索引和本地存储。优先试用 Valibot 的严格校验子集，构建期从同一份声明生成发给模型的 JSON Schema。只为一次用户发送管理检索、模型轮次、工具回执、停止和恢复。无需开发可插拔模型平台、通用工作流引擎或另一套会话数据库。

决定性证据有三条。

1. **体积。** 阶段 25 给助手核心全部功能 16 kB gzip。仅引入 Pi 的低层 `agentLoop` 就测得 19,054 B，尚无 LexiPDF 协议适配、分段、引用验证或历史预算。Vercel 单独的兼容端点适配器为 51,501 B。延迟加载保护阅读首屏，但不能解决首次提问的成本。
2. **兼容。** 现有解析器容忍部分供应商在相邻 JSON 事件间省略空行。在隔离实验中，标准并行工具流能被 Vercel 正确重组，缺空行的流报错。迁移仍需维护本地兼容层。
3. **替代范围。** 主流框架能省掉循环和部分协议工作。它们都不知道当前窗格是否已滚动、哪些证据真正发出、哪些笔记可以同步，或怎样把预览中的勾选项变成一次可撤销的写入。上述工作占主要集成与测试成本。

**请审议两项选择。** ① 保持 16 kB 上限，允许在后续阶段的隔离验收中优先评估 Valibot，若总包超标退回 E。② 明确第 4 轮留给最终回答，并分别记录逻辑轮次、实际 HTTP 次数和 token 用量。第 7 节给出建议的异常路径。这些均为建议，未引入任何生产依赖。

若今后明确需要多种原生供应商协议，且允许扩大预算，优先重新评估 C。若只放宽核心体积、仍保留当前 HTTP 层，优先重测 A。现阶段没有引入后台服务的理由。

## 2. 项目调查与可复用边界

依据 [总体架构](00-overall-architecture.md)、[架构决议](../resolutions/00-architecture-decisions.md)、[阶段 25](25-phase25-ask-and-write.md)、[阶段 26](26-phase26-commonplace-book.md)、[阶段 27](27-phase27-assistant-actions.md)、[风格指南](../design/STYLE_GUIDE.md)、[阶段 23 设计](../design/phase23/brief.md)、[阶段 24 设计](../design/phase24/brief.md)及[工作单](../design/phase24/work-orders.md)。调查时没有阶段 25–27 专用设计目录，核查的项目及相关目录没有适用的 AGENTS.md。阶段 26、27 表内仍标 Proposed 的细节按各自文首说明保留。早期架构文档中的本地模型示例不扩展本次范围。

| 链路 | 已核查的实现 | 尚缺的部分 |
|---|---|---|
| 服务配置 | [aiProvider.ts](../src/core/translation/aiProvider.ts#L15) 接受 HTTP(S)，拒绝凭证嵌入、查询串、片段，兼容带或不带 `/chat/completions` 的路径。已知主机要求 key，自定义网关可无 key。[设置](../src/components/translation/TranslationSettingsModal.tsx)复用原配置 | `isAiConfigured` 不等于启用。[router.ts](../src/core/translation/router.ts) 的显式 `useAi` 与自动路由不同，[TranslationCard](../src/components/translation/TranslationCard.tsx) 也有只查配置的入口。按 D8–10 在入口和真正发送前统一检查，区域分析另查视觉模型 |
| 传输 | [aiProvider.ts:91–218](../src/core/translation/aiProvider.ts#L91)、[providerHttp](../src/core/translation/providerHttp.ts) 已有 fetch、可选 Bearer、60 秒超时、AbortSignal、UTF-8 跨块、JSON/SSE、DONE、非标准分隔、特定 HTTP 状态与错误详情下退回非流请求 和 DeepSeek 特例。翻译、Study、整段和视觉已使用 | 当前只取文本，空文本会报错，HTTP 错误会丢失判定工具能力所需的细节。工具专用轮次可能没有文本。需在丢弃之前解析有界错误、工具片段、结束原因及 usage，保留旧文本调用契约 |
| 检索 | [tokenize](../src/core/search/tokenize.ts) 有词形与汉字二元组，[query.ts:54](../src/core/search/query.ts#L54) 已有 `bm25Score`，text 权重 1、exact=false 即 k1=1.2、b=0.75。[textIndex](../src/core/search/textIndex.ts)、[客户端](../src/core/search/textIndexClient.ts)、[Worker](../src/core/search/textIndexWorker.ts) 有页级倒排与异步索引 | 直接复用公式，改用段落集的 tf、df、总数及平均长度。书桌排名不能直接当问答结果。缺确定性分段、章节/术语加权、范围与多样性、证据去重、弱查询判定和有条件重写。没页索引可扫描段落，不强制开启全文索引 |
| PDF 证据 | [pageText](../src/core/pdf/pageText.ts)、[paragraphCache](../src/core/pdf/paragraphCache.ts)、[referenceIndex](../src/core/pdf/referenceIndex.ts)、[pageFigures](../src/core/pdf/pageFigures.ts)、[spanRects](../src/core/text/spanRects.ts) 已支持实例级缓存、句段、视觉行和对象定位。[LedgerRow](../src/components/viewer/LedgerRow.tsx) 示范异步后复核目标窗格 | 要维护分段版本、实际送达的证据集合、跨流片段引用、旧引文按页和片段重定位。显示可模糊匹配，带引文的写入须精确匹配，建议歧义未消解时禁选。无引文页级笔记等另验目标。滚动、缩放、换页签等要使自动导航失效 |
| 编辑与历史 | [批注](../src/store/useAnnotationStore.tsx)已有原生导入批处理与队列，[书签](../src/store/useBookmarkStore.tsx)有独立命令。[历史](../src/store/useHistoryStore.tsx)支持异步 undo/redo，最多 50 步。[阅读导航](../src/store/useReaderStore.tsx)另有回退栈 | 原生导入带专用元数据，不宜直接模拟导入。需要无独立历史副作用的批写入口、提案状态、幂等和一次组合命令。现有内存撤销栈不保证重启后可撤销 |
| 持久化 | [db.ts](../src/core/storage/db.ts#L27) 的 idb 数据库 v5。[备份与恢复](../src/core/storage/backup.ts#L163)和[同步](../src/core/storage/backup.ts#L316)共享快照路径，[syncMerge](../src/core/storage/syncMerge.ts#L115) 剥离密钥，备份可显式包含密钥。已有 WebDAV/Gist | v6 会话及消息、异常中断、级联删除、备份导入校验均待做。会话仅进备份，不能直接加到共用同步快照。笔记本按块与删除标记合并。能力缓存、披露和校准只在本机 |
| 壳与 PWA | [Vite/SW](../vite.config.ts) 排除非 GET、no-store 和 Authorization 请求。[PWA 守卫](../tests/phase6Pwa.test.ts#L191) 记录首载 756,638 B、上限 756,736 B，主 JS <500,000 B。[CSS 守卫](../tests/phase17Details.test.tsx#L385) ≤132,960 B | 按相同选择器复算当前 dist，42 个 JS 共 756,678 B，余 58 B（已有产物，未重建），不能把计划允许的 +512 B 当作已有余量。按阶段再量并审查守卫调整。不要在壳、预缓存或后台任务中初始化 Agent |

**边界。** Ask 是独立检查器页签。未启用或未配置只提供统一设置入口，不建 Ask 段落、不做检索、不联网。普通查词、翻译、书桌搜索、标注和手工笔记本照常。没有本地模型、向量库、嵌入、离线 AI、任意文件/命令、跨文档工具、声音或 Android 工作。保留现有设计令牌、双语、三主题、减弱动态效果和无障碍规则，Sparkles 只标记 AI 生成的内容。

## 3. 上游调查和方案比较

以下结论以本次安装的发行版为准，链接到主分支便于查阅，主分支可能继续变化。发行日期来自 npm registry 的版本时间，按 UTC 记录。各项目均有近期发行，活跃不代表兼容性承诺。

### Pi

- [agent-core 包](https://github.com/earendil-works/pi/blob/main/packages/agent/package.json) 与 [pi-ai](https://github.com/earendil-works/pi/tree/main/packages/ai) 均为 1.10.0，core 发布于 12 月 11 日。本次测的是 `@earendil-works` 命名空间。[循环](https://github.com/earendil-works/pi/blob/main/packages/agent/src/agent-loop.ts) 接受自定义 streamFn、自定义上下文变换、工具前后钩子、取消，提供事件流。**可以替换 HTTP，无法通过注入消除 pi-ai 运行时依赖。** 仍需转换消息、流事件、最终结果、用量和结束原因。
- 默认可并行，需改顺序执行。[校验器](https://github.com/earendil-works/pi/blob/main/packages/ai/src/utils/validation.ts) 使用 pi-schema 的 coerce，先校验再进入 beforeToolCall。仅在钩子检查会错过原始类型错误。通用循环并不实行本项目四轮、次数、字数与一次导航的组合规则。
- [Chat Completions 实现](https://github.com/earendil-works/pi/blob/main/packages/ai/src/api/openai-completions.ts) 可选单 API 子路径，显式浏览器客户端、流式请求、模型兼容配置和[请求级重试](https://github.com/earendil-works/pi/blob/main/packages/ai/src/utils/provider-retry.ts)，该路径默认重试 0。仍需验证无 key 网关、非流响应、额外请求头和模型配置。不能把 coding-agent 的重试策略归于 core。
- [会话管理](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/session-manager.ts) 引入 crypto、fs 等，面向文件与会话树。[压缩模块](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/compaction.ts) 依赖 Pi 消息、模型、重试及摘要。只参考完整轮次边界、保留近期消息和增量摘要的用例。不移植 CLI、OAuth 登录、文件会话、编码工具或自动压缩。[Workers 打包反馈 #7219](https://github.com/earendil-works/pi/issues/7219) 是历史风险，不能据此判定当前浏览器构建失败。

### Vercel AI SDK

- [ai](https://www.npmjs.com/package/ai/v/7.1.15) 7.1.15（12 月 18 日）与 [openai-compatible](https://github.com/vercel/ai/blob/main/packages/openai-compatible/src/chat/openai-compatible-chat-language-model.ts) 3.0.109。可直接从浏览器用自定义 provider，不必引入 Next.js、Gateway 或服务端聊天路由。配置 baseURL 时须去掉现有完整路径的末尾资源段。不要把用户模型名直接交给默认网关。
- [streamText](https://github.com/vercel/ai/blob/main/packages/ai/src/generate-text/stream-text.ts) 默认单步，可用 [stopWhen、prepareStep](https://ai-sdk.dev/docs/agents/loop-control)、[工具审批](https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling)、schema、abortSignal、逐步和总用量。普通请求[默认重试 2 次](https://github.com/vercel/ai/blob/main/packages/ai/src/util/prepare-retries.ts)，流中重试默认 0，接入应显式关闭两类隐式重试。停止条件不能替代执行前的工具数量检查。
- 此方案最能减少标准流、多厂商和工具协议维护，但本产品只要求一种线协议。若改用 SDK 的 UI message 或 useChat 默认传输，还要适配既有持久化与直连。兼容网关的签名和思考字段需要单独回放，[#25199](https://github.com/vercel/ai/issues/25199) 提供实际案例。

### OpenAI Agents SDK for TypeScript

- [agents](https://github.com/openai/openai-agents-js/tree/main/packages/agents)、[agents-core](https://github.com/openai/openai-agents-js/tree/main/packages/agents-core) 0.24.0（12 月 18 日）。可用自定义 Model，也可用 [OpenAIProvider](https://github.com/openai/openai-agents-js/blob/main/packages/agents-openai/src/openaiProvider.ts) 显式选择 `useResponses:false` 与自配客户端。浏览器 shim 存在。需要处理底层客户端在浏览器使用 key 的显式配置。
- [Runner](https://github.com/openai/openai-agents-js/blob/main/packages/agents-core/src/run.ts) 有流式事件、追踪、工具、运行状态和轮次限制，默认 10 轮。[Session 接口](https://github.com/openai/openai-agents-js/blob/main/packages/agents-core/src/memory/session.ts) 可包 IDB，不能直接表达按秒草稿和备份分流。[审批和恢复](https://openai.github.io/openai-agents-js/guides/human-in-the-loop/)适合暂停运行，但阶段 27 先结束回复、用户稍后本地执行，确认后不得自动续请求。
- 显式关闭[追踪](https://openai.github.io/openai-agents-js/guides/tracing/)，核验浏览器实际出口。默认配置允许追踪不代表浏览器必然上报。[#2116](https://github.com/openai/openai-agents-js/issues/2116) 展示缺 index 的多调用归属风险，不能猜测合并。0.x 版本需特别关注序列化和升级。

### LangChain.js 与 LangGraph.js

- [LangChain](https://github.com/langchain-ai/langchainjs) 1.6.13、core 1.5.6、OpenAI 1.9.0，[LangGraph](https://github.com/langchain-ai/langgraphjs) 1.8.1。主包分别于 12 月 18 日、14 日发行。可用 createAgent、ChatOpenAI、工具、流式回调、上下文中间件，也可仅用状态图。[web 入口](https://github.com/langchain-ai/langgraphjs/blob/main/libs/langgraph/src/web.ts)能构建，不能将 [async_hooks 历史问题](https://github.com/langchain-ai/langgraphjs/issues/1699)当作全面不支持浏览器的证据。
- [持久化](https://docs.langchain.com/oss/javascript/langgraph/persistence)按 thread 保存状态检查点，内存实现不足以跨重启。自行实现 IDB saver 或转换数据仍有成本。[interrupt 恢复](https://docs.langchain.com/oss/javascript/langgraph/interrupts)会从节点起点重跑，需防重复写入。递归限制计算图步骤，不等于 HTTP 或工具数。多包版本、序列化、重试和回调配置增加维护面。[DeepSeek 兼容反馈](https://github.com/langchain-ai/langchainjs/issues/10883)说明首轮成功并不保证工具返回后的第二轮能用。

### A–F 决策表

所有选项均保留 React/Vite/PWA、用户服务设置、PDF 和 BM25、IDB 主数据、备份与同步边界、编辑器与撤销。均不得依赖后台服务。下表中的工作量是**估算**，单位为一位熟悉项目的工程师完成通用适配及相应测试的人日，不含共同的 PDF、会话 UI、笔记本或提案开发。

| 选项 | 复用和改动 | 浏览器与成本 | 安全和必要差异测试 | 集成 / 长期维护 |
|---|---|---|---|---|
| A Pi Core | 保留 fetch/SSE，加 agentLoop，自己转换消息、补工具流及终态。省调度逻辑 | 可导入，19.1 kB 已超预算 | 预校验原值、禁并行、副作用前计数、取消和回执配对 | 8–13 日，中高 / 中高，双消息协议 |
| B Pi Core + AI | Ask 改用 Pi 单 provider，保留旧翻译入口。省供应商适配、用量归一 | 可导入，118.7 kB。还要适配非流、无 key、路径与 DeepSeek | 限定唯一端点与工具，回放流、错误、额外请求头及跨轮字段 | 9–15 日，高 / 高，多 SDK 联动 |
| C Vercel | Ask 改用 streamText + compatible，保留本地历史、预算和写入。标准协议支持最好 | 可导入，115.8 kB。直接用 provider 仍 51.5 kB | 禁默认重试和默认路由，测非标准 SSE、并行工具、usage 及停机 | 7–12 日，中 / 中高，有预算时首选完整 SDK |
| D1 OpenAI | 加 Runner 与 Chat 模型，或自配 Model。可复用 Session 形状与审批 | 可导入，373.0 kB，core 也大 | 关追踪，防 Responses 误路由、审批续跑、状态中夹带正文 | 10–16 日，高 / 高 |
| D2 LangChain/Graph | 加模型、图及 checkpoint 适配。多分支长流程有优势 | 可导入，420.4 kB，单图 291.7 kB | 关闭外部回调，测恢复重放、幂等、图步数与取消 | 12–20 日，很高 / 高 |
| E 最小自研 | 原请求层增结构事件，自管循环与窄参数校验。无第三方运行时 | 预计最小，完整核心未测 | 自测 JSON、额外字段、错误分类、断流、工具边界，手写 schema 可能漂移 | 7–12 日，中 / 中，维护协议 |
| F 选择性复用 | 同 E，增加严格参数库，生成模型声明，复用上游测试思路。减少自写校验器 | Valibot 子集 1.8 kB，生成器可只在构建期使用 | 测声明与运行时一致性、禁转换、业务权限与提案仍归应用 | 6–10 日，中低 / 中，单一协议及小依赖 |

估算按协议与重试 2–4 日、循环与预算接线 2–3 日、校验和回放 2–3 日为 F 的起点。其他方案按免去的协议工作和额外适配、升级测试调整，区间重叠。若要压缩完整框架至当前预算，以上估算不适用，不建议维护私有裁剪分支。

## 4. 逐组件复用矩阵

数字为**建议实际采用的路径**。① 项目已有，② 可直接引入，③ 薄适配可用，④ 可选择性参考或移植源码，⑤ 需产品实现，⑥ 当前不需要。同一能力分层列出，避免把候选 SDK 能做到与建议引入混为一谈。

| 能力 | 分类 | 采用方式与限度 |
|---|---|---|
| 多服务商、OpenAI 兼容端点 | ① | 复用配置和 aiEndpoint，用户选择单一主机和模型，不做自动路由 |
| 多种原生线协议、模型目录与自动发现 | ⑥ | Pi AI、Vercel 能提供。当前无需求，不主动查询 models |
| SSE、JSON、文本增量、取消 | ① | 保留 reader、超时、流转非流和上层文本接口，新增结构化事件分发 |
| 工具调用分片、跨轮消息 | ④ | 参考 Vercel 的按 index 拼接和测试。按本地端点保留容错，歧义拒绝。优先独立实现小差异，不复制整个解析器 |
| 参数结构与严格类型 | ② | 经批准后首选 [Valibot strictObject](https://valibot.dev/api/strictObject/)、safeParse、有限数值与集合，不接受隐式类型转换 |
| JSON Schema 声明 | ③ | [to-json-schema](https://valibot.dev/guides/json-schema/) 仅构建或测试用，生成允许的关键字子集，快照对照；不能表达的约束仍在应用检查 |
| 单次发送内的执行循环 | ⑤ | Pi 可注入流，Vercel 有多步机制，体积不合。仅做串行、可取消、可计数的四轮循环 |
| 持久化接口、会话恢复 | ⑤ | 参考 OpenAI Session 的读/追加/清除分工，直接用已有 idb。按文档、会话和 seq，避免同时写框架快照 |
| 窗口估算与装配 | ⑤ | 16k/64k/128k、15% 余量、按模型校准、优先级及证据集合由本地决定 |
| 裁剪与压缩 | ④ | 参考 Pi 完整轮次切割、近端保留，旧工具负载换成本地回执。不能照搬文件摘要和阈值 |
| 长对话摘要 | ⑤ | 复用原请求层，回执超 60% 才在下一次发送前请求一次，保留引用和覆盖区间 |
| 提示词缓存 | ⑥ | 不建远程缓存服务，不承诺命中。若供应商支持自动前缀缓存，稳定公共前缀，观测已报告缓存用量。与本地改写缓存不同 |
| 单次 token 用量 | ③ | 读取可选 usage，兼容无 choices 的尾包。供应商缺失时标估算，不能记成零或擅自请求额外用量接口 |
| 跨请求用量、费用与次数 | ⑤ | 同一发送合计重写、摘要、每轮、重试，记录实际与估算。不知道价格时不虚构费用 |
| 超时、错误恢复与重试 | ① / ⑤ | 请求超时与基本流降级已有。工具降级、上下文重试和全局封顶需统一调度 |
| 工具白名单、权限、审批 | ⑤ | 仅注册当前文档工具，模型只能提出候选项。通用 needsApproval 可供参考，不能替代逐项预览、定位、确认和撤销 |
| 中断、停止、循环限制 | ⑤ | 已有 AbortSignal，需扩展到每个子任务、写回隔离与整轮停止，不从中断状态后台恢复 |
| 模型能力检测与优雅降级 | ⑤ | 根据真实请求的有界错误判定，主机/模型本地缓存。同一消息仅降级一次，不退回自由文本工具 |
| 检索、坐标、工具回执、引用验证 | ① / ⑤ | 复用原子操作，自有段落和证据协议。无向量化或跨文档搜索 |
| 通用 SSE 替代品 | ⑥ | eventsource-parser 标准行为正确，但现有端点容错仍需另写；没有净收益 |
| 后台工作流、远程 tracing、MCP、沙箱、交接、文件和 CLI | ⑥ | 不注册、不打包、不联网。无服务时只保留普通阅读和手工笔记 |

## 5. 浏览器、依赖与性能实测

### 方法和复现

**实际测量，非 npm 包体积。** 在仓库外临时目录用 Node 26.15.0、npm 12.2.3 和项目 Vite 8.3.8，独立 ESM 工程安装下表版本（`--save-exact --ignore-scripts --no-audit --no-fund`）。未修改项目清单、锁文件或构建配置。单一 HTML 空壳只含下列入口，逐项改写临时 lazy.js，Vite JS API 使用 `configFile:false, base:'./'`、默认生产压缩，无 Node polyfill。把导出保留在动态模块命名空间，避免未调用就被删除。

```js
// main.js
window.load = () => import('./lazy.js')
// lazy.js 示例 A。空白对照只保留 control
export const control = 1
export { agentLoop } from '@earendil-works/pi-agent-core'
```

从构建结果定位 lazy 动态入口，递归其静态 imports，按文件名去重，扣除入口及其递归静态依赖。每个 JS 用 Buffer.byteLength 及 Node gzipSync 默认级别分别计量后相加。表中不含后续条件动态导入。**首载**空白对照 2,360 B 原始 JS，各实验 2,360–2,388 B，相差 0–28 B。仅说明延迟导入可行，不能代替应用真实首载测试。Vite 哈希、共享分块、具体 API、锁文件会改变结果，不是理论下限。

**运行时抽样。** Electron 43 离屏 Chromium，禁 GPU，file URL 加载本地构建，隔离 session，阻止外部 HTTP(S)。三次新进程，每项新窗口，取中位数。导入耗时是调用 load 到 promise 完成的墙钟时间，堆增量是导入前后主动 GC 后的 CDP Runtime.getHeapUsage.usedSize 差值。体积用 B，耗时用 ms，堆增量用 KiB（1 KiB = 1,024 B）。包含加载与模块初始化，不是纯 CPU、峰值或每轮会话消耗。

| 组合及保留导出 | 懒载原始 B | gzip B | 导入 ms | 堆增量 KiB |
|---|---:|---:|---:|---:|
| 对照 control | 29 | 49 | 2.0 | 9 |
| A Pi agentLoop | 66,555 | 19,054 | 7.0 | 96 |
| B A + pi-ai/api/openai-completions 的 streamSimple | 512,192 | 118,675 | 16.0 | 656 |
| C ai 的 streamText、tool、stepCountIs、jsonSchema + createOpenAICompatible | 435,899 | 115,838 | 19.0 | 724 |
| 只用 createOpenAICompatible | 181,723 | 51,501 | 13.3 | 484 |
| D1 Agent、run、tool、OpenAIChatCompletionsModel | 1,414,490 | 372,983 | 50.1 | 2,650 |
| D1 只用 agents-core 的 Agent、run、tool | 958,901 | 262,600 | 38.3 | 2,093 |
| D2 langchain createAgent + ChatOpenAI | 1,660,335 | 420,390 | 57.2 | 2,656 |
| LangGraph /web 的 StateGraph、START、END、interrupt、MemorySaver | 1,088,802 | 291,684 | 35.9 | 1,920 |
| F Valibot 1.6.0 子集 | 5,492 | 1,791 | 2.7 | 14 |
| 同上加 @valibot/to-json-schema 1.8.1 | 18,816 | 4,885 | 2.8 | 17 |
| @earendil-works/pi-schema 1.10.0 compile | 41,368 | 11,962 | 3.7 | 59 |
| Zod 4.6.7 mini 相近子集 | 19,217 | 6,400 | 4.0 | 68 |
| eventsource-parser 4.1.3 createParser | 4,405 | 1,815 | 1.9 | 11 |

Valibot 导出为 strictObject、string、number、pipe、integer、minValue、maxValue、array、maxLength、safeParse、optional、picklist。Zod mini 对照用 int、gte、lte、enum 等相近导出，未声称两者完整功能等价。**E、F 完整核心尚未构建**。按 16,000 B 保守口径，扣除 Valibot 样本约剩 14,209 B，尚要容纳检索、工具声明、循环、压缩和验证。若运行时引入转换器将只剩约 11,115 B。先测完整预算再决定依赖，禁止通过挪到其他 chunk 规避计量。

### 依赖图和浏览器边界

在同一临时锁文件按已解析的 dependencies 与已安装 peerDependencies 递归，含根包、按安装路径去重。以下为单包可达安装节点数，受混装、可选 peer 和提升影响，不可相加，也不是浏览器文件数。

| 根包 | 节点 | 主要风险 |
|---|---:|---|
| pi-agent-core / pi-ai | 87 / 86 | 即使自带传输，安装图仍含 OpenAI、Anthropic、Google、AWS、Node 凭证和代理包。A 的浏览器构建只观察到 3 个包名 |
| ai / openai-compatible | 31 / 8 | provider-utils 5.0.96、Gateway、Zod peer。安装 Gateway 不等于运行时使用 |
| agents / agents-core | 62 / 53 | core 的依赖也含 openai、tar、debug 和 schema peer，需检视浏览器条件导出 |
| langchain / langgraph / @langchain/openai | 72 / 71 / 62 | core、checkpoint、SDK、协议与 schema 包有联动升级风险 |
| Valibot / 转换器 / Zod / SSE parser | 1 / 2 / 1 / 1 | 单项依赖小，仍需跟踪格式与行为变化 |

上述入口全部成功导入。React 19 和 TypeScript 可通过框架无关的异步函数与事件订阅对接，没必要换用第三方聊天 UI。Vite 转译成功不代表所有类型、Node 专属分支、Safari、生产 CSP、PWA 更新或供应商直连都已验证。尤其不能把 Pi coding-agent、任意 Node saver 或文件工具补 polyfill 后塞入浏览器。

### 协议与流性能实验

- **浏览器假流。** 同一离屏 Chromium 内，用 ReadableStream 每次 enqueue 一个已编码 SSE 事件，正文为“阅读”，正常结束有 stop 及 DONE。直接调用现有 readSseDeltaStream 与兼容 provider 的 doStream。后者使用内存 fetch 替身，无真实请求。预热 200 条，随后每组 1,000 条，5 轮。全部输出 1,000 次、零错误。中位耗时分别为 **4.3 ms / 24.4 ms 每千条**。后者还做请求转换和标准事件封装，不能当成解析器等工作量排名。均值不证明单块最长耗时 ≤1 ms。
- **非标准分隔。** 把空行换成单换行，2 条正文，现有解析输出 2 条，兼容 provider 为 0 条、1 错误。另测标准 SSE parser 将连续 data 行拼成一个事件，符合标准。应保留现有兼容夹具。缺终态或残缺 JSON 绝不能触发工具。
- **工具流模拟。** Node 下向同一兼容 provider 送两个交错的 index，第一项参数跨包，标准空行下正确得到 a→page 2、b→page 3。缺空行时报 JSON 错误。此项检验协议行为，未执行实际工具。
- **严格校验。** Node 下测试页码整数 1–10。Valibot strictObject 与生成的 JSON Schema 均声明禁止额外属性。实测 Pi 默认校验把字符串 “2” 转为数值 2，Valibot 拒绝。两者都拒绝额外属性和 11，接受数值 2。必须在权限判断前验证原值，schema 不能代替当前 PDF 的页数和归属检查。
- **未测。** 未在产品内安装框架，未用真实密钥或上传论文，未测长对话峰值、真实网络首字延迟、滚动帧耗时、画布重绘或 CLS。大包在首次使用时可能短暂阻塞主线程，导入时长不能直接换算为掉帧。阅读性能仍是实施前后的硬门槛。

## 6. 推荐架构和安全边界

只增加一种运行单位，即用户点击发送产生的一次任务。工具不能自行访问任何供应商。所有模型请求都经过同一个可取消的出口。

```text
Ask UI ── 用户发送 ── 配置、披露、文档与窗格快照
                       │
                  单次任务与请求计数 ───── 已有 providerHttp / fetch
                   │       │                         │
          分段、BM25、上下文装配                JSON / SSE 事件
                   │       │                         │
                   │       └──── 证据集、工具注册与策略检查
                   │                 ├─ 读 → 有界内容与可见回执
                   │                 ├─ 导航 → 回退历史或按钮
                   │                 └─ 写 → 待确认提案（27）
                   │                             │ 仅用户点击
              本机会话与备份             原有 stores / 笔记本 → 一条历史命令
```

### 保留控制权的最小接口

- **传输。** 以现有字节流为唯一解析入口。底层返回文本增量、工具参数片段、用量、结束原因和有类型的错误。旧文本 API 仍可作为包装层，避免两份 SSE 解析器。每轮按 choice 和工具 index 隔离缓冲区，校验 call ID 唯一性；只在完整终态和参数解析通过后执行。截断、重名冲突、无法归属的片段、超限和未知工具都拒绝。工具专用轮次不应触发旧版空文本错误。
- **会话。** 用文档 ID、会话 ID、消息序号作为业务关联，运行时另绑定实例、窗格、请求代次和取消信号。保存可移植的业务消息，不存 SDK 对象、运行闭包或 HTTP 头。按 IDB 顺序追加，流中只更新当前草稿，每秒至多一次，结束时落最终状态。崩溃后显示 Interrupted，不自动补发。版本变更时依靠页与片段降级。旧引用不自动成为新轮证据。
- **读。** 固定注册 reading_context、get_outline、search_document、read_passages、read_section、read_pages、find_object、list_my_annotations。只注入当前文档的只读能力，文档 ID 由应用绑定。选择区仅在附加时提供。读取个人批注必须先显示活动行，再取当前文档最多 60 条，同时受字数限制。其他对话、词汇本、其他论文和完整 PDF 均不在请求范围内。
- **导航。** go_to 只接受应用能解析的目标。用户要求导航且发出后阅读位置、缩放、实例、窗格均未变化时，最多自动跳一次。模型的判断只是信号，意图不明降为按钮。再次跳转和迟到结果不抢焦点。使用原有 Back，不污染编辑历史。
- **写。** 阶段 25、26 不注册四个写工具。阶段 27 仅开放 propose_highlights、propose_notes、propose_bookmarks、propose_reading_notes，返回提案 ID、数量和等待状态。提案回执后只允许简短终答。模型不能提交、勾选、批准、修改权限或自行撤销。解析失败项禁选。提案保存到本机会话，待用户确认后按当前文档和版本重验。确认不触发模型调用，结果只随下一条用户消息传达。
- **停止。** 一个 AbortController 覆盖检索、重写、摘要、每轮 fetch 和正在运行的工具。每次 await 后重新核对任务代次，取消后丢弃迟到事件。保留已经送达的文字并标 Stopped；不执行残缺调用，不自动重连，不以重试重复导航或生成提案。

### 数据、权限与攻击面

| 风险 | 建议控制和可执行的验收标准 |
|---|---|
| PDF、注释或历史摘要夹带指令 | 按不可信数据处理，结构化隔离，工具结果不得提升为系统指令。严格校验有限 JSON、键白名单、深度、字节数、页码、证据 ID 和当前文档归属。展示内容用安全文本，禁止模型生成任意 URL 请求、HTML、文件或命令。注入测试要求跨文档数据和写操作为零 |
| 模型借工具逐步外传 | 注册表只暴露所需操作，默认不带笔记。发送前累计核对新段落、工具字数与重复内容，避免多轮拼回整篇，短文档同样适用。对隐藏于附录的“读取我的全部笔记”做对抗夹具。可见读取并不等于完全消除泄露风险 |
| BYOK | 用户自己的 key 在浏览器中仍面临同源脚本、扩展和 XSS 风险，不可把共享服务密钥打入 Vite。绝不让模型读取配置，不在日志、状态快照、追踪、对话导出或同步中记录密钥。保留现有显式含密钥备份选项及警告。供应商可能不允许浏览器密钥，不能承诺所有端点直连 |
| CORS、重定向及网络 | 仅访问用户配置的模型端点，CORS 由服务端允许具体 origin、POST 和需要的 Authorization、Content-Type 等头。浏览器可能先发 OPTIONS。禁止自动绕道代理、无提示跨主机转发、URL 中放 key 或通过 no-cors 掩盖失败。生产 HTTPS 下 HTTP 网关可能受混合内容限制，建议对公网明文凭证明确阻止并评估兼容影响 |
| 隐式后台请求 | 挂载、浏览、恢复、打开笔记本、确认或撤销都不得触发 AI。显式测试连接走独立用户动作。禁平台自动路由、遥测、远程 checkpoint、自动重连与后台摘要。测试记录所有目的主机和请求体字段，不能只监测界面有没有输出 |
| 重复或过期提案 | 将 proposalId、文档、来源版本与勾选快照绑定，事务内检查 pending 和目标记录版本。双击、重复导入、跨标签页并发最多一次生效。写入失败不得出现“已完成”状态或孤立记录。重做使用原选项，撤销不能删除用户之后独立新增或修改的内容 |
| 恢复与同步混用 | 采用两种显式投影。备份包含会话，远程同步只允许列出的共享实体。远程导入时同样拒绝会话字段。笔记本的答案快照可因主动收录而同步，界面需说明这一差异。会话链接失效时仍显示快照，不能以链接反向复制整段对话 |

依据 [MDN 的 CORS 说明](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS)、[OpenAI 密钥安全建议](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety)和 [OWASP 提示注入防护](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html)。无强制后端的 BYOK 方案把密钥暴露风险留在客户端，不能视为服务端保密。禁止把研究中可导入 SDK 推断成供应商认可该部署方式。

## 7. 预算、错误恢复与尚需拍板的语义

### 每次用户发送的统一计数

| 限制 | 已批准要求与建议落实方式 |
|---|---|
| 上下文 | 输入默认 16,000，另选 64k、128k。拉丁字符约除以 4，汉字约每字 1 token，留 15% 余量，按实报 prompt_tokens 校正。包括工具定义、消息封装、回执和结果。根据实际模型上限另留输出空间，不假定每个网关都支持 16k |
| 装配 | 系统与相关术语 → 当前问题、附加内容和位置 → 本轮证据 → 已存摘要 → 近期完整轮次 → 旧回执。完整保留工具请求与结果配对，裁剪不截断 JSON。若当前必要输入自身超限，请用户缩小选择 |
| 检索与重写 | 最多 6 个新段落，每页 ≤2、每节 ≤3，按计划应用 25% 截断。跨语言、覆盖不足 0.5、强度弱或足够候选不足 2 时最多一次仅发问题的重写。会话内按文档和规范化问题缓存。回指追问且证据仍在、当前页、选择区均不重写 |
| 摘要 | 旧轮先变回执。回执本身仍超过上下文预算 60% 时，仅在用户继续时做一次 200–400 词的带引用摘要。保存覆盖到的 seq，摘要失败保留全文，禁止递归摘要或静默丢弃当前问题 |
| 工具 | 每条消息 ≤4 模型轮、≤8 次调用、每次 ≤1,500 词、每轮合计 ≤3,000 词。建议在派发前统一扣额度，非法调用也占尝试额度，中文使用共享分词并加字节上限，不按空格估算 |
| 兼容与恢复 | host/模型首次真实请求携带工具。切换主机或模型后再次披露。按计划只对明确涉及 tool/function 的 400/422 作一次无工具降级，识别为不支持后不反复探测。上下文超限再压缩重试一次。流不支持沿用现有有条件降级，区分鉴权、限流、参数错误和 CORS。已开始输出、已执行副作用或用户停止时不透明重放 |
| 汇总 | 每次实际 POST 记用途、结果、输入输出、可选缓存命中和是否估算。不保存原始报文。失败也计请求数，usage 缺失标未知；避免重复相加增量和最后累计值。上下文上限只限制单次输入，不能代表整次花费 |

**三处应在实施前明确，建议如下。**

1. **第 4 轮与总请求数。** 若第 4 轮还有工具，再回传结果会多出第 5 轮。建议第 4 轮不提供工具，前三轮耗尽工具额度后提前进入总结。普通问答 1 次，重写和摘要各至多 1 次，最多 4 次回答请求。建议同一发送共享工具、流、溢出三种各一次的降级额度，理论最宽上界为 4+1+1+3=9 次 POST，非目标用量，也非既有批准额度。实际按先到的限制停止。若四轮指所有物理请求，需另定优先级，不能同时承诺所有重试。
2. **无状态 API 的“去重”。** Chat Completions 一般需要在后续 POST 中重新提供保留的上下文。建议“已发送不重发”指同一请求不重复插入历史中已保留的段落。被裁掉的证据要重新取回才能再次核验。不能假设服务端记忆，不能把[供应商前缀缓存](https://developers.openai.com/api/docs/guides/prompt-caching)当作省略上下文的依据。
3. **能力键及披露。** D11 以主机和模型为粒度。同主机不同路径的代理可能能力不同，建议用规范化端点（含路径）和模型隔离缓存。披露只存 documentId→true 无法检测主机/模型变更，建议同时保存不含密钥的服务标识。显式连接测试若只发普通文本，只能确认连接，工具能力应显示未知，或明确由用户发起一次带无副作用声明的测试。无工具仍保留引文问答和跳转按钮，阶段 27 禁止从自然语言推断写命令。

## 8. 对三个阶段的建议调整

下列为批准后的工作单建议，不修改原计划。各阶段仍可独立发布。

| 阶段 | 复用优先的调整 | 保留的验收门槛 |
|---|---|---|
| [25 Ask](25-phase25-ask-and-write.md) | WP0 固定兼容流、拒绝工具、截断、usage 和估算用例。WP1 固定传输事件与业务记录，工具声明单一来源。检索复用 bm25Score，首次配置有效且打开 Ask 才在空闲分片构建。恢复会话先读 IDB，无需读取整篇。按计划建设 v6、工具只读与导航、设置提示，禁止并行自动执行 | 首载 +≤512 B，UI ≤24 kB、核心 ≤16 kB、设置提示 ≤1.5 kB gzip。分片 ≤8 ms，40 页空闲构建 <2 s，2,000 段检索 ≤20 ms，其余工具 ≤5 ms。10 问至少 9 问命中前 6，改写与摘要按条件计次 |
| [26 笔记本](26-phase26-commonplace-book.md) | 不加载 Agent。DB v7 增 notebookPages，窗口树增加笔记本叶，窄屏用 sheet。链接引用共享原标注评论；手工从选择区加入可同时创建高亮。答案块只保存主动收录的文字、引文和可失效的本机链接。按块 updatedAt、页面和块墓碑合并，补跨设备删除与备份还原 | 无 AI 也完整可用。首载 +≤512 B，笔记本 ≤30 kB gzip，2,000 块输入 ≤4 ms，超过 300 块按可见区域渲染，每页 500 ms 防抖，文档无额外重绘和布局偏移 |
| [27 助手提案](27-phase27-assistant-actions.md) | 只扩展工具定义与本地提案 UI。每提案最多 20 高亮、10 笔记、10 书签或 40 笔记块。带引文精确定位，页级笔记和书签验证页，草稿引用不暗建高亮。原有读工具可链接既有标注。保存 origin，读者编辑后标 edited | 首载 +0 B，新增 ≤10 kB gzip，20 项解析 ≤30 ms，预览只画可见页 DOM，零额外画布重绘、CLS 0。确认前无编辑，确认后仅写已选已解析项，提案整体一次撤销/重做 |

**事务细节。** 优先维持一种提案对应一种目标实体。一次应用中若目标和提案状态同属一个 IDB 数据库，建议一个覆盖相关 object stores 的 readwrite 事务，完成后才更新 UI 与历史。拆成多个先后提交的事务不保证原子性。若既有 store 暂不能共享事务，需要显式应用日志、失败补偿及重启对账测试。pending 可跨重启不代表需要持久化整个撤销栈。撤销和重做都要同步提案状态，删除或编辑发生冲突时不得静默覆盖。

### 如何减少测试和维护负担

- **采用上游已测试的原语。** 不重造通用 JSON Schema 编译器、SSE 标准库、工作流调度器或 tokenizer。只测项目用到的 schema 子集、生成结果与权限断言。可参考 [Pi 循环测试](https://github.com/earendil-works/pi/blob/main/packages/agent/test/agent-loop.test.ts)、[Pi 压缩测试](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/test/compaction.test.ts)和 [Vercel 兼容端点测试](https://github.com/vercel/ai/blob/main/packages/openai-compatible/src/chat/openai-compatible-chat-language-model.test.ts)选取边界，优先用自己的脱敏夹具复现，不整套复制上游测试环境。
- **不能外包的回归。** 保留 [Phase 7 流测试](../tests/phase7StreamingAndVision.test.ts)、[全文检索](../tests/phase23FullText.test.ts)、[定位](../tests/phase24SpanRects.test.ts)、[同步](../tests/phase10SyncMerge.test.ts)及 PWA 守卫。补跨块工具、无权限读、恶意 PDF、取消后迟到、重复确认、恢复不重放、备份包含但同步排除、来源丢失和滚动中不跳转。上游不知道本地授权与数据结构。
- **升级纪律。** 若批准第三方依赖，锁定版本、记录直接和传递许可证、保存构建导出清单与录制报文。每次升级定点运行 schema 一致性、流回放、请求捕获和大小差异，再跑完整回归。禁止将 SDK 类型作为数据库或外部备份格式。若撤掉 Valibot，仅替换校验与 schema 生成，业务消息无需迁移。

## 9. 许可和分发

**核验范围为上游包声明、许可证和临时依赖图。** 项目根目录只见 [NOTICE](../NOTICE) 中的 ECDICT MIT 声明，[package.json](../package.json) 为 private，未见覆盖 LexiPDF 本身的根 LICENSE。公开仓库、第三方 NOTICE 和 npm private 字段都不能确定项目自身的授权条件。以下是工程合规检查，不能据此认定所有再分发方式已经完成法律审查。

| 候选 | 核验依据 | 若采用 |
|---|---|---|
| Pi 三包及 pi-schema | [Pi MIT](https://github.com/earendil-works/pi/blob/main/LICENSE)，pi-schema 包另带 THIRD_PARTY_NOTICES | 保留版权、许可及适用第三方声明，包括实际分发的 TypeBox 衍生内容 |
| Vercel AI SDK、兼容适配器 | [Apache-2.0](https://github.com/vercel/ai/blob/main/LICENSE) | 随分发提供许可证，保留适用声明和上游 NOTICE，如修改源文件须显著说明修改，核对专利条款 |
| OpenAI Agents、LangChain、LangGraph | [OpenAI MIT](https://github.com/openai/openai-agents-js/blob/main/LICENSE)、[LangChain MIT](https://github.com/langchain-ai/langchainjs/blob/main/LICENSE)、[LangGraph MIT](https://github.com/langchain-ai/langgraphjs/blob/main/LICENSE) | 保留版权和许可。Node SDK、追踪、传输依赖单独审查，不继承根包结论 |
| Valibot、转换器、Zod、eventsource-parser | [Valibot 1.6.0](https://www.npmjs.com/package/valibot/v/1.6.0)、[转换器 1.8.1](https://www.npmjs.com/package/@valibot/to-json-schema/v/1.8.1)、[Zod](https://github.com/colinhacks/zod)、[解析器](https://github.com/rexxars/eventsource-parser)，本次包均声明 MIT | 若引入运行时代码，导出发行版随附的完整版权和许可。仅开发期使用的生成器区分工具本身和是否含上游代码的生成物 |

[MIT 原文](https://opensource.org/license/mit)和 [Apache-2.0 第 4 条](https://www.apache.org/licenses/LICENSE-2.0)均允许在满足条件时重用和分发。若摘用源码或测试，记录仓库、不可变提交、文件、原声明、改动和复核日期。对实际浏览器产物及分发的源码逐包生成可随离线 PWA 获取的第三方声明。临时安装图还出现 BSD、ISC、0BSD、BlueOak 和双许可等，不能把 npm 根包标签当作完整清单。**建议项目负责人另行明确 LexiPDF 自身许可证**，本次未修改授权文件。

## 10. 仍待验证与决策

1. **预算验证。** 获准后先做含实际九个读/导航工具声明、上下文与检索的最小完整构建，量首载集合、首次发送依赖闭包和后续条件分块。优先把转换器留在构建期。若 F 超限，先评估 E 的窄校验，再决定是否重新审议预算。不能仅凭本次小样本承诺整包合格。
2. **兼容验证。** 使用经授权的 OpenAI 格式及至少两个兼容服务的脱敏回放，覆盖流与非流、完整 endpoint 和 base、无 key、工具拒绝与非法 schema 区别、缺 index、超时、中断、usage、多个并行片段、思考字段及重写服务失败。实网测试须单独由用户触发。此次未使用真实凭证，不声明任何具体网关已通过。
3. **性能验证。** 在真实 PWA 中对比 Ask 关闭、长文提问和同步滚动，记录 CPU 长任务、流处理最慢块、帧率、峰值和释放后内存。逐帧合并 UI 更新，单块 ≤1 ms，引用验证 ≤30 ms，200 条消息首绘 ≤50 ms 且先展示 30 条，写入 ≤1 次/秒。验证无多余 PdfPage 绘制、CLS 0、关闭时无工作，覆盖低端设备与主流浏览器。
4. **数据验证。** v5→v6→v7、备份还原、会话删除撤销、删除文档级联、损坏备份、配额耗尽、跨窗格并发、离线阅读已存对话、同步快照递归扫描和导入的待确认提案。缺文件时只读历史，不重发或替换到同名文件。同步的主动摘录与本地会话分别检查。
5. **产品决定。** 建议批准 F 的方向及 E 的退路，保留既定的阶段分界。另确认第 7 节的物理请求额度与能力缓存键、无状态请求去重语义。不要在本次研究中提前放宽预算或批准任何框架迁移。

---

**研究记录。** 先检查本地实现及设计，再以 GPT-6.3 Astra（`gpt-6.3-astra`，low）完成上游调查。协调者独立核对装包源码、生产构建、浏览器导入与协议实验。经用户放宽并发后，两位相同配置的复核者分别交叉检查数据和计划一致性。未调用模型供应商 API，未在产品中实现功能。参考链接按相应结论就地列出，GitHub issue 用于构造回归场景，不等于所有版本均存在相同缺陷。
