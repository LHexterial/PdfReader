# Phase 7 实现思路与架构审查记录（v0.3）

## 1. 架构师设计思路与分工

Phase 7 严格遵循「架构师设计 + Codex CLI 全量代码实现 + 架构师审查验收」协作规范（参见 [00-architecture-decisions.md](file:///home/LXshow/Projects/PdfReader/resolutions/00-architecture-decisions.md)）：

1. **流式 AI 与兼容降级 (`src/core/translation/aiProvider.ts`)**：
   - 统一封装 `readSseDeltaStream` 与 `streamChatCompletion`，正确处理跨 chunk UTF-8 字节、无空行分隔的连续 SSE 记录、`application/json` 非流式回退，以及遇到不支持流式的服务商（HTTP `400/405/415/422/501`）自动重试 `stream: false`；
   - `translateWithAi` 在保留严格 JSON 输出契约的同时，增量解析 `summaryZh` 提供首字流式预览，并妥善剥离尾部未配对代理项。
2. **上下文精读追问与多模态安全渲染 (`StudyThread.tsx`, `StudyResult.tsx`, `AreaVisionCard.tsx`)**：
   - 通过纯 React 块切分渲染 Markdown 与 `$$...$$` / ```` ```latex ```` 代码块，完全避免 `dangerouslySetInnerHTML`，杜绝恶意 PDF 内容注入 XSS；
   - 支持 3 枚精读快捷芯片（语法拆解 / 语境解析 / 地道表达）与多轮追问对话，回复可一键复制或存为当前页批注。
3. **语义分段双语对照与离屏高精度裁剪 (`extractParagraphs.ts`, `cropAreaImage.ts`, `bilingualTranslation.ts`, `paragraphTranslation.ts`)**：
   - `extractPageParagraphs` 兼容多栏交替文本流、首行缩进与中英文噪声过滤，以 `WeakMap` 按 `pdfDoc` 缓存避免重复解析，按 `(docId, pageNumber, paragraphHash, targetLang, model)` 写入 `translationCache` 避免重复计费；
   - `cropPdfAreaToDataUrl` 使用单张离屏 `<canvas>` 通过变换矩阵直接裁剪目标区域（受 `maxEdge = 1600` 约束）并在 `finally` 中立即清零释放内存，彻底不污染可见 `PdfPage` Canvas。

---

## 2. Codex CLI 委派与架构师独立审查结论

- **委派模型**：`codex-cli 0.169.0`（`gpt-6.2-sol`, `model_reasoning_effort = "high"`, `sandbox = workspace-write`）
- **架构与安全审查（PASSED）**：
  - 状态边界清晰：流式预览、多轮追问、双语对照队列与视觉识别均收敛在外部 store（`useSyncExternalStore`），实测集成测试确认全流程不增加可见 `PdfPage` Canvas 重绘次数；
  - 备份互通完整：`src/core/storage/backup.ts` 已同步持久化与校验 `ai.visionModel` 和 `ai.streaming`，并继续保持 `apiKey` 默认脱敏；
  - 中英双语齐备：`src/i18n/en.ts` 与 `src/i18n/zh-CN.ts` 编译期 100% 键对齐，无硬编码英文遗漏；
- **首轮审查发现与二轮定向整改（已闭环）**：
  1. **React 同级重复 `key` 警告**：首轮审查在测试日志中发现 `TranslatePanel.tsx` 内同级 `<TranslationActions key={query} />` 与 `<StudyThread key={query} />` 共享相同 key，已交回 Codex CLI 改为 `actions:${query}` 与 `study:${query}`，复跑 `translationSelection.test.tsx` 零警告；
  2. **生产构建主包体积优化**：首轮主入口为 `510.65 kB`（触发 Vite `>500 kB` 提示），已交回 Codex CLI 将 `WorkspaceBackupModal`、`ShortcutsModal`、`TranslationSettingsModal` 改造为 `React.lazy` 按需分包，主入口降至 `494.97 kB`，实现零警告生产构建。
- **最终独立验证结果（ALL PASSED）**：
  - `npm run typecheck`：零错误通过
  - `npm run test`：**29 个测试文件、187 项单元测试与交互测试全部通过**（含原有 162 项 + Phase 7 新增 25 项，零 React 重复 key 警告）
  - `npm run build`：生产构建零错误、零体积警告通过，版本号已升至 `0.3.0`，`README.md` 与原生 PWA `dist/sw.js` 均已同步更新。
- **架构师签收结论**：Phase 7（v0.3）架构稳健、测试扎实、安全与交互闭环完整，**审查通过并予以最终签收**。
