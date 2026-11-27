# Phase 10 实现思路与架构安全审查记录（v0.4-b）

## 1. 架构师设计思路与分工

Phase 10 同样由 **Codex CLI** 全量编码实现，架构师负责方案规范、安全与代码审查以及独立复验，完成 **“电脑 ↔ Android ↔ iOS 跨设备双向同步与原生文件分享”** 闭环：

1. **防复活双向合并与 30 天墓碑 (`src/core/storage/tombstones.ts`, `syncMerge.ts`, `db.ts`)**：
   - 保持 IndexedDB `DB_VERSION = 3` 零破坏，在既有 `settings` store 新增 `'sync'`（仅存本机绝不上传）与 `'tombstones'`（30 天 TTL 自动裁剪）；
   - `mergeWorkspaceSnapshots` 基于 `stableJson` 确定性平局裁决 + `updatedAt` 胜出 + 墓碑剔除已删批注/生词/书签，若删除后被重新编辑或收藏（`updatedAt >= deletedAt`）则恢复记录并清除旧墓碑；
   - `serializeSyncSnapshot` 严格通过白名单重新构建信封并剥离 `ai.apiKey`，从根源杜绝 AI API Key、GitHub Token 或 WebDAV 密码外泄。
2. **双同步后端与安全护栏 (`src/core/sync/`, `src/platform/sync.ts`)**：
   - **GitHub 私有 Gist Provider (`githubGistProvider.ts`)**：强制 `public: false` 创建私有 Gist，明确拒绝向公开 Gist 拉取或推送；大文件 `truncated` 拉取严格校验 `https://gist.githubusercontent.com` 源且不附带 Token；清晰诊断 `401 / 403 / 404` 及缺少 `gist` scope；
   - **WebDAV Provider (`webdavProvider.ts`)**：强制 HTTPS（本地仅放行 `localhost` / `127.0.0.1`），UTF-8 安全 Basic Auth 编码，404 视为空远端，捕获浏览器 CORS `TypeError` 给出友好排障提示；
   - **跨标签并发锁 (`syncEngine.ts`)**：结合内存锁与 `navigator.locks` Web Lock 防止多标签并发同步竞态，并校验配置快照防覆盖用户中途修改的同步设置；
   - 同步网络调用收口于 `src/platform/sync.ts`，为后续 Capacitor 原生 HTTP 桥接预留无缝替换点。
3. **移动端原生分享 (`src/utils/download.ts`)**：
   - `shareOrDownloadFile` 在触控端优先调用 `navigator.share({ files })` 唤起 Android/iOS 系统分享面板，`AbortError` 静默取消，若 PDF 准备耗时导致瞬时激活过期（`NotAllowedError` / `SecurityError`）或桌面端则无缝回退 `downloadFile`。

---

## 2. Codex CLI 委派与架构师独立审查结论

- **委派模型**：`codex-cli 0.169.0`（`gpt-6.2-sol`, `model_reasoning_effort = "high"`, `sandbox = workspace-write`）
- **安全与架构审查（PASSED）**：
  - 全仓扫描确认零 `dangerouslySetInnerHTML`，零新增裸调 `crypto.randomUUID()`；
  - 严格验证 GitHub Gist 公开库拒绝机制、Token 仅发往 `api.github.com`、远端快照强制剥离 `ai.apiKey` 且不包含 `SyncSettings`；
  - 集成测试确认启动自动同步与手动同步刷新全部 5 个 Store 且**不触发可见 `PdfPage` Canvas 重绘**；
  - `WorkspaceBackupModal` 与 `syncEngine` 均按需分包懒加载，主入口进一步优化至 **`292.18 kB`**。
- **独立验证结果（ALL PASSED）**：
  - `npm run typecheck`：零错误通过
  - `npm run test`：**34 个测试文件、241 项测试全部通过**（含原有 210 项 + Phase 10 新增 31 项，零 React 警告）
  - `npm run build`：生产构建 512ms 零错误、零 Vite 体积警告，版本号升至 **`0.4.0`**，[README.md](file:///home/LXshow/Projects/PdfReader/README.md) 已同步多端云同步配置指南。
- **架构师最终签收**：Phase 9 & Phase 10（v0.4 Android/iOS 多端与跨设备同步）全部目标高质量达成，**审查通过并予以签收**。
