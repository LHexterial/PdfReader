# Phase 12 实施计划（v0.5-b）：阅读台灯、阅读标尺、晚间暖色、纸张质感与环境声景

## 1. 阶段目标

在 Phase 11 建立的动效基础设施与 `ambience` 偏好分组之上，Phase 12 聚焦**“让页面像一个可以久待的地方”**：为深度阅读提供可选的专注氛围层。所有能力均为**纯叠加层 / CSS / Web Audio 实现**，绝不修改 PDF 光栅化管线、绝不触发 `PdfPage` Canvas 重绘，默认全部关闭（专注模式可一键联动开启），继续严守 Warm Editorial Studio 克制审美、主入口 `< 500 kB` 零 Vite 体积警告与 100% 中英双语界面标准：

1. **视线引导**：
   - **阅读台灯（Reading Lamp）**：柔和压暗视口内除“当前段落”外的全部内容，如同台灯只照亮正在读的那一段；当前段落随滚动或指针平滑移动；
   - **阅读标尺（Reading Ruler）**：一条半透明横向光带跟随指针（触屏为可拖动），帮助在密排双栏论文中不串行。
2. **环境与材质**：
   - **晚间暖色（Evening Warmth）**：日落后纸张色温在数分钟内渐进变暖，清晨渐进恢复，仅作用于阅读区；
   - **纸张质感与景深**：Light / Sepia 主题下页面叠加极淡的纸纤维纹理，当前阅读页获得略微抬升的投影。
3. **声景**：
   - **环境声景（Soundscape）**：雨声、壁炉、棕噪声三种可选背景声，由 Web Audio API **实时合成**（零音频素材、零版权风险、零主包体积），淡入淡出、空闲与后台自动暂停。
4. **渐隐注音（Fading Gloss）**：
   - 已收藏生词的页内注音（`G`）随“看见但未再查询”的次数逐渐变淡直至隐去，重新查询即恢复——无需测验即可感知掌握进度。
5. **专注模式联动**：
   - 进入专注模式（`Shift + F`）时可按用户预设自动开启台灯 / 声景，退出时恢复原状态。

**实现与分工**：本阶段由贡献者手工编码实现，建议 §2.1–§2.6 各自独立提交 / PR（§2.1 阅读线几何须先于台灯与标尺合入）；架构师负责审查并在 `resolutions/12-phase12-resolution.md` 签收。

**前置依赖**：Phase 11 §2.1（`AmbiencePreferences`、`motion.ts`、`data-motion` / `data-delights`）。

---

## 2. 核心模块与接口规格

### 2.1 氛围偏好扩展与阅读线几何 (`src/types/pdf.ts`、`src/store/readerState.ts`、`src/components/viewer/geometry.ts`)

1. **`AmbiencePreferences` 增量字段**（全部可选，`resolveAmbience` 逐项回落默认）：
   ```ts
   export type LampMode = 'off' | 'follow-scroll' | 'follow-pointer';
   export type WarmthSchedule = 'off' | 'evening' | 'always';
   export type SoundscapeKind = 'off' | 'rain' | 'fireplace' | 'brown-noise';

   export interface AmbiencePreferences {
     // …Phase 11 字段
     lamp?: { mode: LampMode; dim: number /* 0.25–0.7，默认 0.45 */ };
     ruler?: { enabled: boolean; lines: 1 | 2 | 3; tint: 'neutral' | 'accent' | 'amber' };
     warmth?: { schedule: WarmthSchedule; strength: number /* 0–1，默认 0.5 */; startMinutes: number /* 默认 19:00 = 1140 */; endMinutes: number /* 默认 07:00 = 420 */ };
     paperTexture?: boolean;
     soundscape?: { kind: SoundscapeKind; volume: number /* 0–1，默认 0.35 */ };
     fadingGloss?: boolean;
     /** 进入专注模式时自动开启的项目。 */
     focusPreset?: { lamp: boolean; soundscape: boolean };
   }
   ```
   - 声景**不随启动自动播放**（浏览器自动播放策略 + 避免惊扰），仅记住上次选择的声音种类与音量。
2. **阅读线常量**：`geometry.ts` 导出 `READING_LINE_RATIO = 0.38`（与 Phase 11 续读锚点共用）及 `readingLineY(scrollEl: HTMLElement): number`。
3. **设置入口**：新增懒加载 `src/components/layout/AmbienceSettingsPanel.tsx`（由 Phase 11 主题菜单「阅读氛围 → 更多…」打开），分组：视线引导 / 环境与材质 / 声景 / 注音 / 专注模式联动。

### 2.2 阅读台灯 (`src/components/viewer/ReadingLampLayer.tsx`、`src/core/pdf/paragraphCache.ts`)

1. **段落数据复用 (`src/core/pdf/paragraphCache.ts`)**：
   - 将 `src/store/bilingualTranslation.ts` 中按需调用 `extractPageParagraphs` 的逻辑提炼为共享的按 `docInstance + pageNumber` 键控 LRU 缓存（上限 24 页），双语对照面板与台灯共用，避免重复解析文本层；
   - 提取在 `requestIdleCallback`（回退 `setTimeout`）中进行，并在 `scrollActivity.ts` 的 `isAnyPaneScrolling()` / `isAnyPaneZooming()` 为真时推迟执行。
2. **焦点段落判定**：
   - `follow-scroll`：取视口阅读线（`READING_LINE_RATIO`）所在或最近的段落；滚动停止 `120ms` 后才切换目标，滚动进行中台灯随页面整体移动而不重新计算，避免抖动；
   - `follow-pointer`（仅桌面精确指针）：取指针所在段落，指针离开页面区域时保持上一个段落；
   - 双栏版面以段落 `rect` 的水平区间区分栏位，只照亮当前栏内的段落；
   - 无文本层的扫描页：回退为以阅读线为中心、高度为视口 `22%` 的横向光带。
3. **渲染**：
   - 每个窗口一个 `ReadingLampLayer`，位于页面容器坐标系内，单一绝对定位元素 + `box-shadow: 0 0 0 200vmax rgb(var(--lamp-shade) / var(--lamp-dim))` 实现“挖孔”遮罩，圆角 `6px`，边缘 `24px` 柔和羽化（`filter: blur` 作用于伪元素）；
   - 目标切换时 `top / left / width / height` 以 `--motion-base` 过渡；`pointer-events: none`，不影响选词、标注与链接点击；
   - 多窗口下仅激活窗口显示台灯，非激活窗口整体以 `dim × 0.5` 压暗，强化分屏焦点；
   - 选区气泡、标注气泡、翻译面板出现时台灯暂时退至 `dim × 0.4`，避免与浮层争夺注意力。
4. **快捷键**：`L` 切换台灯（`off ↔ 上次使用的模式`）；在 `src/utils/shortcuts.ts` 注册 `toggle-lamp` 命令并更新快捷键速查弹窗与 `README.md`。

### 2.3 阅读标尺 (`src/components/viewer/ReadingRuler.tsx`)

- 标尺高度 = 当前页文本行高中位数 × `lines`（行高由 `paragraphCache` 提供的文本项高度估算；无数据时回退 `1.6em × lines`）；
- 桌面：跟随指针纵向位置，`transform: translateY()` + `requestAnimationFrame` 节流，零布局抖动；
- 触屏：标尺固定于阅读线，右侧带 `28px` 拖动把手，可拖动调整位置；滚动时随视口保持在同一屏幕位置；
- 色调：中性灰 / 强调色 / 琥珀，透明度 `0.10–0.16`，上下边缘各有一条 `1px` 细线；`mix-blend-mode: multiply`（暗色主题为 `screen`）；
- 快捷键：`Shift + L` 切换标尺；与台灯可同时开启（标尺位于台灯照亮区域内时自动降低透明度）。

### 2.4 晚间暖色 (`src/core/ambience/warmth.ts`、`src/App.tsx`、`src/styles/app.css`)

1. **纯函数调度 `src/core/ambience/warmth.ts`**：
   ```ts
   export function warmthAt(date: Date, settings: NonNullable<AmbiencePreferences['warmth']>): number; // 0–1
   ```
   - `evening`：在 `startMinutes` 前后 `60` 分钟线性渐入，在 `endMinutes` 前后 `60` 分钟线性渐出，正确处理跨午夜区间；`always` 恒为 `strength`；`off` 恒为 `0`；
   - **不使用地理定位计算日落**（隐私优先），时间段由用户在设置面板中调整。
2. **应用方式**：
   - `App.tsx` 每 `60s` 计算一次并写入 `.app-shell` 的 CSS 变量 `--paper-warmth`，变量本身以 `transition: 60s linear` 过渡，用户全程无感；
   - 阅读区页面上方叠加 `.page-warmth` 层（琥珀色 `#ff9f43`，透明度 `--paper-warmth × 0.22`，`mix-blend-mode: multiply`），层级位于 Canvas 之上、文本层 / 标注层之下，**标注颜色基本保持可辨**；
   - Dark 主题下强度减半并改用 `soft-light`；导出 PDF、区域 AI 识别裁剪（`cropAreaImage.ts`）与缩略图均不受影响（纯 CSS 层）。

### 2.5 纸张质感与景深 (`src/styles/app.css`、`src/components/viewer/PdfPage.tsx`)

- 纸纹：内联 SVG `feTurbulence`（`baseFrequency 0.8`、`numOctaves 2`）生成的 `data:` URI 平铺纹理，作为页面叠加伪元素背景，`opacity 0.035`（Sepia `0.05`），`mix-blend-mode: multiply`；Dark 主题与 `compactTouchUi` 低渲染预算设备默认不启用；
- 景深：当前页（阅读线所在页）的页面投影由 `0 1px 3px` 过渡到 `0 6px 24px`（透明度极低），其余页保持原投影；切换以 `--motion-slow` 过渡；
- 两者均为静态 CSS，不引入逐帧计算；在 Chrome Performance 中验证滚动期间无新增重绘区域（Paint flashing）。

### 2.6 环境声景 (`src/core/ambience/soundscape.ts`、`src/components/layout/SoundscapeControl.tsx`)

1. **懒加载合成引擎 `src/core/ambience/soundscape.ts`**（仅在用户首次开启时 `import()`）：
   ```ts
   export interface SoundscapeHandle {
     play(kind: Exclude<SoundscapeKind, 'off'>): Promise<void>; // 需在用户手势内首次调用
     setVolume(volume: number): void;
     pause(fadeMs?: number): void;
     resume(): void;
     dispose(): void;
   }
   export function createSoundscape(context?: AudioContext): SoundscapeHandle;
   ```
   - **棕噪声**：启动时生成 `4s` 立体声随机游走缓冲，循环播放并做首尾 `50ms` 交叉淡化，消除接缝；
   - **雨声**：粉噪声 → 带通滤波（`800–4000Hz`，缓慢 LFO 调制）作为雨幕底噪 + 随机间隔（`20–120ms`）的极短高频脉冲作为雨滴；
   - **壁炉**：棕噪声 → 低通（`400Hz`）作为火焰低鸣 + 泊松分布的短促宽频“噼啪”脉冲（随机音量与声像）；
   - 所有声音经同一主增益节点，播放/暂停/切换使用 `1.5s` 指数淡入淡出，绝不硬切。
2. **生命周期**：
   - `visibilitychange` 隐藏时 `1s` 淡出暂停，返回时淡入恢复；`5` 分钟无阅读活动自动淡出暂停，恢复操作后显示「继续播放」小胶囊而非自动恢复；
   - 接入 `navigator.mediaSession`（标题「LexiPDF · 雨声」），手机锁屏/通知栏可暂停；
   - 关闭文档回到书桌时淡出停止。
3. **UI**：沉浸/专注模式下右下角出现极简声景胶囊（种类图标 + 音量滑杆，3s 无操作自动收起为一个小圆点），非专注模式下仅在 `AmbienceSettingsPanel` 中控制，**不在顶栏新增图标**。

### 2.7 渐隐注音 (`src/components/viewer/GlossLayer.tsx`、`src/core/vocab/glossExposure.ts`)

- 新增纯函数模块 `src/core/vocab/glossExposure.ts`：
  ```ts
  export interface GlossExposure { count: number; lastCountedDay: string /* YYYY-MM-DD */ }
  export function recordExposure(map: Record<string, GlossExposure>, normalized: string, today: string): Record<string, GlossExposure>;
  export function resetExposure(map: Record<string, GlossExposure>, normalized: string): Record<string, GlossExposure>;
  export function glossOpacity(exposure: GlossExposure | undefined): number; // 1 → 0.3，count ≥ 12 返回 0（隐藏）
  ```
  - **一次曝光** = 该词注音在视口内连续可见 `≥ 1.5s`，且同一词每天最多计 1 次（避免同一天反复滚动快速“刷掉”）；
  - 用户再次查询该词（选区气泡 / 双击）时 `resetExposure`，注音恢复完全不透明；
  - 曝光数据存于 `settings` store 新键 `'glossExposure'`（**仅本机**，不进入同步，避免为高频计数修改 `VocabEntry.updatedAt` 引起同步抖动）；
- `GlossLayer` 读取 `fadingGloss` 偏好与曝光表，以 `opacity` 渲染；隐藏的注音在悬停/长按原词时临时以 `0.6` 透明度显示；
- **与 Phase 8 协调**：若 Phase 8 FSRS 先行合入，可将 `glossOpacity` 的输入替换为该词的 SRS `stability`，本模块接口保持不变。

### 2.8 i18n、快捷键与专注模式联动

- 所有新增文案 100% 写入 `src/i18n/en.ts` 与 `src/i18n/zh-CN.ts`（`ambience.lamp.*`、`ambience.ruler.*`、`ambience.warmth.*`、`ambience.sound.*`、`ambience.gloss.*`）；
- 新增快捷键 `L`（台灯）、`Shift + L`（标尺），同步更新 `ShortcutsModal`、`README.md` 快捷键列表与 `tests/shortcuts.test.tsx`，确认与窗口组合键 `Alt + W, L` 不冲突；
- `App.tsx` 中 `toggleFocusMode` 进入时按 `focusPreset` 开启台灯 / 声景并记录进入前状态，退出时完全恢复。

---

## 3. 验收标准

1. **类型检查与零警告构建**：
   - `npm run typecheck` 零错误；
   - `npm run build` 零错误，**主入口严格保持 `< 500 kB` 零 Vite 体积警告**：`soundscape.ts`、`AmbienceSettingsPanel.tsx` 必须为独立懒加载分包，`dist/assets` 中可见对应 chunk；
   - `src/i18n/en.ts` 与 `src/i18n/zh-CN.ts` 编译期 100% 键对齐。
2. **全量测试通过**：
   - 既有全部测试（含 Phase 11）继续全绿；
   - 新增 Phase 12 测试文件：
     - `tests/phase12LampAndRuler.test.tsx`：`follow-scroll` 在阅读线处选中正确段落、滚动中不重新计算、停止 120ms 后切换；双栏段落按栏位区分；扫描页回退光带；多窗口仅激活窗口显示台灯；浮层出现时降暗；`L` / `Shift + L` 快捷键切换且不与窗口组合键冲突；标尺高度按行高与 `lines` 计算；
     - `tests/phase12AmbienceEngine.test.ts`：`warmthAt` 覆盖跨午夜区间、渐入/渐出边界、`always` / `off`；`soundscape` 使用模拟 `AudioContext` 验证节点图构建、淡入淡出增益曲线、`visibilitychange` 自动暂停与 `dispose` 释放全部节点；`glossExposure` 的同日去重、重置与透明度曲线；
     - `tests/phase12FocusPreset.test.tsx`：进入/退出专注模式按 `focusPreset` 开启并完整恢复台灯与声景状态；声景不在应用启动时自动播放；
   - 断言台灯、标尺、暖色、纸纹的开关与移动**不触发可见 `PdfPage` Canvas 重绘**。
3. **体验与性能验收（人工）**：
   - 在中端 Android 设备（`compactTouchUi` 预算）开启台灯 + 标尺 + 暖色快速滚动 300 页论文，帧率无可感知下降；
   - 三套主题下台灯压暗区文字仍可辨（不完全遮黑），暖色层下五种高亮颜色仍可相互区分；
   - 声景淡入淡出无爆音、无循环接缝；锁屏媒体控制可暂停。
4. **文档与签收**：
   - `README.md`「v0.5 沉浸式阅读」小节补充台灯、标尺、暖色、声景与渐隐注音说明及新快捷键；
   - 架构师完成代码审查并出具 `resolutions/12-phase12-resolution.md` 签收。
