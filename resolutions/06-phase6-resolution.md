# Phase 6 实现思路与验收记录（v0.2-b）

## 1. 核心实现思路

Phase 6 在严格保持 LexiPDF 极简暖纸编辑美学的前提下，补齐长文精读导航、多文档并行与离线 PWA 能力：

1. **PDF 链接层、跳转历史与自定义书签 (`src/core/pdf/links.ts`, `LinkLayer.tsx`, `navigationHistory.ts`, `useBookmarkStore.tsx`)**：
   - 复用 `outline.ts` 中的 `resolveDestination`，解析页面内 `/Link` 注释的命名/显式内部目标及经过协议白名单校验（仅允许 `http:` / `https:` / `mailto:`，拦截 `javascript:` / `data:` / `file:`）的外部链接；`LinkLayer` 在非 `'select'` 工具下自动禁响应，绝不干扰框选与落点批注；
   - 引入纯函数 `NavigationHistory`（上限 50 步，支持前进/后退与分支截断），仅在显式导航跳转时入栈，不污染普通滚轮浏览，配合顶栏前进/后退按钮与 `Alt + ← / →` 快捷键；
   - IndexedDB 零破坏升级至 v3 新增 `bookmarks` store（兼容 v1 → v2 → v3 迁移并接通 Phase 5 备份快照）；顶栏与左侧 `Bookmarks` 标签支持一键收藏当前页（快捷键 `B`）、内联重命名与按页码排序。
2. **智能显隐多标签页与 LRU 内存治理 (`src/store/readerState.ts`, `useReaderStore.tsx`, `DocumentTabs.tsx`)**：
   - 单文档打开时隐藏文档标签条，保留 `48px` 单行极简顶栏；打开 ≥ 2 份文档自动展开 `32px` 横向可滚动标签条（支持中键关闭、`Alt + 1..9` 切换、同 SHA-256 文档去重聚焦）；
   - 每个标签独立维护页码、缩放、搜索状态与跳转历史栈；通过 `MAX_ACTIVE_PDF_RUNTIMES = 3` 的 LRU 策略自动回收久未使用的后台可缓存 PDF 实例，切回时从 IndexedDB 缓存无感重载恢复。
3. **零外部插件原生 PWA 与 OS 文件关联 (`vite.config.ts`, `public/manifest.webmanifest`, `src/platform/pwa.ts`)**：
   - 在 `vite.config.ts` 内置 `lexipdfPwaPlugin()`，于 `closeBundle` 阶段自动扫描 `dist/` 产物并生成带内容哈希的 `dist/sw.js`（100% 兼容 Vite 8 与 `base: './'`），核心壳预缓存、HTML 导航 Network-First 降级缓存、跨域翻译/AI API 请求完全透传不缓存；
   - 前端在生产模式注册 `./sw.js`，监听 `waiting` 状态展示轻量「发现新版本，立即刷新」提示条；接入 `file_handlers` 与 `window.launchQueue`，安装为桌面 PWA 后可直接通过系统打开本地 `.pdf`。

---

## 2. 验收结论（ALL PASSED）

- `npm run typecheck`：零错误通过
- `npm run test`：新增 `phase6Navigation.test.ts`、`phase6Tabs.test.tsx`、`phase6Pwa.test.ts` 全部通过（全量 **26 个测试文件 / 162 项单元测试与交互测试全绿**）
- `npm run build`：生产构建 526ms 零错误通过，`dist/sw.js`、`dist/manifest.webmanifest` 与 `dist/icons/icon-{192,512}.png` 产物完整就绪。
