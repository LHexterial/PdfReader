# LexiPDF 阶段 26–27 社区调研与实施建议

2026-12-26 · 对照仓库 `7548fda` · 待评审 · [原方案](26-27-subscription-assistant.md)

> **调研后的排期更新**　见[阶段 26–27 架构与开发顺序](26-27-architecture.md)。先用兼容 API 完成问答和可撤销的批注，再按下文验证订阅通道。

**订阅接入建议先验证 ChatGPT 桌面登录。** Google 订阅通道独立试验，保留 Gemini API 作为需要用户主动配置的选择。将修改 PDF 正文单独立项。以下是文档和源码调研，未用真实账号、客户端或用户文件做运行验证。

## 1. 社区项目中哪些做法值得采用

| 项目与证据 | 已有实践 | 对 LexiPDF 的取舍 |
| --- | --- | --- |
| [Assistant for Zotero](https://github.com/Dongbox/assistant-for-zotero#readme) | 论文选区对话、Codex App Server、本地工具、确认卡和会话内撤销 | 最接近目标。采用确认卡和撤销交互。无需向模型开放脚本、文件系统或整个资料库 |
| [Beaver for Zotero](https://github.com/jlegewie/beaver-zotero) · [批注源码](https://github.com/jlegewie/beaver-zotero/blob/3a45940136b2d1d35a5213b48b113df15fec91d9/src/services/agentDataProvider/actions/annotationBatch.ts) | 句级引用回跳、原生批注。源码分开处理定位、创建结果、失败和超时 | 对每条建议标识页码、引文和失败原因。预览阶段排除无法定位的条目，已勾选条目提交时整体成功或回滚。只借鉴交互和边界 |
| [gray-chatgpt](https://github.com/DanielOu1208/gray-chatgpt) | 登录与模型请求分开，使用公开 Responses API，宿主管理工具与审批 | 采用宿主管理工具的设计。认证和请求都留在 Electron 主进程，界面只收到状态和事件 |
| [Paste Perfect 官方样例](https://developers.openai.com/cookbook/articles/sign-in-with-chatgpt) · [DevKit](https://github.com/openai/sign-in-with-chatgpt-devkit) | Electron 主进程认证、React 界面、系统加密存储、文本改写 | 与本项目技术栈最接近。官方样例针对 macOS，Windows 和 Linux 需分别验证安装包与凭据存储 |
| [PDF-Editor](https://github.com/swc0de/PDF-Editor#readme) | 仅替换单行内的文本片段，受字体覆盖和长度限制 | 给 27-C 设置明确边界。先验证短句替换，整段重排另评估 |

前两项证明阅读交互有可参考的实现，后几项分别说明登录、协议和正文编辑。没有找到一个核实过的项目同时满足双订阅、最小权限、可撤销批注与可靠的中文 PDF 正文改写。

## 2. 账号接入决策

### ChatGPT 首选直接授权

[官方接入范围](https://developers.openai.com/siwc/quickstart)和[本地流程](https://developers.openai.com/siwc/token-sharing-open-source)区分身份登录与套餐使用授权。符合条件的 Plus、Pro 用户可授权应用使用计划额度。先以本机个人原型验证。公开发布前确认本项目的发行方式和许可，仓库根目录未见项目 LICENSE，NOTICE 中的 ECDICT 许可仅说明词库来源。不能凭公开仓库地址认定具备开源接入资格。付费、远程托管按官方流程申请，闭源分发先核实资格。

- 在主进程集成官方 DevKit 的本地工作区包，锁定版本并检查许可和打包产物。使用系统浏览器完成 OAuth。分别显示未连接、已登录但无套餐权限、可用、额度受限、需重登。通过 [Responses API](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference) 发送，设置 `store:false`、`stream:true`，动态取模型列表。历史由本机管理。界面提供用量管理入口，未知余额不估算。
- [官方流式实现](https://github.com/openai/sign-in-with-chatgpt-devkit/blob/0a36fefeb913055c8c7a1a29b63d82b96b2e841a/packages/local/src/responses.ts)的便捷方法只构造文本消息并收集文本增量。先用它验证问答。再按公开协议独立验证当前授权及模型能否完成自定义函数请求、参数校验和回执。不能据此推断所有订阅模型支持工具。失败时只开放问答和读者手动保存，禁止从聊天文本解析写入命令。Codex App Server 保留为备选，不同时维护两套 ChatGPT 登录。
- 按[官方安全说明](https://github.com/openai/sign-in-with-chatgpt-devkit/blob/0a36fefeb913055c8c7a1a29b63d82b96b2e841a/docs/security.md)提供加密存储。[Electron 文档](https://www.electronjs.org/docs/latest/api/safe-storage)指出 Linux 的 `basic_text` 不能保护凭据。遇到这种情况禁用持久化连接，无法安全运行时提示配置系统密钥环。令牌不进入网页、日志、同步或备份。

### Google 订阅独立验证

[Google FAQ](https://antigravity.google/docs/faq/)允许第三方 UI 通过 [ACP](https://antigravity.google/docs/ide/extensions/acp/) 调用未修改的官方运行时。保留其登录和内部工具循环，禁止移用令牌、共享额度或将它改装成模型代理。[Google AI Ultra 直连试点](https://aistudio.google.com/docs/google-ai-plan-in-other-apps)仅面向参与的编程工具，页面列明本轮截至 2027-01-09，不能据此向 LexiPDF 用户承诺通用 Google 登录。

[社区报告 #2339](https://github.com/google-antigravity/antigravity-cli/issues/2339)记录 Linux 版 1.5.25 在特定配置中未请求客户端确认便执行写入。属于单一版本报告，尚未独立复现。**即使只开放问答，也必须先验证代理不能读取未授权文件或执行额外操作。** 在 Windows、Linux 分别记录官方版本，用合成文档和隔离测试目录验证。若禁用内置工具、系统隔离或取消后停止无法保证，该平台不启用 ACP。独立保留 [Gemini API](https://ai.google.dev/gemini-api/docs/openai) 密钥入口，标注独立计费，绝不自动切换。

## 3. 最小可交付流程

1. 在右侧检查器选中第 5 页一段文字，选择「问 AI」。显示账号、模型、页码和将发送的片段。只有用户点击发送后才出站。预先在本地检索，第一版无需赋予模型文件访问权。
2. 模型回答附片段编号。点击回到原文。用户请求「将这句话标黄并加中文解释」时，支持工具的通道仅能调用 `propose_notes`，参数限本轮片段编号、原文引句和批注。禁止传路径或页面坐标。
3. 本地复用 `span_for_quote` 的底层文本模型，在已发送范围内校验唯一匹配，避免直接取整页首个结果。卡片显示原文、页码和批注预览。取消、定位失败、文档已变均不写入。确认时检查文档指纹、记录版本和提案 ID，重复点击只生成一条历史。确认过程不再联网。
4. 用户可撤销并重做，或另存批注副本。重新打开副本核对原生批注位置，原件哈希保持一致。已导出的文件不随应用撤销变化。

| 顺序 | 改动位置 | 放行标准 |
| --- | --- | --- |
| 26-A1 兼容 API | `aiProvider.ts` 与拟增的协议适配器 | 选区问答、取消、工具回执和文本降级 |
| 26-A2 侧栏 | 复用 `StudyThread.tsx` 的选区入口，新建独立会话模块 | 断流可停止，切窗不串文档，引用可回跳，换账号不复用历史。Web 包不含本地 SDK |
| 26-B 笔记 | 继续原阶段 26 的笔记本和命令接口 | 离线编辑、摘录、来源回跳、备份恢复不依赖账号 |
| 27-A 写入 | `src/core/commands/`、批注历史、`src/core/pdf/exportPdf.ts` | 先完成单条带评论高亮，再扩展批量、书签、笔记。测试重复引用、恶意文档指令、事务失败和撤销 |
| 27-B 修订 | 仅修改用户明确选中的笔记或批注 | 显示前后差异，拒绝覆盖并发修改，支持恢复原文 |
| 27-S 登录与打包（依赖 27-A1） | `desktop/main.cjs`、`preload.cjs`、`desktop/package.json` 和 Linux 安装脚本 | 检查桌面文件白名单和依赖，干净环境可登录、取消、重启、退出。无授权不发请求 |
| 27-C 正文 | 独立编辑引擎评估 | 字体缺失、超框和复杂排版拒绝自动替换，旧字不可搜、新字可复制、未修改区域渲染一致 |

当前安装的 [pdf-lib](https://github.com/Hopding/pdf-lib#limitations) 明确缺少编辑表单以外页面原文的接口。27-C 达标前，将正文改写交付为修订批注或 Markdown 稿，界面明确标识原文未变。

**下一次技术评审需要的证据**包括发行资格说明、两平台安装结果、脱敏的工具调用记录、Google 隔离结果及一份能在外部阅读器核对的批注副本。没有这些证据时，只报告已验证的能力。
