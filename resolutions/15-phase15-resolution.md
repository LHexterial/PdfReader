# Phase 15 实现思路与架构审查记录（v0.6-a）

## 1. 设计思路与实现摘要

Phase 15 按 [Phase 15 计划](../plans/15-phase15-paper-reading-and-motion-polish.md) 交付“论文好读”与“质感地基”两部分：自动目录、干净复制与「复制为引用」、保留图片的夜读、按栏阅读与裁边；统一的动效与颜色令牌、对称的退场动画、纸张骨架屏和图标按压规范。版本号统一升至 `0.6.0`。贯穿始终的约束：

- **Local-First**：本阶段没有新增任何网络请求；自动目录、内容框、栏位识别都在本机由已缓存的版面数据计算；
- **零额外 `PdfPage` Canvas 重绘**：图片原色层只从已绘制的页面画布拷贝像素，自动目录扫描与内容框抽样复用 `paragraphCache`，不触发页面重新渲染；
- 主入口 `168.67 kB`（v0.5 为 169.44 kB），零 Vite 警告；
- 中英文词典 725 个键完全对齐，中文无句尾 `。`；
- 遵守 `prefers-reduced-motion` 与「阅读氛围 → 动效」偏好；**不引入任何音效**；不改动 `android-port/`。

### 1.1 整体架构

**质感地基（PR A–C）**

1. **动效令牌 (`src/styles/motion.css`, `src/utils/motionTokens.ts`)**：四档时长 `--dur-1…4`（100 / 160 / 240 / 360ms）、`--dur-pulse` / `--dur-spin`、`--stagger: 40ms`，三条曲线 `--ease-standard / enter / exit`，退场按入场时长的 `0.7` 倍；`motionTokens.ts` 为 `element.animate()` 镜像同一组数值。守卫测试拒绝 `motion.css` 之外出现的 `cubic-bezier` 与亚秒时长。
2. **颜色令牌 (`src/styles/tokens.css`)**：界面颜色原值迁入 142 个语义令牌，另有 `--icon-xs…lg` 图标尺寸；守卫测试拒绝 `tokens.css` 之外的颜色字面量。批注颜色属于内容（会写入导出的 PDF），保留在 `annotationStyles.ts`。Phase 16 只需改这一个文件。
3. **退场动画 (`src/utils/presence.tsx`)**：`usePresence` / `<Presence>` / `<PresenceList>` / `useModalDialog`。关闭的浮层保持挂载、设为 `inert` 并标记 `data-presence="closing"`，等有限时长的动画结束再卸载；`PRESENCE_TIMEOUT_MS = 600` 兜底；无 Web Animations API 或减少动效时立即卸载，与旧行为一致。弹层、抽屉、预览卡、对话框、提示条、护眼卡与结束卡均已接入。
4. **纸张骨架屏 (`src/components/viewer/PageSkeleton.tsx`)**：首绘前显示淡淡的文字行。版面已缓存时用真实行位置（最多 90 行），否则按相邻页的单栏 / 双栏形状生成通用骨架；刻意不加闪烁动画，画布就绪后淡入。
5. **图标与按压**：图标尺寸统一走 `--icon-*` 令牌；复制类按钮由 `CopyStateIcon` 在成功后切换为对勾。

**论文好读（PR D–G）**

6. **干净复制 (`src/core/text/cleanCopy.ts`, `src/utils/copyLines.ts`, `src/components/viewer/useCleanCopy.ts`)**：
   - `collectCopyLines(range)` 沿文本层 DOM 按 `<br>` 与纵向位移切行，只收集 `.textLayer` 内的节点；`annotateCopyLines` 从缓存版面补上段落序号、页眉页脚噪声与数学行标记；
   - `cleanCopiedText(lines)` 输出 `{ text, html }`：修复连字（`ﬁ` 等）与软连字符；行尾连字符按 `keepsLineEndHyphen` 与复合词链规则决定合并或保留（`algo-rithm` → `algorithm`，`state-of-the-art` 保持）；中日韩文字之间不补空格；段落之间空一行（版面段落序号优先，否则按行距 > 1.6 倍、字高变化、句末加缩进判断）；跨栏、跨页时仅在句子已结束时断段；数学行原样保留并在 HTML 中用 `<pre>`；跨页选区去掉噪声行、页码与在页眉页脚带内重复出现的行；
   - `document` 级 `copy` 监听：选区完全位于阅读区文本层内且设置开启时写入 `text/plain` 与 `text/html`，涉及输入框、侧栏或译文时不干预。
7. **复制为引用 (`src/core/text/quote.ts`)**：`loadQuoteSource` 读取 `getPageLabels()`（按文档缓存）与 `getMetadata()` 的 `Author` / `CreationDate` / `Title`；`shortAuthor` 识别 `; ； ， 、 &` 等分隔，三位及以上作者显示为 “X et al.” / “X 等”；纯文本英文 `"…" (Author, 2024, p. 7)`、中文 `“…”（…）`，Markdown 为块引用加 `— 作者, *标题*, p. 7`。选区菜单新增「复制为引用」与「复制原始文本」；批注引文与 Markdown 笔记导出的摘录也改用同一套清理。
8. **自动目录 (`src/core/pdf/inferOutline.ts`, `src/store/inferredOutline.ts`)**：
   - `extractParagraphs` 的行新增 `fontName`（按字符数占比取主字体）作为粗体弱信号；
   - 编号解析先识别罗马数字再识别字母编号（字母需带点或子编号），支持 `第X章/节` 与 `一、`；中英文常见节名、题注、≥ 3 页重复出现的页眉与首页标题均被排除；上方留白须 ≥ 1.2 倍行距；编号标题还需“大字 / 粗体 / 常见节名 / 中文编号”之一，无编号标题须为常见节名或“大字且字号重复出现”；`checkSequence` 丢弃孤立跳号，并允许 IEEE 式“罗马数字下挂字母小节”；无编号标题按字号分层；
   - 仅在 PDF 无书签、设置开启时于空闲时逐页扫描（`readerIdle` 等待滚动与缩放结束），每 8 页发布一次部分结果，`> 600` 页只扫描前 600 页；与其它版面消费者共享在途扫描并 `offer` 进缓存（缓存满时不挤出已有页面）；
   - 结果以 `{ algorithm, items, edits?, hidden? }` 存入文档元数据，算法版本变化时重算；目录面板显示「自动识别的章节 · 可能不完整」提示、扫描进度与「隐藏」，条目可改名与删除，点击按 `top` 跳到该行。章节卡、章节进度与边缘地图随之生效。
9. **保留图片的夜读 (`src/components/viewer/FigureColorLayer.tsx`)**：夜间反色纸张下，每页一层无滤镜 `<canvas>`，在页面画布每次绘制完成（`paintSignal` 事件，不经 React 渲染）后用 `copyFigureRegions` 只拷贝图片区域像素，自身施加 `brightness(.82) contrast(.95)` 并带一圈夜间描边；`figureColorRegions` 默认只取位图，可选“照片与图表”加入矢量图簇；支持页面旋转。
10. **按栏阅读 (`src/components/viewer/columnView.ts`, `useColumnView.ts`)**：
    - `pageColumns` 由版面的栏沟得出左右两栏（三栏及以上不处理），`columnScale` 让栏宽加左右各 4% 余量填满阅读区；
    - 触屏双击已识别的栏进入、再次双击退出；桌面用 **Shift + W** 或缩放菜单「适配栏宽」，作用于最近指针所在的栏，否则用阅读线所在页的左栏；
    - 栏宽状态下 `Space` / `PageDown` / 翻页热区在栏内下移 0.9 屏，到栏底后跳到下一栏顶部，再到下一页左栏，反向同理；下一页分栏结构不同时退出并提示；任何其它缩放、旋转或换文档都会退出。状态只存在于各窗格的组件中，不持久化、不同步。
11. **裁掉页边空白 (`src/core/pdf/contentBox.ts`, `zoom.ts`)**：抽样前 12 页的正文行与图形（排除上下 6% 页眉页脚带与整页背景图），每条边取去掉最外 10% 后的最外值（≥ 5 页时至少去掉 1 页），奇偶页分别计算后合并，四周留 2%；`fitScale` 新增可选 `contentBox`。开关 `trimMargins` 不新增 `FitMode`，旧版本读到时按整页适配。示例文档适配宽度由 63% 变为 75%。
12. **设置、i18n 与快捷键**：氛围设置新增「阅读论文」组（自动目录、干净复制、引用格式、按栏翻屏）；阅读主题菜单的夜间反色下新增「图片原色」三段选项；缩放菜单新增「适配栏宽」「裁掉页边空白」；`Shift + W` 进入速查表与 README；`README.md` 新增 “New in v0.6” 一节。

### 1.2 实现过程中发现并修正的问题

1. **复制文本中的页高为 `NaN`**：pdf.js 6 的文本层高度写成 `round(down, var(--total-scale-factor) * 792px, …)`，旧的 `reconstructText` 无法解析。新增 `textLayerPageHeight`，从表达式中取出页面点数，失败时回退到缩放系数。
2. **连字符链**：`state-of-the-` 换行后被合并为 `state-ofthe-art`。行尾规则改为识别整条连字符链，前面已有连字符时保留。
3. **作者分隔**：中文全角分号 `；` 与 “A, B & C” 未被拆分，已补充。
4. **罗马数字被当作字母编号**：`I. INTRODUCTION` 被解析成字母 `I`，导致序列校验失败。改为先识别罗马数字。
5. **自动目录引起多余渲染**：目录写回元数据时整个标签页的 `docMeta` 被替换，缩略图随之全部重绘。`doc-meta` 动作改为就地合并，缩略图只依赖 `doc` 与页面几何。
6. **重复提取文本**：自动目录、阅读灯与内容框会对同一页各提取一次文本。改为共享在途扫描，结果在缓存有空位时放入缓存。
7. **图片区域像素抖动**：浮点区域换算为像素时边缘偶尔差 1px。`regionPixels` 取整前加 ε。
8. **小样本内容框被裁**：少于 5 页时去掉“最外 10%”会裁掉真实内容。现在只有 ≥ 5 页才剔除离群页。
9. **测试稳定性**：Phase 12 阅读灯测试改为同时等待灯带与文本门控调用；图片原色层测试改为等待绘制完成。
10. **终验：中文句尾句号**：`ambience.paper.hint` 的中文文案以 `。` 结尾，触发 Phase 5 词典测试，已移除。
11. **终验：备份与同步丢失新偏好**：工作区备份与云同步的 `sanitizeReaderPreferences` 使用白名单，会丢掉 `keepFigureColors` 与 `trimMargins`。已加入（并校验取值），新增往返测试。

---

## 2. 与计划的偏差说明

| 计划 | 实际 | 原因 |
| --- | --- | --- |
| `cleanCopiedText(lines, options): string` | 返回 `{ text, html }`，`CopyLine` 带 `left / height / math / noise / breakBefore` | 一次遍历同时产出纯文本与 HTML；跨栏判断需要横向位置 |
| 「复制原始文本」放在「复制」按钮旁的下拉中 | 选区菜单中的独立按钮 | 选区菜单没有下拉控件，独立按钮少一次点击，移动端抽屉同样适用 |
| 自动目录每片最多 4 页，单片 ≤ 8 ms | 每个空闲回调扫描 1 页，并等待滚动与缩放结束 | 单页提取通常远低于 8 ms，一页一片更容易让出主线程，无需计时断言 |
| 自动目录不同步、只同步 `edits` | 整个 `inferredOutline` 随文档元数据合并（取较新一方） | 元数据按文档整体合并，拆出 `edits` 需要单独的合并规则；识别结果体积很小 |
| 新增“隐藏”只写在界面描述中 | `InferredOutline.hidden` 持久化，并提供「显示识别的章节」恢复入口 | 隐藏后需要能找回 |
| 图片原色两个开关（保留原色 / 矢量图表也保留） | 一个三段选项：全部反色 / 保留照片 / 照片与图表 | 两个开关存在“只开第二个”的无效组合 |
| 图片原色层仅在可见范围 ± 1 页挂载 | 随页面渲染挂载（页面本身已按可见范围渲染） | 页面虚拟化已经限定范围，无需再判断 |
| 按栏翻屏在减少动效时显示落点标记 | 减少动效时瞬移，不显示落点标记 | 栏顶对齐到屏幕顶部，位置已足够明确；后续如有需要再加 |
| `trimMargins` 支持分屏窗口级覆盖 | 仅全局偏好 | 内容框按文档计算，窗口级覆盖收益很小；保留后续扩展空间 |
| 骨架屏带微光动画（计划未限定） | 静态骨架 | 页面绘制期间保持安静，减少视觉干扰 |

---

## 3. 验证结果

### 3.1 新增测试

- `tests/phase15MotionTokens.test.ts`（5 项）：TypeScript 镜像与 `motion.css` 一致，曲线、亚秒时长与颜色字面量只出现在令牌文件中，每个主题颜色在 `tokens.css` 中各定义一次。
- `tests/phase15Presence.test.tsx`（10 项）：退场期间保持内容并设为 `inert`、退场中重新打开、超时兜底、忽略无限动画（加载转圈）、减少动效与不支持动画时立即卸载、列表项原位退场、退场中的浮层不算“打开”、模态对话框在退场开始时关闭。
- `tests/phase15PageSkeleton.test.ts`（3 项）：真实行骨架跳过噪声行、密集页面限量、通用单栏 / 双栏骨架。
- `tests/phase15CleanCopy.test.ts`（15 项）：连字、断词与连字符链、中日韩、段落、跨栏跨页、数学行、页眉页码、引用格式与作者缩写、页码标签。
- `tests/phase15CopyEvent.test.tsx`（5 项）：解析 pdf.js 写入的文本层页高、跨页选区写入干净文本、收集行时跳过页间徽标、文本层外的复制不干预、设置关闭时不干预。
- `tests/phase15InferOutline.test.ts`（8 项）：编号解析；识别编号章节与小节并排除标题、页眉、题注、列表与孤立编号；不足两个标题时放弃；无编号标题按字号分层；中文章节与 IEEE 罗马数字加字母小节；忽略噪声与数学行；保留读者编辑并丢弃过期结果；元数据清洗。
- `tests/phase15FigureColors.test.tsx`（6 项）：只保留照片（排除背景、页眉标志与字形图片）、按需加入矢量图表、各旋转角度的像素换算、只拷贝图片区域、每次绘制后重新拷贝且不重绘页面、无照片页面不显示。
- `tests/phase15ColumnView.test.ts`（7 项）：栏位识别、点击命中、缩放与滚动目标、栏内翻屏、跨栏跨页顺序、`Shift + W` 映射。
- `tests/phase15ContentBox.test.ts`（6 项）：内容边缘、离群页、奇偶页、样本不足、`fitScale` 裁边，以及新偏好在备份 / 同步中的往返与非法值剔除。
- 版本号断言更新为 `0.6.0`（`phase7Ui`、`phase14ReadingSession`）。

### 3.2 自动化验证（终验）

- `npm run typecheck`：零诊断。
- `npm run test`：`Test Files  71 passed (71)`、`Tests  844 passed (844)`，用时 8.37s。Phase 14 收尾为 778 项，本阶段新增 66 项。
- `npm run build`：`✓ 2519 modules transformed.`、`✓ built in 363ms`，零警告。

| 产物 | 体积 | gzip |
| --- | ---: | ---: |
| `index-BO_LCc_U.js` | 168.67 kB | 55.66 kB |
| `index-DbHyaSp8.css` | 113.02 kB | 26.16 kB |

- `git diff --check` 通过。
- 已知偶发：`tests/phase12FadingGloss.test.tsx` 的“只更新受影响页面”在整套并行运行时出现过一次额外渲染（单独运行 5 次、整套再运行 3 次均通过）。该测试涉及的 `GlossLayer` 与生词存储本阶段未改动，记录待查。

### 3.3 浏览器检查（内置浏览器，Vite 开发服务器）

- 示例文档第 1 页跨段落选区触发 `copy`：事件被接管，纯文本中行内换行已合并、段落之间空一行，HTML 以 `<p>` 分段；控制台零错误。
- 阅读主题切到深色后，「PDF 纸张外观」下出现「图片原色」三段选项（默认「保留照片」）。
- 缩放菜单显示「适配栏宽」与「裁掉页边空白」；开启裁边后适配宽度由 63% 变为 75%，按钮 `aria-pressed="true"`。
- 氛围设置中「阅读论文」组的开关、引用格式与说明文字显示正常。
- 未覆盖：示例文档自带书签且为单栏，自动目录与按栏阅读只经单元测试验证，尚需用无书签的双栏 arXiv 论文实机验收；触屏双击需真机确认。

**签收状态**：实现与自动化验收完成，全部改动位于当前工作区待提交（提交时不要纳入未追踪的 `.claude/` 与 `android-port/` 目录）。
