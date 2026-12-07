# Phase 14 实施计划（v0.5-d）：阅读会话与节律、护眼提醒、触控翻页热区、自动滚动与触感反馈

## 1. 阶段目标

Phase 11–13 让“页面上”的阅读更沉浸，Phase 14 关注**“阅读的节奏”与“手上的感觉”**：给每一次阅读一个温和的开始与收尾，并让手机 / 平板上的翻页、调光、滚动像专用电子阅读器一样顺手。作为 v0.5 系列的收官阶段，本阶段同时完成版本收口。继续严守 Local-First 隐私原则（阅读统计只存本机）、零可见 `PdfPage` Canvas 重绘、主入口 `< 500 kB` 零 Vite 体积警告与 100% 中英双语界面标准：

1. **阅读节律**：
   - **阅读会话（Reading Session）**：自动识别一次阅读的开始、活跃时长与结束，记录页数、新增批注与收藏生词，**只存本机**；
   - **会话目标环**：可选的“今天读 20 分钟 / 10 页”目标，以页码胶囊上的细环呈现，达成时轻轻发光一次——**无连续打卡、无惩罚、无红点**；
   - **会话结束卡**：结束一次 ≥ 5 分钟的阅读时，浮现安静的小结（时长 · 页数 · 生词 · 高亮 + 本次第一条高亮摘录），可导出为分享图片；
   - **护眼提醒（20-20-20）**：连续阅读一段时间后，温和提示“看向 6 米外 20 秒”，默认关闭。
2. **触控沉浸**：
   - **翻页热区**：轻点屏幕左 / 右边缘翻屏或翻页，中间保持现有“切换沉浸控件”；
   - **边缘滑动调光**：沿屏幕右侧竖向滑动即可在应用内压暗页面，适合睡前阅读；
   - **自动滚动**：可调速的匀速滚动，触碰即暂停；
   - **触感反馈**：长按选词、书签、收藏生词、达成目标时轻微振动（支持的设备）。
3. **Android 原生配合**：音量键翻页、屏幕常亮与触感在 Capacitor 壳中的原生补齐，见 `android-port/plans/05-android-immersive-reading-bridge.md`（主项目仅暴露 `data-*` 属性契约，遵守 ADR-Android-00 零侵入边界）。

**实现与分工**：本阶段由贡献者手工编码实现，建议 §2.1–§2.3（节律）、§2.4（护眼）、§2.5–§2.6（触控）、§2.7（触感）分别提交 / PR；架构师负责审查并在 `resolutions/14-phase14-resolution.md` 签收。

**前置依赖**：Phase 11 §2.1（`ambience` 偏好、`motion.ts`）与 §2.5（`pace.ts`）；§2.2 原位预览长按与 §2.7 触感的联动依赖 Phase 13 §2.2（可后补）。

---

## 2. 核心模块与接口规格

### 2.1 阅读会话追踪 (`src/core/reading/session.ts`、`src/store/useReadingSessionStore.tsx`、`src/core/storage/db.ts`)

1. **数据模型 (`src/types/reading.ts`，并从 `src/types/index.ts` 导出)**：
   ```ts
   export interface ReadingSession {
     id: string;
     documentId: string;
     documentName: string;
     startedAt: number;
     endedAt: number;
     activeSeconds: number;
     pagesVisited: number;      // 去重页数
     annotationsCreated: number;
     wordsSaved: string[];      // normalized，最多记录 50 个
     firstHighlightText?: string; // 本次第一条高亮摘录，截断 240 字
   }

   export interface ReadingGoal {
     kind: 'off' | 'minutes' | 'pages';
     target: number; // minutes: 5–180；pages: 1–200
   }
   ```
2. **会话状态机 `src/core/reading/session.ts`（纯逻辑 + 注入时钟，便于测试）**：
   - **活跃判定**：阅读视图可见、页面 `visibilityState === 'visible'`、且最近 `90s` 内有滚动 / 指针 / 键盘 / 自动滚动活动；
   - **开始**：打开文档后首次活跃；**结束**：关闭文档、回到书桌、切换到其他文档 `> 5` 分钟、或连续 `15` 分钟不活跃（结束时间记为最后一次活跃时刻）；
   - 切换标签页在 `5` 分钟内切回视为同一会话；多窗口下以激活窗口的文档计；
   - 活跃时长 `< 60s` 的会话不保存。
3. **存储**：`settings` store 新键 `'readingSessions'`（环形保留最近 200 条）与 `'readingGoal'`；**仅本机**，不进入同步快照与默认备份（工作区备份弹窗中提供「包含阅读统计」可选勾选项，默认不勾选）。
4. **与既有模块联动**：订阅 `useAnnotationStore`（新建标注计数、记录第一条高亮文本）与 `useVocabStore`（收藏生词）；Phase 11 `pace.ts` 的页面停留样本由会话追踪器统一产出，避免两套计时逻辑。

### 2.2 会话目标环 (`src/components/layout/TopBar.tsx` 页码胶囊、`src/components/layout/MobileBottomBar.tsx`)

- 目标在 `AmbienceSettingsPanel` 的「阅读节律」分组中设置（默认 `off`）；
- 进度以页码胶囊外围 `1.5px` SVG 细环呈现（`stroke-dashoffset`，强调色 60% 透明度），**不新增顶栏图标**；移动端在底部栏页码处呈现同样细环；
- 目标按**自然日**累计（本机时区，跨多个会话累加）；达成时细环以 `--motion-slow` 发光一次并触发 `haptic('success')`，随后细环变为实线静止，当天不再提示；
- 不记录、不展示连续天数，不在未达成时做任何提醒。

### 2.3 会话结束卡 (`src/components/reading/SessionEndCard.tsx`、`src/core/reading/sessionImage.ts`)

1. **触发**：会话结束且 `activeSeconds ≥ 300` 时，在书桌（关闭文档后）或阅读区底部居中浮现（因空闲结束的会话在读者回来后的第一次操作时显示）；用户可在设置中关闭。
2. **内容**：文档名 · 日期；`41 分钟 · 23 页 · 6 个生词 · 3 处高亮`；本次第一条高亮摘录（Newsreader 衬线斜体）；收藏的前 5 个生词胶囊（点击跳转生词本）；若开启目标，显示今日目标进度。
3. **操作**：「完成」关闭；「保存为图片」调用 `sessionImage.ts`：
   ```ts
   export async function renderSessionImage(session: ReadingSession, options: { theme: ReadingTheme; locale: ResolvedLocale }): Promise<Blob>; // 1080 × 1350 PNG
   ```
   - 使用 `OffscreenCanvas`（回退 `<canvas>`）按当前主题配色绘制，字体等待 `document.fonts.load` 就绪后再绘制，避免回退字体；
   - 通过既有 `shareOrDownloadFile`（`src/utils/download.ts`）在移动端唤起系统分享，桌面端下载；
   - 图片中**不包含**任何 AI 设置、同步信息或文档以外的个人数据；摘录超长时截断。
4. 卡片与图片渲染模块均懒加载。

### 2.4 护眼提醒 20-20-20 (`src/components/reading/EyeRestCard.tsx`)

- 设置：关闭（默认）/ 每 20 / 30 / 45 分钟连续活跃阅读后提醒；
- 提醒时阅读区以 `--motion-slow` 轻微压暗（`opacity 0.85`），底部浮现卡片「看向 6 米外，放松 20 秒」+ 20 秒倒计时细环；倒计时结束卡片自动淡出、压暗恢复；
- 任何滚动 / 按键 / 点击立即关闭；提供「10 分钟后提醒」；
- 只计算**连续活跃**时间：不活跃超过 `5` 分钟后计时清零；会话目标达成或结束卡显示时不叠加提醒；
- `role="status"` 读屏播报，不抢夺焦点。

### 2.5 触控翻页热区与边缘调光 (`src/components/viewer/useTouchGestures.ts`、`src/components/viewer/TouchDimmer.tsx`)

1. **翻页热区**：
   - 偏好 `AmbiencePreferences.tapZones?: 'off' | 'screen' | 'page'`（默认 `off`，首次在移动端打开文档时显示一次性引导提示「轻点左右边缘即可翻页，可在阅读氛围中开启」）；
   - 单击位于视口左 / 右各 `22%` 宽度内：`screen` 模式滚动一屏（视口高度 − `10%` 重叠，使用平滑滚动，减少动效时瞬时）；`page` 模式翻到上 / 下一页并对齐页首（`fit-page` 下推荐）；
   - 与既有手势的优先级：链接命中 > 标注 / 便签命中 > 选区存在时（单击仅清除选区）> 热区翻页 > 中部切换沉浸控件；单击判定复用现有双击缩放的等待窗口，避免双击缩放误触翻页；
   - 文档首页向前 / 末页向后时页面轻微弹性位移（`6px`）+ `haptic('light')`，提示已到边界。
2. **边缘调光**：
   - 起点位于视口右缘内侧 `28–64px` 区间（避开 Android 系统返回手势的边缘区域与 iOS 侧滑），且前 `120ms` 内满足 `|dy| > 2|dx|` 的竖向滑动判定为调光；
   - `TouchDimmer` 为整个阅读区之上的黑色遮罩，`α ∈ [0, 0.6]`，上滑变亮、下滑变暗；滑动时居中显示亮度百分比 HUD，松手 `800ms` 后淡出；
   - 调光值存于 `localStorage`（**设备本地**，不同步），重新打开应用时恢复；暗色主题下同样有效；
   - 本阶段在所有平台均为遮罩实现；Android 壳内改用系统窗口亮度列为后续可选项（见 Android 计划 §2.8）。

### 2.6 自动滚动 (`src/components/viewer/useAutoScroll.ts`、`src/components/viewer/AutoScrollControl.tsx`)

- `useAutoScroll(scrollEl, { speed })`：`requestAnimationFrame` 驱动，以亚像素累加实现 `10–240 px/s` 的匀速滚动，帧间隔异常（后台、卡顿 > 100ms）时不补偿跳跃；
- 与渲染管线协作：每帧调用 `scrollActivity.ts` 的 `markPaneScrolling(paneId)` 报告持续滚动，使预热按滚动方向提前准备后续页面；与 `smoothWheel.ts` 互斥（自动滚动期间滚轮直接暂停自动滚动）；
- 暂停条件：触摸、滚轮、键盘翻页、文本选择开始、任何浮层 / 弹窗打开、页面隐藏；暂停后轻点控制胶囊或 `Space` 恢复；`Esc` 直接停止并收起控制胶囊（Android 返回键经桥接派发 `Escape` 时同样生效）；到达文档末尾自动停止；
- 控制：快捷键 `Shift + A` 开关；开启后右下角浮现极简胶囊（播放 / 暂停 + 速度滑杆，以“约 N 行/分钟”显示），3s 无操作收起为小圆点；移动端可从底部栏「更多」进入；
- 速度按设备记忆（`localStorage`）。

### 2.7 触感反馈 (`src/utils/haptics.ts`)

- ```ts
  export type HapticKind = 'light' | 'selection' | 'success';
  export function haptic(kind: HapticKind): void;
  ```
  - 模式：`light = 8ms`、`selection = 12ms`、`success = [10, 60, 18]`；
  - 仅在 `AmbiencePreferences.haptics !== false`（默认开启）、`navigator.vibrate` 存在且为触控设备时调用；节流：同类 `150ms` 内只触发一次；
  - iOS Safari 无 Vibration API，静默不生效（无需特殊处理）；Android Capacitor 壳内由原生桥接以系统触感引擎替代（更细腻）。
- 接入点：长按开始选词 / 弹出底部抽屉（`selection`）、书签切换（`light`）、收藏生词（`light`）、原位预览长按触发（`selection`，Phase 13）、目标达成（`success`）、文档边界弹性（`light`）。

### 2.8 Android 原生配合契约（主项目侧）

为遵守 `android-port/resolutions/00-boundary-rules.md` 的零侵入边界，主项目仅新增以下**只读 DOM 契约**，供 `android-port` 桥接脚本读取：

- `.app-shell[data-reader-open="true|false"]`：当前是否处于阅读视图；
- `.app-shell[data-volume-keys="off|screen|page"]`：音量键翻页偏好（`AmbiencePreferences.volumeKeys`，仅在 Android 壳中于设置面板显示该选项——通过检测 `html.lexipdf-android` 类名）；
- `.app-shell[data-auto-scroll="on|off"]`：自动滚动状态（返回键优先停止自动滚动）；
- 浮层根元素统一类名：`.peek-card`、`.session-end-card`、`.eye-rest-card`、`.auto-scroll-control`（返回键逐层关闭）。

### 2.9 i18n 与快捷键

- 所有新增文案 100% 写入 `src/i18n/en.ts` 与 `src/i18n/zh-CN.ts`（`session.*`、`goal.*`、`eyeRest.*`、`touch.*`、`autoScroll.*`），会话结束卡中的数字使用 `Intl.NumberFormat` 与本地化复数规则；
- 新增快捷键 `Shift + A`（自动滚动）；自动滚动激活时 `Space` 用于暂停 / 恢复（非激活时保持浏览器默认翻屏行为）；同步更新 `ShortcutsModal`、`README.md` 与 `tests/shortcuts.test.tsx`。

---

## 3. 验收标准

1. **类型检查与零警告构建**：
   - `npm run typecheck` 零错误；
   - `npm run build` 零错误，**主入口严格保持 `< 500 kB` 零 Vite 体积警告**：`SessionEndCard`、`sessionImage`、`EyeRestCard`、`AutoScrollControl` 均为懒加载分包；
   - `src/i18n/en.ts` 与 `src/i18n/zh-CN.ts` 编译期 100% 键对齐。
2. **全量测试通过**：
   - 既有全部测试（含 Phase 11–13）继续全绿；
   - 新增 Phase 14 测试文件：
     - `tests/phase14ReadingSession.test.ts`：注入时钟验证会话开始 / 15 分钟空闲结束 / 5 分钟内切回合并 / `< 60s` 丢弃；活跃判定；环形保留 200 条；按自然日累计目标（跨午夜）；阅读统计默认不进入同步快照与备份；
     - `tests/phase14RhythmUi.test.tsx`：目标环进度与达成时仅提示一次；结束卡在 `≥ 300s` 时出现并展示摘录与生词；`renderSessionImage` 输出 1080×1350 且调用 `shareOrDownloadFile`；护眼提醒的连续活跃计时、任意输入关闭与稍后提醒；
     - `tests/phase14TouchAndAutoScroll.test.tsx`：热区命中优先级（链接 > 标注 > 选区 > 热区 > 中部）；双击缩放不误触翻页；边界弹性；边缘调光的起点区间与竖向判定、本地持久化；自动滚动的亚像素累加、各暂停条件与末尾停止、`Shift + A` / `Space`；`haptic` 节流与不支持时静默；`data-reader-open` / `data-volume-keys` / `data-auto-scroll` 契约属性正确输出；
   - 断言自动滚动与热区翻页期间可见页仅按正常滚动预热渲染，**不发生额外重绘**。
3. **体验验收（人工）**：
   - 在 Android Chrome、iOS Safari（主屏 Web App）与 Android Capacitor 壳上分别验证热区翻页、边缘调光不与系统返回手势冲突；
   - 自动滚动 `30 px/s` 连续 10 分钟无抖动、无累计漂移；
   - 结束卡图片在三套主题与中英文下排版正确，摘录不溢出。
4. **版本收口与文档**：
   - `package.json` 版本号升至 **`0.5.0`**，并与 `android-port/package.json` 及 Android `versionName` 对齐（Android 侧随 `android-port` 计划 05 一并发布）；
   - `README.md` 新增「v0.5 沉浸式阅读」完整小节（汇总 Phase 11–14），更新快捷键列表与“数据仅存本机”的隐私说明（阅读统计、阅读速度、注音曝光、调光值）；
   - 架构师完成代码审查并出具 `resolutions/14-phase14-resolution.md` 签收，同时对 v0.5 系列做整体回归复验。
