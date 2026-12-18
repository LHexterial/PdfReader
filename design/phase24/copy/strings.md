# Phase 24 · Every new string

Written by the design lead before implementation. WP0 adds every row to `src/i18n/en.ts` and `src/i18n/zh-CN.ts` with **exactly** these values. `tests/phase24Assets.test.ts` parses this file and checks each row. Rows marked *(WP12)* change existing keys at release, and that test skips them until then.

Conventions (style guide §13):
- Sentence case and curly quotes. Use `…` only for commands that open a dialog or ask for more input.
- Toasts end with `.` in English and with nothing in Chinese. No Chinese string ends with `。`.
- Put a space between CJK and Latin letters or digits.
- The caller fills `{name}` placeholders.
- English spells *color* the American way, as the app already does.
- Counts use a separate `…One` key where English needs a singular.

Glossary for this phase:
- *margin note* is **页边笔记**.
- *comment* is **批注**, and *sticky note* is **便利贴** (existing).
- *Notes panel* is **笔记面板**.
- *figure* is **图**, *table* is **表**, and *figures* (figures and tables together) is **图表**.
- *skim* is **速读**.
- *cite* is **引用**, and *reference* (a bibliography entry) is **参考文献**.

Existing keys the work orders reuse (not repeated here):
- `app.copy`, `app.copied`, `app.cancel`, `app.close`, `history.undo`, `history.deletedAnnotation`.
- `notes.commentPlaceholder`, `annot.addNoteSelection`, `nav.tabPages`, `peek.pin`, `peek.jump`, `peek.page`, `inspector.detailsTitle`.
- `library.durationHours` and `library.durationMinutes`, for every `{time}` below.
- `glossary.tab`, `menu.readingAids`.

## Margin notes (WP2 entry points, WP7 surfaces)

| Key | English | 简体中文 |
| --- | --- | --- |
| `margin.toggle` | Notes in the margin | 页边笔记 |
| `aids.preview.marginNotes` | Your comments sit beside the passages they’re about. | 批注显示在对应段落旁边 |
| `ambience.paper.marginNotes` | Show notes in the margin | 在页边显示笔记 |
| `ambience.paper.marginNotesAuto` | Auto | 自动 |
| `ambience.paper.marginNotesTicks` | Ticks only | 仅显示标记 |
| `ambience.paper.marginNotesOff` | Off | 关闭 |
| `ambience.paper.marginNotesHint` | Auto shows notes where there’s room beside the page, and small ticks where there isn’t. | 页面旁有空间时显示笔记，空间不足时显示小标记 |
| `zoom.roomForNotes` | Make room for notes | 为笔记留出空间 |
| `zoom.roomForNotesHint` | Fit width and fit page leave room beside the page for margin notes | 适合宽度与适合页面会在页面旁留出笔记空间 |
| `margin.region` | Notes on page {page} | 第 {page} 页的笔记 |
| `margin.on` | On “{quote}” | 关于“{quote}” |
| `margin.onArea` | On an area of page {page} | 关于第 {page} 页的一块区域 |
| `margin.sticky` | Sticky note | 便利贴 |
| `margin.more` | +{count} more | 另有 {count} 条 |
| `margin.moreAria` | Show {count} more notes | 显示另外 {count} 条笔记 |
| `margin.fewer` | Show fewer | 收起 |
| `margin.readMore` | More | 展开 |
| `margin.edit` | Edit note | 编辑笔记 |
| `margin.editing` | Editing note. Press Esc to save. | 正在编辑笔记，按 Esc 保存 |
| `margin.menuAria` | Note actions | 笔记操作 |
| `margin.changeColor` | Change color | 更改颜色 |
| `margin.showInPanel` | Show in Notes panel | 在笔记面板中显示 |
| `margin.copy` | Copy note | 复制笔记 |
| `margin.delete` | Delete note | 删除笔记 |
| `margin.cleared` | Note removed. The highlight stays. | 已删除笔记，高亮仍保留 |
| `margin.tickAria` | Note: {text} | 笔记：{text} |
| `margin.stickyTickAria` | Sticky note: {text} | 便利贴：{text} |
| `margin.noRoom` | No room beside the page for notes | 页面旁没有足够空间显示笔记 |
| `margin.makeRoom` | Make room | 留出空间 |
| `margin.hint` | Write in the margin: select text, then press N. | 在页边写笔记：选中文字后按 N |
| `shortcuts.marginNotes` | Notes in the margin on or off | 开启或关闭页边笔记 |
| `shortcuts.marginNote` | Write a margin note on the selection | 为选中文字写页边笔记 |
| `shortcuts.nextMarginNote` | Next or previous margin note | 下一条或上一条页边笔记 |

## Figures (WP2 switcher, WP8 panel and follow tick)

| Key | English | 简体中文 |
| --- | --- | --- |
| `pages.switcher` | Pages view | 页面视图 |
| `figures.tab` | Figures | 图表 |
| `figures.open` | Show figures and tables | 显示图表 |
| `figures.filterLabel` | Show | 显示 |
| `figures.filter.all` | All | 全部 |
| `figures.filter.figures` | Figures {count} | 图 {count} |
| `figures.filter.tables` | Tables {count} | 表 {count} |
| `figures.filter.algorithms` | Algorithms {count} | 算法 {count} |
| `figures.kind.figure` | Figure {label} | 图 {label} |
| `figures.kind.table` | Table {label} | 表 {label} |
| `figures.kind.algorithm` | Algorithm {label} | 算法 {label} |
| `figures.listLabel` | Figures and tables | 图表列表 |
| `figures.tileAria` | {label}, page {page} | {label}，第 {page} 页 |
| `figures.pinAria` | Pin {label} beside the page | {label}：固定在页面旁 |
| `figures.finding` | Finding figures · page {page} of {total} | 正在查找图表 · 第 {page} / {total} 页 |
| `figures.empty` | No figures or tables found in this document | 本文档中未找到图表 |
| `figures.filterField` | Filter figures and tables | 筛选图表 |
| `figures.noMatch` | Nothing matches “{query}” | 没有与“{query}”匹配的图表 |
| `figures.follow` | Follow | 跟随 |
| `figures.followHint` | Marks this card when the passage you’re reading mentions it | 正在阅读的段落提到它时显示标记 |
| `figures.mentioned` | {label} is mentioned here | {label} 在此处被提及 |

## Citation ledger (WP9)

| Key | English | 简体中文 |
| --- | --- | --- |
| `ledger.citedOne` | Cited once | 被引用 1 次 |
| `ledger.citedTimes` | Cited {count} times | 被引用 {count} 次 |
| `ledger.notCited` | No citations found in the text | 正文中未找到引用 |
| `ledger.counting` | Counting citations… | 正在统计引用… |
| `ledger.position` | {index} of {count} | 第 {index} / {count} 处 |
| `ledger.previous` | Previous citation | 上一处引用 |
| `ledger.next` | Next citation | 下一处引用 |
| `ledger.keyHint` | Press , and . to step through citations | 按 , 和 . 逐处查看引用 |
| `ledger.copy` | Copy reference | 复制参考文献 |
| `ledger.arxivAria` | Open on arXiv (new tab) | 在 arXiv 打开（新标签页） |
| `ledger.doiAria` | Open the DOI (new tab) | 打开 DOI 链接（新标签页） |
| `ledger.scholar` | Google Scholar | Google 学术 |
| `ledger.scholarAria` | Search Google Scholar for this reference (new tab) | 在 Google 学术中搜索这篇参考文献（新标签页） |
| `ledger.scholarTitle` | Searches for “{query}” | 搜索“{query}” |

## Cite this paper (WP9)

| Key | English | 简体中文 |
| --- | --- | --- |
| `cite.title` | Cite this paper | 引用本文 |
| `cite.menu` | Cite this paper… | 引用本文… |
| `cite.type` | Type | 类型 |
| `cite.type.article` | Journal article | 期刊论文 |
| `cite.type.inproceedings` | Conference paper | 会议论文 |
| `cite.type.misc` | Preprint or other | 预印本或其他 |
| `cite.type.thesis` | Thesis | 学位论文 |
| `cite.type.book` | Book | 图书 |
| `cite.field.title` | Title | 标题 |
| `cite.field.authors` | Authors | 作者 |
| `cite.field.authorsHint` | Separate names with semicolons | 用分号分隔作者 |
| `cite.field.year` | Year | 年份 |
| `cite.field.venue` | Venue | 发表于 |
| `cite.field.volume` | Volume | 卷 |
| `cite.field.pages` | Pages | 页码 |
| `cite.field.doi` | DOI | DOI |
| `cite.field.arxiv` | arXiv | arXiv |
| `cite.field.url` | URL | 网址 |
| `cite.field.key` | Key | 引用键 |
| `cite.detected` | detected | 自动识别 |
| `cite.detectedAria` | {field}, detected from the document | {field}，从文档中自动识别 |
| `cite.format` | Format | 格式 |
| `cite.bibtex` | BibTeX | BibTeX |
| `cite.ris` | RIS | RIS |
| `cite.preview` | Citation preview | 引用预览 |
| `cite.copyAria` | Copy as {format} | 复制为 {format} |
| `cite.done` | Done | 完成 |
| `cite.reset` | Use detected details | 恢复自动识别 |
| `cite.reading` | Reading the first pages… | 正在读取前几页… |
| `cite.notHere` | This file isn’t on this device, so nothing could be detected. | 本机没有该文件，无法自动识别 |
| `cite.failed` | Couldn’t read this file. You can still fill in the details. | 无法读取该文件，仍可手动填写 |

## Skim (WP2 entry points, WP10 surfaces)

| Key | English | 简体中文 |
| --- | --- | --- |
| `skim.toggle` | Skim | 速读 |
| `aids.preview.skim` | Shows only headings, first sentences and captions, so you see the paper’s shape. | 只显示标题、段首句和图注，快速看清全文结构 |
| `skim.chip` | Skimming | 速读中 |
| `skim.exit` | Read (Esc) | 返回阅读 |
| `skim.on` | Skim on. Space moves to the next first sentence. | 速读已开启，按空格跳到下一个段首句 |
| `skim.off` | Skim off | 速读已关闭 |
| `skim.noText` | Some pages have no text to skim | 部分页面没有可速读的文字 |
| `skim.hint` | Space moves to the next first sentence. Click any paragraph to read from there. | 按空格跳到下一个段首句，点击任意段落即可从那里开始阅读 |
| `shortcuts.skim` | Skim on or off | 开启或关闭速读 |
| `shortcuts.skimStep` | While skimming: next or previous block | 速读时：下一处或上一处 |

## Paper overview (WP2 slot, WP11 content)

| Key | English | 简体中文 |
| --- | --- | --- |
| `overview.title` | About this document | 关于本文档 |
| `overview.andMore` | and {count} more | 等 {count} 人 |
| `overview.abstract` | Abstract | 摘要 |
| `overview.pages` | {count} pages | {count} 页 |
| `overview.pagesOne` | 1 page | 1 页 |
| `overview.sections` | {count} sections | {count} 个章节 |
| `overview.sectionsOne` | 1 section | 1 个章节 |
| `overview.figures` | {count} figures | {count} 幅图 |
| `overview.figuresOne` | 1 figure | 1 幅图 |
| `overview.tables` | {count} tables | {count} 张表 |
| `overview.tablesOne` | 1 table | 1 张表 |
| `overview.references` | {count} references | {count} 篇参考文献 |
| `overview.referencesOne` | 1 reference | 1 篇参考文献 |
| `overview.terms` | {count} terms | {count} 个术语 |
| `overview.termsOne` | 1 term | 1 个术语 |
| `overview.countsLabel` | In this document | 文档内容 |
| `overview.timeTotal` | About {time} at your pace | 按你的速度约需 {time} |
| `overview.timeLeft` | About {time} left at your pace | 按你的速度还需约 {time} |
| `overview.skim` | Skim this paper | 速读本文 |
| `overview.file` | {size} · PDF {version} · added {date} | {size} · PDF {version} · 加入于 {date} |
| `overview.fileNoVersion` | {size} · added {date} | {size} · 加入于 {date} |

## Release (WP12)

| Key | English | 简体中文 |
| --- | --- | --- |
| `whatsNew.title` *(WP12)* | Think on the page | 在页面上思考 |
| `whatsNew.body` *(WP12)* | Your comments now sit in the margin beside their passages. Browse every figure in Pages › Figures, follow a reference through the paper, cite it in one step, and press Shift + S to skim. | 批注现在显示在对应段落旁的页边。可在“页面 › 图表”中浏览所有图表，逐处查看一篇参考文献在文中的引用，一步生成引用，按 Shift + S 速读全文 |

**Total:** 130 new keys, and 2 existing keys changed at release.
