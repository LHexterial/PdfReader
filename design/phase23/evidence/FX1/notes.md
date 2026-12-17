# FX1 · 全桌搜索修订

从已合并 FX0 的 `phase23-library`（`afe53d7`）创建独立工作树和分支 `phase23/fx1-search`。
`4fdeed3` 修复 H1、L7、M4、L2 和 L6，`8c566c3` 增加回归测试。`ec76c8a` 修复点击“显示全部”后按回车失效的问题。
搜索面板、同文档定位和分屏定位的实测位移为零。首次打开文档及跨文档时的外壳位移交 FX3 复核。

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| R36 在 LibraryCardDrop 的打开处接入 | 复用现有 openFileToGo 的 openAt 回调，把同一打开和定位函数传进去，未修改 LibraryCardDrop | 它已经在文件哈希校验成功后等待 openAt，取消和错选文件均不会分屏或定位 |
| CommandPalette 只调整光标 | 异步占位沿用 flex 1，指示条按 scope 设置 key | Chromium 减少动态效果时发现位移，经用户批准修正。保留原滑动指示器、动画及作用域 |
| 所有落点位移为零 | 下表列出非零的外壳位移 | 经用户批准交给 FX3，不改共享工具栏或标签文件 |

## Open questions

无待答问题。FX3 需复核下方的外壳位移及 R38 总预算。书架卡片接入 rowSnippet 仍归 FX2。

## Contracts

- 两个引擎使用相同的 snippetWindow，对已验证且按位置排序的范围选取最长 160 个 UTF-16 代码单元的密集窗口。保留原评分、排序、索引、DeskResult 和 FullTextHit。仅行内使用 rowSnippet，默认前文上限 24，面板中含汉字的行用 12，给全宽字留空间。保留原始偏移语义、无命中的最近搜索、长预览及引用文本。
- openRecent 先执行页级跳转。订阅 ReaderStoreApiContext 并立即检查快照，等待时间从调用打开函数开始累计，最多 2 秒。仅对目标窗口中已打开的运行实例调用 loadPageText。landingRect 按阅读顺序核对短语、连续汉字、词形及末词前缀。再次核对实例和导航后调用带 windowId 的 goToPage，使用现有脉冲标记。切换导航、模型不可用或超时保留页级行为。
- 预览仍按 R20 使用打开的页面裁剪、缓存页文本或记录摘要。优先用运行时目录，其次用 inferredOutline.items，调用 sectionAt(flattenSections(outline, numPages, 3), page)。有标题使用 search.where，否则用 vocab.pageShort。保留 120 ms 防抖和 1100 px 阈值。
- openDeskSearch 在 window 捕获阶段收集单字符键，排除 Ctrl、Meta、Alt、输入法合成及重复事件。takeDeskSearchRequest 在输入框获得焦点时一次消费，超时 1 秒自动解除。未新增入口导出，Ctrl/⌘ + K 路径未变。

## Sizes

同机生产构建，原始字节及 Node gzipSync 默认压缩。FX0 和 FX1 的 CORE_ASSETS 去除哈希后顺序和内容相同，共 50 项。

| 文件 | FX0 原始 B | FX1 原始 B | FX1 gzip B |
| --- | ---: | ---: | ---: |
| index JS | 227057 | 227305 | 74113 |
| index CSS | 131047 | 131047 | 29542 |
| CommandPalette JS | 12300 | 12485 | 5049 |
| DeskSearchResults JS | 18560 | 19879 | 7579 |
| DeskSearchResults CSS | 6653 | 6653 | 1880 |
| catalogue | 12812 | 12871 | 4704 |
| query | 2172 | 2692 | 1391 |
| tokenize | 936 | 936 | 566 |
| textIndexClient | 4916 | 4409 | 2053 |
| landing（仅定位时加载） | 0 | 433 | 319 |

R41 入口增量 248 B，限额 256 B。R38 首次加载 759161 → 759409 B，比复核参考基线 749093 B 增长 10316 B，FX3 仍需削减至少 2124 B。搜索分块合计 18173 B gzip（含结果样式，限额 18432 B），独立 landing 319 B（限额 12 KiB）。

## Performance

按 fixup.md §4.1 原命令设置 LEXIPDF_PERF=1 和 --maxWorkers=1。5 个文件、48 项测试全部通过，2.99 秒。单位为 ms。

| 项目 | 实测 | 上限 |
| --- | ---: | ---: |
| 25300 条目录记录构建，14 片 | 63.577 | 200 |
| 最长时间片 | 3.731 | 8 |
| 50 次目录查询中位数，P95 为 2.877 | 0.449 | 15 |
| 200 份文档、600 页候选 | 1.696 | 60 |
| 前 20 条摘要 | 3.912 | 40 |
| 200 份文档卡片模型 | 2.41 | 30 |
| 500 份文档首屏，挂载 22 张卡片 | 24.6 | 100 |

| 作用域和查询 | 目录 | 候选 | 摘要 | 全文合计 | 端到端 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Notes · replicate | 0.332 | 0 | 0 | 0 | 0.400 |
| Notes · replicate ablation | 0.198 | 0 | 0 | 0 | 0.214 |
| Words · ablation | 0.308 | 0 | 0 | 0 | 0.325 |
| Everything · LLM | 0.646 | 1.316 | 0.032 | 1.348 | 1.447 |
| Full text · "label smoothing" | 0 | 0.197 | 3.535 | 3.731 | 3.790 |
| Everything · ablation | 0.767 | 0.848 | 0.908 | 1.755 | 1.796 |

## Layout shift

Chromium 158.0.8127.0，PerformanceObserver 监听 layout-shift，逐次记录 value、hadRecentInput 与来源节点。每个交互前等待视口调整完成，单独清点调整视口本身的事件。交互测量没有按输入过滤。下表为相同事件合并列示，零代表没有条目。

| Interaction | CLS total | Entries |
| --- | ---: | --- |
| 冷启动、切换作用域、快速连续 Tab、显示全部、切换预览 | 0 | 无 |
| 系统减少动态效果、应用减少动态效果下的加载和切换 | 0 | 无 |
| 已打开 paper-07，本文档第 1 页、全文第 5 页、Shift + Enter 分屏第 1 页 | 0 | 每项均无 |
| 空桌进入 paper-07，含单独的重新关联验证 | 每次 0.001244135802469136 | 每次 1 条，top-bar-end。最终鼠标与键盘混用时 false，键盘及重新关联时 true |
| 从 paper-07 打开 paper-24 | 0.000054087212121699247 | 1 条，true，top-bar-center、page-current、document-tab-progress |
| 已有两个标签，切换到另一文档 | 每次 0.00002826538923182442 | 5 次各 1 条，true，document-tab |

修正前曾测得减少动态效果时 footer 0.014652151920438956，指示条 0.00026080246913580245、0.001039917695473251，快速切换时指示条 0.000162695649491089，均为 true。修正后复测均无条目。一次探索性脚本把 760 → 1440 的调整和随后打开文档混在一起，已分离重测。混合窗口的原始条目均为 true，首次为 0.46130864197530863、0.01442729766803841、0.0031058641975308643，随后五组各为 0.40997633744855966、0.17453536522633745、0.01218426354595336、0.00010265972624099796。

## Tests

`npx tsc --noEmit`、`npm run build` 和 7 个相关文件的 73 项测试通过。Phase 23、16、17 对比度检查分别通过 69、221、45 对，间距审计 38 个光学校正，0 个未标记。

最终连续三次原命令 `npx vitest run` 全绿。每次均为 160 个文件、2011 项测试，耗时依次为 13.58、13.60、13.90 秒。

早期运行中，phase19Labels 在 Ctrl + K 路径偶发读到 Off，单独复测 8/8 通过。另一次全量运行中 phase11Delights 未及时找到 quantum，目录构建为 1264.26 ms，超过常规 800 ms。未修改这些测试、并发或断言。

- phase23Query.test.ts 新增拉丁词及数字切分、多处标记偏移、开头及无命中、汉字及代理对、标点、超长命中和第 250 字符命中的 300 字符笔记。
- phase23Landing.test.ts 新增首个完整匹配、前缀和词形、跨行短语、连续汉字、空查询、缺失及跨段不命中。
- phase23DeskSearch.test.tsx 扩展挂载夹具，增加行与预览分离、运行时及存储目录、页码回退、提前输入与超时、缓存及重新关联后的异步定位、2 秒回退和鼠标展开后回车。既有预览 getDocument 断言、绘制次数、页面几何和计时断言均未编辑。
- Chromium 在 Paper、Sepia、Dark × en、zh-CN × 1440×900、1024×768、760×1000 的 18 组组合检查了作用域、显示全部、行标记、上下选择及预览阈值。每组 50 条全文结果首标记均在行内，另核对两个英文命中词的右边缘。1440 显示页码与章节，两个窄尺寸隐藏预览。系统和应用减少动态效果均无预览动画。强制颜色和高对比度下标记可见。hit-audit 在搜索面板未发现小于 32 px 的新控件。
- 冷启动延迟 CommandPalette 300 ms，Ctrl + Shift + F 后立即键入 label，输入值为 label。实测鼠标点击“显示全部”后焦点仍在输入框，悬停全文行按回车定位。本文档、全文、分屏及真实文件选择器重新关联均出现 paragraph-pulse。paper-07 第 5 页正文段落左上角为 12.1008%、11.9952%，宽高为 63.9257%、19.5962%。另验证 arXiv 1706.03762 第 8 页及中文 PDF 第 1 页。

## Temporary edits for evidence

未临时修改应用或测试。独立工作树复用本机依赖副本。浏览器、Playwright 和脚本均在仓库外。按 brief §9 生成 24 份 PDF，用真实 PDF.js、loadPageText 和 buildIndex 生成索引，在独立浏览器数据中写入文档、推断目录、两条笔记和已读提示。另用 Chromium 打印中文测试页。重新关联用例仅在测试库删除一份 blob，保留索引以触发缺失文件路径。未提交 PDF 或测试数据。严格运行取消 CODEX_THREAD_ID 以显示计时输出。Phase 23 对比度脚本在临时副本执行，避免重写设计套件。

## Evidence index

真实开发应用，1×，默认 1440×900。对照图左侧为 5299 端口的 palette-everything 画板，右侧为应用裁剪。

| PNG | 内容 |
| --- | --- |
| palette-everything--paper--en.png | 英文笔记、全文标记和 p. 4 · Section 4 |
| palette-everything--dark--zh.png | 中文深色界面和章节 |
| palette-everything--1024--paper--en.png | 1024×768，无预览栏 |
| palette-everything--board-vs-app.png | 左画板，右应用 |
| preview-where--paper--en.png | p. 5 · Section 5 和全文长摘要，与定位图对应 |
| landing-fulltext--paper--en.png | 第 5 页段落标记 |
| landing-han--paper--zh.png | 中文 PDF 命中段落左侧标记 |
| note-han--dark--zh.png | 中文长笔记中的“两个字” |
| palette--reduced.png | Sepia，减少动态效果 |

## Approvals

| What was asked | Who answered | Answer |
| --- | --- | --- |
| R33、R36、R41、R42 及预算 | lead review 2026-12-17 | 按 fixup.md §2、§4、§5 执行 |
| FX0 未合入，能否本地合并 | LXshow（本会话用户） | 仅授权本地合并 FX0 |
| 首次及跨文档时共享外壳位移 | LXshow（本会话用户） | 记录并交 FX3，FX1 保持文件边界 |
| 减少动态效果时的占位与指示条 | LXshow（本会话用户） | 批准两处最小调整 |
| 点击显示全部后丢失键盘焦点 | LXshow（本会话用户） | 在 FX1 修复并增加回归测试 |
