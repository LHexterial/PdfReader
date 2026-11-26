# Phase 2 实现思路与审查记录

## 1. 架构师实现思路

Phase 2 的核心挑战在于**“既要毫秒级无打扰响应，又要同时兼顾查单词与翻长句的准确度”**：

1. **避免重渲染污染 PDF 画布**：
   - 划词翻译的状态变化非常频繁（每次 `mouseup`、加载中、异步补全、AI 流式/结构化返回）。
   - 方案：将翻译与选区状态独立在 `useTranslationStore.tsx`（挂载在 `ReaderProvider` 之内、或与 `ReaderProvider` 并列），确保打开/更新翻译浮窗绝对不会触发 `PdfPage` Canvas 重绘或 `PdfViewer` 滚动重算！
2. **PDF 选区坐标与 Phase 3 一次性打通**：
   - 在 `src/utils/selection.ts` 中捕获选区 `Range.getClientRects()` 时，顺带基于所属 `.pdf-page` 的 `getBoundingClientRect()` 归一化为 `[0, 1]` 页面坐标 `normalizedRects`（并在旋转页面时反算回页面未旋转逻辑空间或保存规范坐标），这样 Phase 3 做高亮、下划线、区域批注和行内注音时直接复用，零重复造轮子。
3. **离线秒出 + 在线/AI 渐进增强（Progressive Enhancement）**：
   - 用户双击一个英文单词时，如果每次都要等 800ms 网络请求才出框，阅读流会被彻底打断。
   - 方案：Router 先同步查 L0 离线词库（含词形还原），有命中立刻展示中文主释义与音标，后台静默用 L1 Free Dictionary 补全真实音频与扩展英英释义；若用户开启或点击了 L2 AI 上下文翻译，则携带自动提取的完整上下文句子请求大模型，给出语境精准译法。
4. **审美克制**：
   - 浮窗不做成杂乱的多层嵌套卡片，而是顶部单行轻操作条 + 下方紧凑清晰的词典排版；来源徽标用低饱和胶囊标签，不抢主释义视觉重心。

---

## 2. Codex CLI 委派与审查记录

- **委派模型**：`gpt-6.2-sol`（`model_reasoning_effort = "high"`）
- **状态**：待执行并审查。
