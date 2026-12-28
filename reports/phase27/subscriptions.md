# Phase 27-S · 订阅通道离线验证

2026-12-27 · Linux · Electron 43 · 合成样例 · [开发顺序](../../plans/25-27-ai-first.md#delivery)

## 在桌面端试用

打开「设置 → 翻译与 AI → 订阅账号 · 仅离线自检」，点「运行离线自检」。无需配置服务、输入密钥或打开 PDF。两项结果独立显示。Web/PWA 不显示该入口。

- ChatGPT 自检把两段固定的文本事件和结束事件交给 Responses 解析器，检查增量和完整文本。
- Google ACP 自检向本地消息处理器传入模拟文件请求，检查拒绝回复、取消通知和取消后丢弃消息。

自检只接收无参数的主窗口请求，返回两个布尔值。没有登录入口，不调用系统浏览器、不启动客户端、不读取账号目录、不发送网络请求。结果不写入设置、备份或能力列表。「通过」只表示内置样例符合预期。

## 已验证的范围

| 项目 | 合成数据结果 | 尚未验证 |
| --- | --- | --- |
| ChatGPT Responses | 可见模型筛选、中文 SSE 分片、页码引用、连续工具轮次、选文高亮提案、拒绝未授权工具、缺少完成事件时中断 | 真实授权、账号可用模型、真实服务的工具兼容性和推理上下文、图片 |
| 会话状态 | 模拟授权取消与迟到结果、重连、断开、请求取消、401 失效、429 限额、重启无自动连接。全程不切换到 API Key | OAuth 回调、凭据保管与刷新、真实订阅额度 |
| Google ACP | 识别声明的个人认证方法、限定会话文本、拒绝文件读写、终端、外部工具和权限请求 | 客户端内部能力是否可隔离、真实进程取消、登录及模型可用性 |
| 桌面端 | Linux 空白临时配置下的 Electron 主进程与预加载桥接实测、设置页模拟点击 | Windows 安装包与真机体验 |

只有离线自检暴露给桌面界面。聊天仍沿用现有 API 配置。订阅适配器仅通过显式注入的内存传输进行测试，不提供自动发现账号、真实授权或请求转发。客户端内部工具可能绕过宿主的消息处理器，所以仅凭拒绝事件无法证明进程隔离。真实通道继续关闭。

## 回归与参考

- 运行 `npm test -- tests/phase27Subscriptions.test.ts tests/phase16Settings.test.tsx tests/phase6Pwa.test.ts`，覆盖协议、设置和首屏体积。
- [OpenAI 模型和推理说明](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference)是请求格式、流式终止与模型筛选的参考。[授权概览](https://developers.openai.com/siwc/token-sharing-open-source)用于区分登录和计划使用权限。
- [Google Antigravity ACP 文档](https://antigravity.google/docs/ide/extensions/acp/)说明客户端可能复用本机凭据。本轮没有启动任何真实客户端，也没有进行本机账号探测。
