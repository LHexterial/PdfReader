# Phase 10 实施计划（v0.4-b）：多端云同步（GitHub 私有 Gist + WebDAV）、删除墓碑与原生分享导出

## 1. 阶段目标

在 Phase 9 打通 Android / iOS 移动端阅读体验的基础上，Phase 10 解决**“电脑 ↔ Android ↔ iOS 跨设备数据流转与文件分享”**的最后一公里，同时严守 Local-First 隐私原则（零中心化自建服务器、AI API Key 默认不上传）：

1. **双后端跨端同步引擎（`SyncAdapter` 统一抽象）**：
   - **GitHub 私有 Gist 同步（推荐默认，免 CORS）**：只需填写带 `gist` 权限的 Personal Access Token（可自动创建或绑定已有私有 Gist），天然支持浏览器 HTTPS 跨域，iOS Safari、Android Chrome 与桌面浏览器均可 100% 稳定直连，零服务器费用；
   - **标准 WebDAV 同步**：支持填写 WebDAV 地址、用户名与密码/应用密码，适配开启 CORS 的 Nextcloud、Alist、自建 NAS 等私有云服务，并提供清晰的连接测试与 CORS 排障提示；
   - 通过 `src/platform/sync.ts` 抽象接口，未来接入 Capacitor 原生壳时可一键把 WebDAV HTTP 切换为原生插件请求以进一步突破任何 CORS 限制。
2. **智能双向合并与防复活删除墓碑（Tombstones）**：
   - 基于 Phase 5 既有 `.lexipdf.json` 快照格式演进为兼容的 `WorkspaceBackupV1` 同步负载（新增可选 `tombstones` 字段，完全向后兼容既有 v1 备份文件）；
   - 记录用户在各端删除的批注、生词、书签 ID 及删除时间戳（30 天自动清理过期墓碑），确保「在手机上删掉一条批注 → 同步 → 电脑端不会把它重新复活」；
   - 支持**一键立即同步（Sync Now）**以及可选**启动时自动同步（Auto-sync on launch）**，同步完成后即时刷新全部内存 Store（`Reader`、`Annotation`、`Bookmark`、`Vocab`、`Translation`），全程绝不触发 `PdfPage` Canvas 重绘。
3. **移动端原生分享导出（Web Share API）**：
   - 升级 `src/utils/download.ts`：在支持 `navigator.canShare({ files })` 的 Android / iOS 移动设备上，导出带标注 PDF、Markdown 笔记、Anki TSV / CSV 或 `.lexipdf.json` 备份时优先唤起系统原生分享面板（方便直接存到 iCloud 文件、发送微信、导入 Obsidian / Anki）；用户取消分享（`AbortError`）视为正常返回，不支持的桌面端或旧浏览器无缝回退原有 `<a download>`。

---

## 2. 核心模块与接口规格

### 2.1 同步配置与墓碑数据模型 (`src/types/sync.ts`、`src/types/backup.ts`)

1. **`src/types/sync.ts`**：
   ```ts
   export type SyncBackendKind = 'none' | 'github-gist' | 'webdav';

   export interface GitHubGistSyncConfig {
     token: string;
     gistId: string;
     filename: string; // 默认 'lexipdf-sync.json'
   }

   export interface WebDavSyncConfig {
     url: string; // 完整远程文件路径，如 https://dav.example/lexipdf-sync.json
     username: string;
     password: string;
   }

   export interface SyncSettings {
     backend: SyncBackendKind;
     autoSyncOnLaunch: boolean;
     githubGist: GitHubGistSyncConfig;
     webdav: WebDavSyncConfig;
     lastSyncedAt?: number;
     lastSyncSummary?: string;
   }

   export interface SyncTombstones {
     annotations: Record<string, number>; // id -> deletedAt
     vocab: Record<string, number>;       // normalized word -> deletedAt
     bookmarks: Record<string, number>;   // id -> deletedAt
   }

   export interface SyncResult {
     direction: 'pushed' | 'pulled' | 'merged';
     annotations: number;
     vocab: number;
     bookmarks: number;
     documents: number;
     syncedAt: number;
     createdRemoteId?: string;
   }
   ```
2. **向后兼容扩展 `WorkspaceBackupV1` (`src/types/backup.ts`)**：
   - `WorkspaceBackupV1.data` 新增可选字段 `tombstones?: SyncTombstones`；
   - 旧版无 `tombstones` 的 `.lexipdf.json` 文件照常无损解析导入。

### 2.2 删除墓碑持久化与防复活合并算法 (`src/core/storage/db.ts`、`src/core/storage/syncMerge.ts`)

1. **零破坏存储 (`src/core/storage/db.ts`)**：
   - 保持 `DB_VERSION = 3`，在既有 `settings` store 中新增两个键：
     - `'sync'`：存取 `SyncSettings`（本地专属，**绝不写入云端同步负载**，防止泄露 GitHub Token / WebDAV 密码）；
     - `'tombstones'`：存取 `SyncTombstones`；
   - 在 `annotationStorage.remove(id)`、`vocabStorage.remove(id)`、`bookmarkStorage.remove(id)` 时同步记录对应删除时间戳至 `'tombstones'`；当同 ID/同词再次被重新创建保存时，清除其旧墓碑记录；
   - 每次写入或同步前自动裁剪超过 **30 天（`TOMBSTONE_TTL_MS`）** 的过期墓碑，防止数据膨胀。
2. **确定性双向合并引擎 (`src/core/storage/syncMerge.ts`)**：
   - 纯函数 `mergeWorkspaceSnapshots(local: WorkspaceBackupV1, remote: WorkspaceBackupV1, now?: number): WorkspaceBackupV1`：
     - **墓碑合并**：同键取较新的 `deletedAt`，并裁剪超过 30 天的旧墓碑；
     - **记录合并（annotations / bookmarks 按 `id`，vocab 按 `normalized`）**：
       - 对比双端记录，保留 `updatedAt` 较大者；
       - 若某条记录在合并后墓碑中存在且 `tombstoneDeletedAt > record.updatedAt`，则判定该记录已删除并剔除；反之若记录在删除后又被重新编辑/收藏（`record.updatedAt >= tombstoneDeletedAt`），则保留记录并移除对应墓碑；
     - **文档进度合并**：按 `id` 保留较新的 `lastOpenedAt`（含 `lastPage`、`scale`），并取 `importedPdfAnnotIds` 并集；
     - **配置合并**：`readerPreferences` 取较新快照（按 `exportedAt`）；`translationSettings` 永远强制剥离 `ai.apiKey`（`includesApiKey: false`），恢复到本地时完整保留本机既有 `ai.apiKey`。

### 2.3 双同步后端适配器 (`src/core/sync/`)

1. **`src/core/sync/types.ts`**：
   - 定义 `RemoteSyncProvider` 接口：`testConnection(signal?)`、`pull(signal?)`、`push(snapshot, signal?)`；
   - 统一安全 URL 校验（仅允许 `https:` 与本地调试 `http://localhost` / `http://127.0.0.1`），防止误将凭据发往非加密公网地址。
2. **`src/core/sync/githubGistProvider.ts`**：
   - 调用 `https://api.github.com/gists`（`Authorization: Bearer <token>`、`Accept: application/vnd.github+json`）：
     - 若 `gistId` 为空：`push` 自动创建一条 `public: false`（强制私有！）的新 Gist，回传 `createdRemoteId` 并自动保存至本地 `SyncSettings.githubGist.gistId`；
     - 若 `gistId` 已存在：`pull` 读取对应文件（兼容大文件 `truncated === true` 时通过 `raw_url` 拉取完整内容，找不到文件返回 `null`）；`push` 通过 `PATCH /gists/{id}` 原子更新；
     - `testConnection` 验证 Token 有效性及目标 Gist（如有）可访问性，给出明确中英文错误诊断（401 Token 无效 / 404 Gist 不存在 / 403 缺少 `gist` 权限）。
3. **`src/core/sync/webdavProvider.ts`**：
   - 使用标准 WebDAV `GET` / `PUT` / `PROPFIND`（或 `OPTIONS` 测试连通性）+ HTTP Basic Auth（UTF-8 安全的 Base64 编码）：
     - `pull`：`GET` 读取 JSON，遇到 `404` 视为远端尚未初始化（返回 `null`）；
     - `push`：`PUT`（`Content-Type: application/json; charset=utf-8`）上传合并后的快照；
     - 捕获浏览器跨域网络错误（`TypeError: Failed to fetch`）时返回友好的 CORS 排障提示，并引导用户开启服务端 CORS 或改用免 CORS 的 GitHub 私有 Gist。
4. **`src/core/sync/syncEngine.ts`**：
   - `runWorkspaceSync(settings: SyncSettings, signal?: AbortSignal): Promise<SyncResult>`：
     - 完整闭环：`拉取远端快照 (pull)` → `读取本地快照 + 墓碑` → `mergeWorkspaceSnapshots` → `原子写回本地 IndexedDB（保留本地 API Key）` → `推送合并结果到远端 (push)` → `更新 lastSyncedAt`；
     - 防并发锁：同一时间仅允许一个同步任务执行，避免重复点击导致竞态。

### 2.4 移动端原生文件分享 (`src/utils/download.ts`)

- 新增 `shareOrDownloadFile(filename: string, content: BlobPart, mimeType: string): Promise<'shared' | 'downloaded' | 'cancelled'>`：
  - 在移动触控环境（`isTouchViewport()`）且 `navigator.canShare?.({ files: [file] }) === true` 时，优先调用 `navigator.share({ files: [file], title: filename })`；
  - 若用户主动取消系统分享面板（`error.name === 'AbortError'`），返回 `'cancelled'`（不弹错误警告）；
  - 若系统不支持文件分享或桌面端环境，自动走原有 `downloadFile` 流程返回 `'downloaded'`；
  - 接入导出带标注 PDF、导出 Markdown 笔记、导出生词本与导出 `.lexipdf.json` 快照。

### 2.5 UI 集成（延续克制顶栏，零多余图标）

1. **升级 `WorkspaceBackupModal.tsx` 为「备份与云同步」双标签弹窗（继续保持 `React.lazy` 懒加载）**：
   - 顶部简洁双段切换：**「云端同步 / Cloud Sync」** | **「本地快照 / Local Backup」**；
   - **云端同步标签页**：
     - 后端选择器：`关闭 / GitHub 私有 Gist（推荐） / WebDAV`；
     - 对应凭据输入框（Token / 密码均为 `type="password"`、`autoComplete="off"`）+ 「测试连接（Test connection）」按钮 + 明确状态反馈；
     - 开关「启动时自动同步（Auto-sync on launch）」；
     - 主按钮「立即同步（Sync now）」与上次同步时间/统计展示；
   - 顶栏与欢迎页同步入口复用现有 `<DatabaseBackup />` 按钮（当已配置云同步且同步中时可呈现轻柔加载指示），**不在顶栏新增图标**。
2. **启动自动同步 (`src/App.tsx`)**：
   - 应用初始化完成后，若 `syncSettings.backend !== 'none' && syncSettings.autoSyncOnLaunch`，静默触发一次后台 `runWorkspaceSync` 并在有新数据时刷新全部 Store，网络离线时静默忽略不打扰阅读。
3. **100% 中英双语（`src/i18n/`）**：
   - 所有云同步、连接测试、CORS 排障提示、删除同步与系统分享文案完整写入 `src/i18n/en.ts` 与 `src/i18n/zh-CN.ts`。

---

## 3. 验收标准

1. **类型检查与零警告构建**：
   - `npm run typecheck` 零错误；
   - `npm run build` 零错误且**主入口严格保持 `< 500 kB` 零 Vite 体积警告**（同步引擎与弹窗均按需分包）；
   - `src/i18n/en.ts` 与 `src/i18n/zh-CN.ts` 编译期 100% 键对齐。
2. **全量测试通过**：
   - Phase 1–9 全部既有测试继续全绿；
   - 新增 Phase 10 测试文件：
     - `tests/phase10SyncMerge.test.ts`：
       - 双向合并按 `updatedAt` 胜出；
       - **删除墓碑测试**：A 端删除批注/生词/书签后同步，B 端旧记录被正确删除不再复活；若随后重新编辑/收藏（`updatedAt >= deletedAt`），记录正确恢复且清除墓碑；超过 30 天过期墓碑自动裁剪；
       - 强制验证远端推送负载中绝不包含 `ai.apiKey` 与 `SyncSettings`（GitHub Token / WebDAV 密码）；
     - `tests/phase10SyncProviders.test.ts`：
       - GitHub Gist Provider：首次推送自动创建 `public: false` 私有 Gist、二次推送 `PATCH`、`truncated` 大文件拉取 `raw_url`、401/403/404 错误诊断；
       - WebDAV Provider：Basic Auth UTF-8 编码、404 视为空远端、`PUT` 推送、HTTPS 安全校验与 CORS `TypeError` 友好提示；
       - `runWorkspaceSync` 完整拉取 → 合并 → 本地写回 → 推送闭环与防并发锁；
     - `tests/phase10ShareAndUi.test.tsx`：
       - `shareOrDownloadFile` 在支持 `navigator.canShare` 的移动端调用 `navigator.share`、捕获 `AbortError` 静默取消、在桌面端回退 `<a download>`；
       - `WorkspaceBackupModal` 中配置 GitHub Gist / WebDAV、测试连接、点击「立即同步」后实时刷新本地批注/生词/书签且不重绘 `PdfPage` Canvas；中英文切换完整验证。
3. **版本与文档**：
   - 更新 `package.json` 版本号至 `0.4.0`（若 Phase 9 已前置则升至 `0.5.0` 或统一收口为 `0.4.0`），同步更新 `README.md` 中的多端同步配置指南（含 GitHub Gist Token 获取步骤）；
   - 全量代码与测试由 **Codex CLI** 实现，架构师完成最终代码审查与 `resolutions/10-phase10-resolution.md` 签收。
