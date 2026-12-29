# Phase 34 strings

Every word Phase 34 shows. `tests/phase34Copy.test.ts` (WP0) reads the tables below and compares them with the code, so
change a string here first. Rows marked *As in Phase 32* keep the wording of `design/phase32/copy/strings.md`.

**Where they live.** `src/components/plates/labels.ts`, which loads with the first plate. `src/i18n/*.ts` loads at startup
and has no room (brief §6). The two exceptions name their file.

**Rules.** Sentence case. Curly quotes. No `。` at the end of a Chinese string. A space between Chinese and Latin text.
*Plate* is 图版. *Figure* 图表 stays the word for the paper's own figures. `{…}` is filled in by code.

## Plates

| Key | English | 简体中文 | Where |
| --- | --- | --- | --- |
| `drawing` | Drawing a plate… | 正在绘制图版… | Under `loop-drafting`, `role="status"`. As in Phase 32 |
| `correcting` | Correcting the plate… | 正在修正图版… | The same place, during the automatic correction. As in Phase 32 |
| `failed` | This plate can’t be drawn. The description from the AI is incomplete. | 无法绘制此图版，AI 给出的描述不完整 | Beside `spot-misprint`. As in Phase 32 |
| `failedOwn` | This plate can’t be drawn yet. | 暂时无法绘制此图版 | The same, once the reader has edited the source |
| `reasons` | What to fix | 需要修正的问题 | Disclosure with the checker's reasons |
| `fix` | Ask for a corrected plate | 请求修正图版 | Button, chat and sheet. As in Phase 32 |
| `newer` | Made by a newer LexiPDF | 由更新版本的 LexiPDF 创建 | Above the source. As in Phase 32 |
| `laterType` | LexiPDF can’t draw this kind of figure yet. | LexiPDF 暂不支持绘制此类图版 | Above the source |
| `from` | Drawn by AI from {pages} | 由 AI 根据以下页面绘制：{pages} | Source line. `{pages}` are page buttons. As in Phase 32 |
| `approximate` | Values read from the figure, approximate | 数值由图中读出，仅为近似值 | Source line, after the pages and a ` · `. As in Phase 32 |
| `illustration` | Illustration by AI | AI 绘制的示意图 | SVG illustration without a paper citation |
| `example` | Illustration by AI, with example values | AI 绘制的示意图，使用示例数值 | Source line of a function plate or a chart with no source. As in Phase 32 |
| `edited` | Edited by you | 你已编辑 | Source line, after a ` · `, once the reader has changed the source |
| `missing` | Not reported | 未报告 | Reading line and hidden table. As in Phase 32 |
| `notToScale` | Not to scale | 未按比例绘制 | Timeline source line |
| `read` | Read values | 读取数值 | Accessible name of the reading control |
| `values` | Values in “{title}” | “{title}”中的数值 | Caption of the hidden table |
| `some` | {shown} of {total} rows | 共 {total} 行，显示 {shown} 行 | Added to that caption when the table is cut |
| `outline` | Outline of “{title}” | “{title}”的大纲 | Visually hidden heading of a flowchart outline |
| `decision` | decision | 判断 | Flowchart outline kind for a decision node |
| `end` | end | 结束 | Flowchart outline kind for an end node |
| `legend` | Solid: stated in the paper. Dashed: inferred. | 实线为原文所述，虚线为推断 | Concept map |
| `citeSelection` | Cite selection | 引用选区 | Concept links |
| `removeLink` | Remove link | 删除关系 | Concept links |
| `selectPassage` | Select a passage in this paper first. | 请先在这篇文档中选中原文 | Concept links |
| `linkLimit` | This plate is full. | 此图版已达容量上限 | Concept links |
| `inferred` | Inferred | 推断 | Unsourced link |
| `dashed` | dashed | 虚线 | Flowchart outline label for a dashed arrow |
| `tools` | Plate tools | 图版工具 | Accessible name of the tools |
| `larger` | Larger | 放大 | Diagram tool. As in Phase 32 |
| `guess` | Guess first | 先猜再看 | Tool on function and line plates. As in Phase 32 |
| `guessBody` | Drag the line to where you think it goes. | 将曲线拖到你认为的位置 | Guess first. As in Phase 32 |
| `reveal` | Show the answer | 显示答案 | Guess first. As in Phase 32 |
| `guessShown` | The thin dashed line is your guess. | 细虚线是你的猜测 | Guess first, once the answer is shown |
| `guessAgain` | Guess again | 重新猜测 | The same button, once the answer is shown |
| `guessOf` | {name}, your guess | {name}（你的猜测） | Key, reading line, table and points. `{name}` is the line guessed at |
| `reset` | Reset values | 还原数值 | Tool. As in Phase 32 |
| `source` | Show source | 查看源码 | Tool. As in Phase 32 |
| `drawingBack` | Show drawing | 返回图版 | The same tool while the source is shown |
| `sourceField` | Plate source | 图版源码 | Accessible name of the source field |
| `image` | Save as image | 保存为图片 | Tool. As in Phase 32 |
| `imageSaved` | Image saved | 图片已保存 | The same tool for 1.6 s, and `role="status"` |
| `imageFailed` | The image couldn’t be saved | 未能保存图片 | `role="alert"` under the tools |

## On the sheet and in the chat

| Key | English | 简体中文 | Where |
| --- | --- | --- | --- |
| `revising` | Revise this plate | 修改此图版 | Heading of the composer slip when the block is a plate. The title follows in place of the excerpt. As in Phase 32 |
| `corrected` | A plate was corrected | 已修正一幅图版 | Tool activity |
| `uncorrected` | The plate could not be corrected | 未能修正图版 | Tool activity, and `role="alert"` under the button when *Ask for a corrected plate* fails |

## In files that already load

| Key | English | 简体中文 | Where |
| --- | --- | --- | --- |
| `showMe` | Show me | 画给我看 | `src/components/translation/showMe.ts`. Selection popover, tooltip and accessible name. As in Phase 32 |
| `showQuestion` | Show me this as a figure. | 把这段内容画成图给我看 | `src/components/translation/showMe.ts`. The question *Show me* asks, shown in the chat as the reader's own |

## Reused, not new

*Revise with AI* 用 AI 修改, *Undo change* 撤销修改, *Add to notebook* 加入笔记本, *You edited this block, so check the change first.*
(`src/components/sheet/labels.ts`); *Before*, *After*, *Apply*, *Cancel* (`src/components/assistant/labels.ts`).
