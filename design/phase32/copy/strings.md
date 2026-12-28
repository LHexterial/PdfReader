# Strings · Phases 32–37

Sheet, plate and experiment strings go in `src/components/sheet/labels.ts`, which loads on first use. `src/i18n/en.ts` and `zh-CN.ts` load at startup, where 192 B are free.

Rules: style guide §13. English sentence case. Chinese never ends in `。`. Placeholders in braces.

| Key | en | zh-CN | Used by |
| --- | --- | --- | --- |
| `sheet.name` | Study sheet | 研习稿 | Dock tab, slip, palette |
| `sheet.make` | Make a study sheet | 撰写研习稿 | Composer menu, palette |
| `sheet.continue` | Continue on a study sheet | 在研习稿中展开 | Under an answer |
| `sheet.block` | Study sheet · 1 block | 研习稿 · 1 个内容块 | Chat slip |
| `sheet.blocks` | Study sheet · {n} blocks | 研习稿 · {n} 个内容块 | Chat slip |
| `sheet.open` | Open | 打开 | Chat slip, when it didn’t open itself. Always in read-only mode |
| `sheet.lookup` | Looking this up in the PDF… | 正在查阅 PDF… | Footer, while a draft waits |
| `sheet.aside` | Put aside | 收起 | Dock header |
| `sheet.restore` | Bring back the study sheet: {title} | 恢复研习稿：{title} | Edge slip |
| `sheet.close` | Close study sheet | 关闭研习稿 | Dock header |
| `sheet.closed` | Study sheet closed | 研习稿已关闭 | Toast, with Undo |
| `sheet.below` | Move study sheet below PDF | 移到 PDF 下方 | Dock header |
| `sheet.beside` | Move study sheet beside PDF | 移到 PDF 右侧 | Dock header |
| `sheet.moveHere` | Move study sheet to another pane | 移到其他阅读窗格 | Dock header, one paper in two panes |
| `sheet.resize` | Resize study sheet | 调整研习稿大小 | Dock divider |
| `sheet.temporary` | Temporary. Only on this device. | 临时内容，仅保存在本机 | Footer |
| `sheet.until` | Temporary. Kept until {date}. | 临时内容，保留至 {date} | Recent sheets |
| `sheet.keep` | Keep in notebook | 保留到笔记本 | Footer |
| `sheet.kept` | Kept in your notebook | 已保留到笔记本 | Footer |
| `sheet.show` | Show in notebook | 在笔记本中查看 | Footer |
| `sheet.keepBlock` | Add to notebook | 加入笔记本 | Block tools |
| `sheet.discard` | Discard | 丢弃 | Recent sheets |
| `sheet.recent` | Recent study sheets | 最近的研习稿 | Sheet menu |
| `sheet.writing` | Writing… | 正在撰写… | Footer, chat slip |
| `sheet.stop` | Stop | 停止 | Footer |
| `sheet.stopped` | Writing stopped here. What’s above is kept. | 撰写在此中断，以上内容已保留 | Break line |
| `sheet.tooLong` | The reply reached the model’s length limit. | 回答已达到模型的长度上限 | Break line |
| `ask.shortened` | Earlier messages were left out to fit this model. | 为适应此模型的长度上限，已省略较早的消息 | Receipt, Phase 32 |
| `sheet.resume` | Continue | 继续撰写 | Break line |
| `sheet.unfinished` | Unfinished | 未完成 | Chat slip |
| `sheet.emptyTitle` | Room to work it out | 留出思考的空间 | Empty sheet |
| `sheet.emptyBody` | Ask for a study sheet, or start writing. | 让 AI 撰写研习稿，或自己动笔 | Empty sheet |
| `sheet.failedTitle` | The sheet couldn’t be started | 未能开始撰写 | Error |
| `sheet.failedBody` | The AI service didn’t respond. Your question is still in the chat. | AI 服务没有响应，你的问题仍保留在对话中 | Error |
| `sheet.retry` | Try again | 重试 | Error |
| `sheet.full` | This sheet is full. Keep it, or start another. | 研习稿已满，请保留或新建一份 | Error |
| `sheet.changed` | You edited this block, so check the change first. | 你编辑过此内容，请先核对修改 | Proof sheet |
| `sheet.auto` | Open study sheets when the AI starts one | AI 开始撰写时自动打开研习稿 | AI chat settings, on by default |
| `sheet.autoHint` | When off, or in read-only mode, a link to the sheet appears in the chat. | 关闭后或处于只读模式时，对话中会显示研习稿的打开入口 | Under the setting |
| `sheet.withheld` | Earlier text on the study sheet is excluded. | 研习稿中之前的内容不会发送 | In the chat, after a cutoff |
| `sheet.share` | Share the study sheet with this service | 向当前服务分享研习稿 | Beside it, when there is no earlier chat to share |
| `sheet.shareBlock` | Send this block and your instruction to {service} | 将此内容块和你的指令发送给 {service} | Revising a block from before a cutoff |
| `sheet.undo` | Undo change | 撤销修改 | Footer, after a reply changed the sheet |
| `sheet.check` | 1 change to check | 1 处修改待核对 | Footer, chat slip |
| `sheet.checks` | {n} changes to check | {n} 处修改待核对 | Footer, chat slip |
| `sheet.discarded` | Study sheet discarded | 研习稿已丢弃 | Toast, with Undo |
| `sheet.none` | No study sheets yet | 还没有研习稿 | Recent sheets |
| `plate.name` | Plate | 图版 | Lists |
| `plate.show` | Show me | 画给我看 | Selection popover |
| `plate.drawing` | Drawing a plate… | 正在绘制图版… | Loading |
| `plate.correcting` | Correcting the plate… | 正在修正图版… | One automatic correction |
| `plate.failed` | This plate can’t be drawn. The description from the AI is incomplete. | 无法绘制此图版，AI 给出的描述不完整 | Error |
| `plate.fix` | Ask for a corrected plate | 请求修正图版 | Error |
| `plate.from` | Drawn by AI from {pages} | 由 AI 根据以下页面绘制：{pages} | Source line |
| `plate.example` | Illustration by AI, with example values | AI 绘制的示意图，使用示例数值 | Source line |
| `plate.illustration` | Illustration by AI | AI 绘制的示意图 | Source line |
| `plate.reset` | Reset values | 还原数值 | Plate tools |
| `plate.source` | Show source | 查看源码 | Plate tools |
| `plate.image` | Save as image | 保存为图片 | Plate tools |
| `plate.revise` | Revise with AI | 用 AI 修改 | Block tools |
| `plate.revising` | Revise this plate | 修改此图版 | Composer slip |
| `plate.undo` | Undo change | 撤销修改 | After a revision |
| `plate.missing` | Not reported | 未报告 | Comparison cell |
| `plate.simplified` | Drawn from Mermaid text. Colors were left out. | 由 Mermaid 文本绘制，已略去颜色 | Source line |
| `plate.larger` | Larger | 放大 | Diagram tools |
| `plate.newer` | Made by a newer LexiPDF | 由更新版本的 LexiPDF 创建 | Unsupported version |
| `plate.approximate` | Values read from the figure, approximate | 数值由图中读出，仅为近似值 | Source line |
| `plate.notToScale` | Not to scale | 未按比例绘制 | Timeline source line |
| `plate.legend` | Solid: stated in the paper. Dashed: inferred. | 实线为原文所述，虚线为推断 | Under a concept map |
| `plate.guess` | Guess first | 先猜再看 | Plate tools |
| `plate.guessBody` | Drag the line to where you think it goes. | 将曲线拖到你认为的位置 | Guess first |
| `plate.reveal` | Show the answer | 显示答案 | Guess first |
| `experiment.name` | Experiment | 实验 | Lists |
| `experiment.gate` | This experiment is code written by AI. It runs in a sealed frame, with no access to your documents or the network. | 此实验由 AI 编写的代码构成，在隔离框架中运行，无法访问你的文档或网络 | Before running |
| `experiment.run` | Run experiment | 运行实验 | Before running |
| `experiment.stop` | Stop experiment | 停止实验 | Running |
| `experiment.restart` | Restart | 重新运行 | Running |
| `experiment.skip` | Skip experiment | 跳过实验 | Keyboard link before the frame |
| `experiment.stuck` | The experiment stopped responding and was closed. | 实验停止响应，已被关闭 | Error |
| `experiment.desktop` | Experiments run in the desktop app. | 实验仅可在桌面版中运行 | Browser |
