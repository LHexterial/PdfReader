# Android Phase 2 实施计划：外部 PDF 打开、原生分享导出与选择性去 CORS

- **前置条件**：Android Phase 1 已通过架构师审查签收（`resolutions/02-android-phase1-resolution.md`），Debug APK 可正常构建运行。
- **核心目标**：在不修改主项目任何代码的前提下，通过 `android-port/` 原生插件与桥接层打通 Android 端三大高频核心痛点：
  1. **系统「用 LexiPDF 打开 / 分享到此应用」**：微信、QQ、系统文件管理器点击 PDF 一键直达 LexiPDF 阅读器；
  2. **原生文件导出与系统分享**：修复 Android WebView 不支持 Blob `<a download>` 的缺陷，使批注 PDF、Markdown 笔记、生词本 CSV/Anki、`.lexipdf.json` 备份全部可一键保存或分享；
  3. **选择性去 CORS 网络层**：解决坚果云 WebDAV 与无 CORS 头的自建/第三方 AI 接口报错，同时**完整保留 AI SSE 流式打字机输出**。

---

## 1. 模块 1：外部 PDF 打开（`ACTION_VIEW` / `ACTION_SEND` → `window.launchQueue`）

### 1.1 为什么不通过 Base64 跨桥传 PDF？
Android 学术论文/教材 PDF 常见 20–100 MiB；若在 Java/Kotlin 层把 PDF 转 Base64 字符串通过 Capacitor Bridge JSON 传给 WebView，会导致 33%+ 内存膨胀并触发 WebView OOM 崩溃。

### 1.2 零 OOM 流式架构设计
1. **AndroidManifest Intent Filter**（位于 `android-port/android/app/src/main/AndroidManifest.xml`）：
   - `MainActivity` 设置 `android:launchMode="singleTask"`（避免重复创建多个 WebView 实例）。
   - 注册 `ACTION_VIEW`（`category.DEFAULT`、`category.BROWSABLE`，`scheme="content"` / `scheme="file"`，`mimeType="application/pdf"`）。
   - 注册 `ACTION_SEND`（`category.DEFAULT`，`mimeType="application/pdf"`），支持微信/QQ/浏览器“分享 → LexiPDF”。
2. **原生插件 `LexiPdfIntentPlugin`**（`android-port/android/app/src/main/java/io/lexipdf/app/LexiPdfIntentPlugin.java`）：
   - 在 `MainActivity.onCreate` 与 `MainActivity.onNewIntent` 捕获外部 PDF Intent（单文件 `ACTION_VIEW`/`ACTION_SEND`）。
   - 通过 `ContentResolver.query(uri, [OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE])` 提取真实文件名并清洗路径穿越字符（只保留安全文件名，缺省补 `.pdf`）。
   - 使用 64 KiB 固定缓冲区流式复制 `ContentResolver.openInputStream(uri)` 到私有缓存目录 `context.cacheDir/incoming/<uuid>/<safeName>.pdf`（同时自动清理 24 小时前或超出最近 5 个的旧缓存文件，防止存储膨胀）。
   - 向 JS 侧暴露两个方法与一个事件：
     - `consumePendingFiles()`：消费冷启动积压的 Intent 文件列表（返回 `{ uri, fileName, mimeType, sizeBytes }[]` 并清空队列）；
     - `clearIncomingFile({ uri })`：JS 读取完成后通知原生删除临时副本；
     - 事件 `pdfIntentReceived`：热启动（App 已在后台运行）时实时推送新文件元信息。
3. **JS 桥接层 `src/bridge/launchQueueBridge.ts`**：
   - 在主项目加载前挂载 `window.launchQueue = { setConsumer(consumer) { ... } }`（严格匹配主项目 `src/platform/pwa.ts` 的 `LaunchQueueLike` 接口）。
   - 若原生文件在 `setConsumer` 注册前到达，先暂存在内存队列中；一旦主项目注册 `consumer`，立即投递。
   - 每个文件句柄 `handle.getFile()` 执行流程：
     1. 通过 `Capacitor.convertFileSrc(item.uri)` 获取 Capacitor 本地 HTTP 文件流地址；
     2. `const resp = await fetch(srcUrl); const blob = await resp.blob();`（走底层本地流，无 Base64 膨胀）；
     3. 构造 `new File([blob], item.fileName, { type: 'application/pdf' })` 返回给主项目 `openFiles([file])`；
     4. 构造完成后异步调用 `clearIncomingFile` 释放缓存副本。

---

## 2. 模块 2：原生文件导出与分享（`navigator.share` 桥接）

### 2.1 对接主项目统一入口
经代码审查确认，主项目全部 4 处导出（批注 PDF、Markdown 笔记、生词本 CSV/Anki、`.lexipdf.json` 备份）均已统一调用 `src/utils/download.ts` 的 `shareOrDownloadFile()`：
- 当 `isTouchViewport()` 且 `navigator.canShare({ files })` 返回 `true` 时，主项目直接调用 `await navigator.share({ files, title })`；
- 当 `navigator.share` 抛出 `AbortError` 时，主项目优雅返回 `'cancelled'`（不会再回退触发失效的 WebView `<a download>`）。

### 2.2 双层桥接实现（`src/bridge/shareBridge.ts`）
- **主通道**：在 Capacitor 原生环境挂载/接管 `navigator.canShare` 与 `navigator.share`：
  - `canShare(data)`: 当 `Array.isArray(data?.files) && data.files.length > 0` 时返回 `true`。
  - `share(data)`:
    1. 校验并清洗 `file.name`（防止非法字符与路径穿越）；
    2. 清理 `Directory.Cache` 下 `lexipdf-exports/` 中超过 10 分钟的历史临时文件；
    3. 将 `File` 通过安全分块转换（32 KiB 分块编码或 `FileReader.readAsDataURL`，严禁 `String.fromCharCode(...largeUint8Array)` 以免栈溢出）写入 `@capacitor/filesystem` 的 `Directory.Cache`；
    4. 获取原生文件 URI（`Filesystem.getUri`）并调用 `@capacitor/share` `Share.share({ title, files: [uri], dialogTitle })` 唤起 Android 原生系统分享面板（用户可选择“保存到设备/文件管理器”、发微信、发邮件或传至 Obsidian 等）；
    5. 若用户取消分享（捕获取消异常），转换为标准 `DOMException('Share cancelled', 'AbortError')` 抛出，与主项目错误处理契约 100% 匹配。
- **平板/外接键鼠（DeX）兜底通道**：当 `isTouchViewport()` 返回 `false` 时，`download.ts` 会回退创建 `<a href="blob:..." download="...">` 并调用 `.click()`（Android WebView 不支持 `blob:` 下载）。在 `shareBridge.ts` 中对 `HTMLAnchorElement.prototype.click` 做轻量包装：仅当 `this.hasAttribute('download') && this.href.startsWith('blob:')` 时拦截，通过 `fetch(this.href)` 读取 Blob 并复用同一套 Cache + `Share.share` 导出流程。

---

## 3. 模块 3：选择性 `CapacitorHttp` 去 CORS（保留 AI SSE 流式输出）

### 3.1 核心痛点与技术陷阱
- **痛点**：Android WebView（origin `https://localhost`）直接 `fetch` 坚果云 WebDAV（`dav.jianguoyun.com`）或未配置 `Access-Control-Allow-Origin` 的自建 AI 网关时会被 CORS 拦截。
- **陷阱**：如果简单在 `capacitor.config.ts` 全局开启 `CapacitorHttp: { enabled: true }`，Capacitor 会把所有 `fetch` 改为原生整包缓冲，**彻底破坏主项目 Phase 7 的 AI SSE 流式响应（`response.body.getReader()`）**！

### 3.2 选择性兜底策略（`src/bridge/corsFetchBridge.ts`）
保持 `CapacitorHttp.enabled = false`，在 `android-bridge.js` 中对 `window.fetch` 做极薄、安全、可测试的包装：

1. **同源 / 本地请求直通**：对相对路径、`https://localhost`、`capacitor://`、`blob:`、`data:`、`file:` 一律零介入直接走原生 WebView `fetch`（不影响 PDF.js worker、本地静态资源与 `convertFileSrc` 文件流）。
2. **WebDAV 真实方法与预检兼容**：主项目 `src/core/sync/webdavProvider.ts` 实际使用 `OPTIONS`（带 `Authorization` 的连通性测试）、`GET` 与 `PUT`。对带 `Authorization` 的跨源 `OPTIONS`（以及 `PROPFIND`/`MKCOL`/`PROPPATCH`/`MOVE`/`COPY`）直接或失败后降级走 `CapacitorHttp.request(...)`。
3. **标准跨源请求（含 AI API / GitHub Gist / WebDAV GET & PUT）采用“原生优先 + CORS 失败自动降级”**：
   - 若请求为流式请求（如 Header 含 `Accept: text/event-stream` 或请求体含 `"stream":true`），优先走 WebView 原生 `fetch`：
     - 支持 CORS 的 AI 服务商（OpenAI、DeepSeek、OpenRouter 等）→ **100% 保留原生实时 SSE 流式打字机体验**；
     - 若 WebView `fetch` 抛出 CORS/网络 `TypeError` 且请求非中止（`!signal?.aborted`）→ 自动降级通过 `CapacitorHttp.request(...)` 重试，确保即使无 CORS 头的接口也能正常返回完整译文（完美契合主项目既有的流式失败降级体验）。
   - 普通跨源非流式请求（如 WebDAV `GET`/`PUT`/`DELETE`、在线词典、测试连接）：先试原生 `fetch`，若遭遇 CORS `TypeError` 且符合安全规则，则自动降级走 `CapacitorHttp.request(...)`（并缓存该 `origin` 为需要原生 HTTP 的主机，同一会话内后续 WebDAV 同步免去无谓的 CORS 预检报错）。
4. **标准 `Response` 构造与安全红线（严格继承主项目 Phase 10 同步安全约束）**：
   - 构造 `new Response(body, { status, headers })` 时，对 **无 Body 状态码（`101` / `204` / `205` / `304`）** 必须传入 `null`（避免 WebDAV `OPTIONS`/`PUT` 返回 `204 No Content` 时触发 `TypeError`）；
   - 仅允许 `https:`（及明确允许的本地调试局域网，遵循主项目既有校验）；
   - 严格尊重 `request.redirect === 'error'`（在 `CapacitorHttp` 选项中关闭自动跟随重定向 `disableRedirects: true` 并在收到 `3xx` 时抛出异常，防止凭证在跨源跳转中泄漏！）；
   - 正确传播 `AbortSignal` 取消语义，不在日志中输出 `Authorization` / API Key / Basic Auth 凭证。

> **范围说明**：依据用户聚焦“纯阅读文档”的诉求，明确**不实现**原生 TTS / 单词朗读桥接，保持原生壳极简。

---

## 4. 依赖增量与权限审查

- 新增 Capacitor 官方插件（全部安装在 `android-port/package.json`）：
  - `@capacitor/filesystem`
  - `@capacitor/share`
- Android 权限遵循最小化原则：
  - 无需申请敏感的 `READ_EXTERNAL_STORAGE` / `WRITE_EXTERNAL_STORAGE` / `MANAGE_EXTERNAL_STORAGE` 权限！（外部打开通过系统临时授权 `content://` URI，导出通过 `FileProvider` + 系统分享面板，完全符合 Android 11–15 Scoped Storage 规范。）

---

## 5. 自动化测试与真机验收清单

### 5.1 自动化单元测试（`cd android-port && npm test`）
- `tests/launch-queue-bridge.test.ts`：
  - 冷启动文件先到、`setConsumer` 后注册的缓存重放；
  - 热启动事件实时触发；
  - 恶意文件名清洗与缓存释放回调验证。
- `tests/share-bridge.test.ts`：
  - `canShare` 判断逻辑；
  - 大二进制 `Uint8Array` 分块转 Base64 正确性（无栈溢出）；
  - 分享取消转换为标准 `AbortError`；
  - 平板/键鼠模式 `<a href="blob:..." download>` 点击兜底路由至原生分享；
  - 导出前过期临时文件清理。
- `tests/cors-fetch-bridge.test.ts`：
  - 同源/blob/localhost 零介入直通；
  - 跨源带 `Authorization` 的 WebDAV `OPTIONS` 与 `PROPFIND`/`MKCOL` 正确走原生 HTTP；
  - `204 No Content` / `304` 无 Body 状态码构造 `Response(null, ...)` 不抛 `TypeError`；
  - CORS 正常的 SSE 请求保持原生 `ReadableStream`；
  - CORS 失败的请求自动降级 `CapacitorHttp`；
  - `redirect: 'error'` 在收到 `302` 时拒绝重定向并抛错（安全回归测试）；
  - `AbortSignal` 中止不触发错误重试。

### 5.2 真机手工验收场景
1. 在 Android 文件管理器 / 微信中点击任意 PDF → 选择「用 LexiPDF 打开」→ 冷启动与热启动均直接进入阅读界面且文件名正确。
2. 阅读并高亮批注后点击「导出带批注 PDF」/「导出 Markdown」/「导出备份」→ 弹出 Android 系统分享面板，可保存到本地或分享到第三方应用；点击取消不报错不闪退。
3. 配置坚果云 WebDAV 云同步并点击「测试连接 / 立即同步」→ 0 CORS 错误，同步成功。
4. 配置 AI 翻译并划词/段落翻译 → 正常实时 SSE 流式输出（无 CORS 头接口也能自动降级成功返回）。
5. 仓库根目录 `git status -s` 确认主项目 0 变更。
