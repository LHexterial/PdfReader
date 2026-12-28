# 阅读器内的连续 AI 对话 · 产品与开源实现调研

2026-12-26 · 对照 LexiPDF `7548fda` · [首版方案](25-27-ai-first.md) · [技术总案](26-27-architecture.md)

**建议把“问完上一句，可以立刻问下一句”作为体验标准。** 文档是聊天中按需使用的资料。用消息中的引用、附件和变更预览展示它何时被使用。阅读器负责定位与保存，模型负责回答和提出建议。

本次核对官方帮助、社区项目说明、部分固定版本源码和本地实现。没有试用第三方账号或进行真人可用性测试，下列选择是设计建议，不能视为实测效果。账号接入条件另见[订阅调研](research-subscription-assistant.md)。

## 1. 产品与社区证据

| 来源 | 可核实的行为 | 对 LexiPDF 的决定 |
| --- | --- | --- |
| [ChatGPT 对话指南](https://help.openai.com/en/articles/12677804-what-is-chatgpt-faq) | 输入、发送、在同一个聊天里追问，随时新建对话 | 进入即聚焦，默认一个输入框。历史和新对话放在顶部 |
| [ChatGPT 图片输入](https://help.openai.com/en/articles/8400551-chatgpt-image-inputs-faq) | 图片进入消息，可粘贴或拖入。旋转文字、相近的线型和颜色可能被误读 | 首版优先把 PDF 框选变成消息附件，给出可放大预览和重选。模型无法分辨图例时提示补图。粘贴外部图片留作后续 |
| [Gemini in Chrome](https://support.google.com/chrome/answer/16283624?hl=en) | 当前标签可默认共享，输入区可增删共享页 | 借鉴随手移除附件。LexiPDF 打开侧栏不发送 PDF，用户第一次需要文档内容时再展示服务与范围 |
| [Microsoft Edge Copilot](https://support.microsoft.com/en-us/edge/copilot/how-context-clues-work-copilot-edge) | 浏览上下文可以关闭，产品区分浏览上下文和保存的聊天 | 在更多菜单提供“停止读取本文”。明确区分停止今后读取、清空模型上下文和删除本机历史 |
| [Acrobat 移动版 AI Assistant](https://helpx.adobe.com/acrobat/mobile/acrobat-ai/ask-questions.html) | 点击答案中的编号可跳至 PDF 对应位置 | 引用嵌在答案中，点击后临时标出原句，可返回原阅读位置。窄屏保留聊天滚动位置 |
| [Smart Paper Translator](https://github.com/dingdinglz/zotero-translate) | 在 Zotero 内框选图表，截图先留在草稿，模型不支持图片时保留问题。重新打开论文可续聊 | 同一草稿容纳文字和图片。视觉服务失败保留附件，不转到另一个识别页 |
| [tomdapchai/pdf-reader](https://github.com/tomdapchai/pdf-reader) | Electron、React 与 PDF.js，侧栏支持文档上下文及每篇文档多条会话 | 借鉴会话归属方式，保留项目现有 IndexedDB。回答可从文档自然过渡到背景知识 |
| [Math Reader](https://github.com/stephan271c/math_reader) | 检索相关论述，用存储的页面区域连接回答与 PDF | 为原句、公式和裁图保留可反查的位置。只看到图片时引用该区域，禁止生成臆测的字级坐标 |

## 2. 源码核查与应用边界

- Smart Paper Translator 的[截图定位代码](https://github.com/dingdinglz/zotero-translate/blob/473bd95ada33c85855c144ae81f11aa4b7fbc5a7/plugin/content/pdf-screenshot.js#L72-L96)记录矩形、旋转、像素尺寸和渲染倍率。[缓存结构](https://github.com/dingdinglz/zotero-translate/blob/473bd95ada33c85855c144ae81f11aa4b7fbc5a7/plugin/content/chat-cache.js#L20-L70)区分论文、会话与草稿。LexiPDF 可复用规范化坐标，持久化定位信息。恢复时从同一 PDF 重新裁图，避免把图片原始数据存进聊天备份。
- tomdapchai 的[聊天实现](https://github.com/tomdapchai/pdf-reader/blob/2f497aff45197120d6918cfced8d9a6d7915291c/src/renderer/src/lib/useChat.ts#L16-L117)允许结合背景知识回答，并恢复最近会话和上一次用户上下文。LexiPDF 只恢复未发送草稿，已发送的附件留在原消息，不自动装回输入框。
- 本地 [RightInspector.tsx](../src/components/layout/RightInspector.tsx) 的内容区用当前标签作 React key。切换标签会重新挂载。请求、草稿、停止按钮和预览状态必须由组件外的会话存储管理。[deskLayouts.ts](../src/core/layouts/deskLayouts.ts) 的右栏标签列表也需更新，否则重开布局可能丢失 AI 标签。
- [AnnotationLayer.tsx](../src/components/viewer/AnnotationLayer.tsx) 的旧识别入口会先创建标注。[现有裁图函数](../src/core/pdf/cropAreaImage.ts)通过 PDF.js 以零旋转视口局部渲染。新入口在写入前分流，预览和请求用同一张图。兼容测试要用含页边字样的图检验漏入框外内容及二次旋转。

## 3. 供应商兼容的三个分界

| 接口依据 | 设计及测试 |
| --- | --- |
| [OpenAI 函数调用](https://developers.openai.com/api/docs/guides/function-calling) | 模型发起调用，应用负责执行和返回结果。工具增量未完整前不执行，应用只生成提案。用户确认独立于模型循环 |
| [Gemini 兼容接口](https://ai.google.dev/gemini-api/docs/openai)和[工具签名说明](https://ai.google.dev/gemini-api/docs/thought-signatures) | 有的模型需在工具回合保留供应商返回的签名。适配器原样回传必要字段，不把所有回合简化成纯文本。用连续工具调用验证 |
| [DeepSeek 思考模式](https://api-docs.deepseek.com/guides/thinking_mode) | 带工具时对历史字段有额外要求。首版沿用项目现有非思考配置。扩展前单测带工具的历史回传和恢复，不宣称仅填 URL 即可支持全部能力 |

可见聊天记录、临时协议数据和可执行操作分别管理。协议字段不进对话正文、日志或备份。无法重建未完成工具回合时标记中断，以可见消息重新构建后续对话，禁止重放写入。纯文本、图片、工具、图片加工具分别测试。服务端拒绝某种组合时保留当前对话和问题。

## 4. 待验证的体验判断

首轮使用同一份含重复短句、曲线图和公式的示例 PDF。先进行下面的任务，不给参与者解释功能分类。记录卡住的位置、误读的页面、请求次数、是否需要复制粘贴或离开阅读器。

1. 问一个与文章无关的问题，随后问作者的观点，再请它举日常例子。一次对话完成，第一问不取文档。抽查引用是否指向作者实际主张。
2. 先输入半句话，再框住图表。取消一次后重选。输入不丢、没有遗留标注。视觉服务不可用时可在原处修改草稿。
3. 回答生成时切到翻译再回来，翻页后追问“刚才那条虚线”。对照定位验证仍指向原图。换 PDF 不带出前一篇内容。
4. 请求标黄上文的一句，先放弃，再确认并撤销。所有步骤在同一侧栏完成。重复引句要求明确目标，单张截图不能伪造原文字位。

首版通过条件为无必选模式、无重复粘贴、无隐式整页上传、无跨文档串话、无未经确认的修改。模型答错、引文指错和操作对象错误分别记录，不能用“请求成功”代替功能验收。
