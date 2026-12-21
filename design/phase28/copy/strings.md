# Phase 28 · Strings (en / zh-CN)

Every new or changed string for Phase 28. **WP0 adds all of them** to `src/i18n/en.ts` and `src/i18n/zh-CN.ts`, in
the namespaces below. Only WP13 changes the two `whatsNew.*` values. Nobody else edits the i18n files (brief §4.8).

Rules (style guide §13):
- Chinese UI strings never end with `。`.
- `{name}` placeholders are filled by the caller, and numbers are formatted with `Intl.NumberFormat`.
- Keys in *italics* already exist. Their value changes in this phase.
- The **Used by** column names the work order that renders the string. The copy-fidelity test (WP0) parses this
  file, so keep the table shape: four columns, one key per row, the key in backticks.

## Tooltips (W1)

| Key | English | 简体中文 | Used by |
| --- | --- | --- | --- |
| `tip.firstPage` | Already on the first page | 已是第一页 | WP2 |
| `tip.lastPage` | Already on the last page | 已是最后一页 | WP2 |
| `tip.minZoom` | Minimum zoom reached | 已缩至最小 | WP2 |
| `tip.maxZoom` | Maximum zoom reached | 已放至最大 | WP2 |
| `tip.noUndo` | Nothing to undo | 没有可撤销的操作 | WP2 |
| `tip.noRedo` | Nothing to redo | 没有可重做的操作 | WP2 |
| `tip.disabledNoDocument` | Open a document first | 请先打开文档 | WP2 |
| `tip.openNote` | Open note | 打开笔记 | WP10 |
| `tip.moreLines` | {count} more lines | 还有 {count} 行 | WP10 |

## Sentence and paragraph selection (W2)

| Key | English | 简体中文 | Used by |
| --- | --- | --- | --- |
| `select.unitWord` | Word | 单词 | WP3 |
| `select.unitSentence` | Sentence | 句子 | WP3 |
| `select.unitParagraph` | Paragraph | 段落 | WP3 |
| `select.grow` | Select more | 扩大选择 | WP1 |
| `select.shrink` | Select less | 缩小选择 | WP1 |
| `shortcuts.selectUnits` | Select a sentence (3 clicks) or paragraph (4 clicks) | 选中整句（三击）或整段（四击） | WP13 |
| `shortcuts.growSelection` | Grow or shrink the selection | 扩大或缩小选择 | WP13 |

## Margin-map scrub (W3) and search ticks (W12)

| Key | English | 简体中文 | Used by |
| --- | --- | --- | --- |
| `scrub.page` | p. {page} / {total} | 第 {page} / {total} 页 | WP6 |
| `scrub.printed` | printed {label} | 印刷页码 {label} | WP6 |
| `scrub.loading` | Preparing preview | 正在准备预览 | WP6 |
| `scrub.cancelled` | Back where you were | 已回到原处 | WP6 |
| `scrub.hint` | Drag the margin map to preview where you will land | 拖动边缘地图，预览将要到达的位置 | WP6 |
| `marginMap.current` | Current match {n} of {total} | 当前匹配 第 {n} / {total} 处 | WP6 |
| `marginMap.placeholder` | Placeholder {n} | 夹页条 {n} | WP6 |

## Second pass (W4)

| Key | English | 简体中文 | Used by |
| --- | --- | --- | --- |
| `pass.start` | Second pass | 回看批注 | WP1 |
| `pass.chip` | Second pass · {n} of {total} | 回看批注 · 第 {n} / {total} 处 | WP9 |
| `pass.allColors` | All colours | 全部颜色 | WP9 |
| `pass.colorsCount` | {count} colours | {count} 种颜色 | WP9 |
| `pass.filter` | Show colours | 显示颜色 | WP9 |
| `pass.empty` | No highlights yet | 还没有划线 | WP9 |
| `pass.emptyFiltered` | No highlights in these colours | 这些颜色下没有划线 | WP9 |
| `pass.leave` | Read (Esc) | 继续阅读（Esc） | WP9 |
| `pass.on` | Second pass on. Space moves to your next mark. | 回看批注已开启，按空格前往下一处标注 | WP9 |
| `pass.off` | Second pass off | 回看批注已关闭 | WP9 |
| `pass.stopAria` | Mark {n} of {total}, page {page}: {text} | 第 {n} / {total} 处标注，第 {page} 页：{text} | WP9 |
| `pass.hint` | Space walks through your marks in reading order. Esc returns to reading there. | 按空格按阅读顺序逐处查看标注，按 Esc 在当前位置继续阅读 | WP9 |
| `aids.preview.secondPass` | Dims the page except your own highlights, and walks you through them. | 除你自己的标注外淡化页面，并带你逐处回看 | WP1 |
| `shortcuts.secondPass` | Second pass through your highlights | 回看批注 | WP13 |

## Colour meanings (W5)

| Key | English | 简体中文 | Used by |
| --- | --- | --- | --- |
| `meanings.title` | Highlight colours | 划线颜色 | WP8 |
| `meanings.description` | Give the five colours your own meanings. Used in tooltips, Notes, exports and second pass. | 为五种颜色设定你自己的含义，用于提示框、笔记、导出与回看批注 | WP8 |
| `meanings.placeholder` | Add a meaning | 添加含义 | WP8 |
| `meanings.fieldAria` | Meaning of {color} | {color}的含义 | WP8 |
| `meanings.suggest` | Use Claim · Method · Result · Question · Term | 使用 观点 · 方法 · 结果 · 疑问 · 术语 | WP8 |
| `meanings.suggestion1` | Claim | 观点 | WP8 |
| `meanings.suggestion2` | Method | 方法 | WP8 |
| `meanings.suggestion3` | Result | 结果 | WP8 |
| `meanings.suggestion4` | Question | 疑问 | WP8 |
| `meanings.suggestion5` | Term | 术语 | WP8 |
| `meanings.duplicate` | Already used for {color} | 已用于{color} | WP8 |
| `meanings.tooLong` | Up to 24 characters | 最多 24 个字符 | WP8 |
| `meanings.edit` | Edit meanings… | 编辑颜色含义… | WP8 |
| `meanings.colorWithMeaning` | {color} · {meaning} | {color} · {meaning} | WP8 |
| `meanings.hintLine` | {key} {meaning} | {key} {meaning} | WP8 |
| `meanings.groupExport` | Group by meaning | 按含义分组 | WP8 |
| `meanings.other` | Other | 其他 | WP8 |
| `meanings.pdfSubject` | Write meanings into exported PDFs | 将含义写入导出的 PDF | WP8 |

## Lookup history (W6)

| Key | English | 简体中文 | Used by |
| --- | --- | --- | --- |
| `lookups.heading` | Recent lookups | 最近查词 | WP11 |
| `lookups.passages` | Passages this session | 本次翻译的段落 | WP11 |
| `lookups.today` | Today | 今天 | WP11 |
| `lookups.yesterday` | Yesterday | 昨天 | WP11 |
| `lookups.earlier` | Earlier | 更早 | WP11 |
| `lookups.where` | {document} · p. {page} | {document} · 第 {page} 页 | WP11 |
| `lookups.count` | ×{count} | ×{count} | WP11 |
| `lookups.countAria` | Looked up {count} times | 已查过 {count} 次 | WP11 |
| `lookups.times` | Looked up {count} times | 已查过 {count} 次 | WP11 |
| `lookups.save` | Save word | 收藏生词 | WP11 |
| `lookups.saved` | Saved | 已收藏 | WP11 |
| `lookups.jump` | Go to passage | 前往原文 | WP11 |
| `lookups.remove` | Remove from history | 从记录中删除 | WP11 |
| `lookups.removed` | Removed from lookup history | 已从查词记录中删除 | WP11 |
| `lookups.more` | More actions | 更多操作 | WP11 |
| `lookups.clear` | Clear lookup history | 清除查词记录 | WP11 |
| `lookups.cleared` | Lookup history cleared | 已清除查词记录 | WP11 |
| `lookups.empty` | Words you look up appear here, so you can find them again | 查过的词会出现在这里，方便再次找到 | WP11 |
| `lookups.documentGone` | {document} (not in your Library) | {document}（不在书架中） | WP11 |
| `lookups.palette` | Lookup history | 查词记录 | WP1 |
| `lookups.keep` | Keep lookup history | 保留查词记录 | WP11 |
| `lookups.keepHint` | Stored on this device only. Never synced. | 仅保存在本机，不会同步 | WP11 |
| *`backup.includeReadingStats`* | Include reading statistics and lookup history | 包含阅读统计与查词记录 | WP0 (changed value) |

## Placeholders (W7)

| Key | English | 简体中文 | Used by |
| --- | --- | --- | --- |
| `placeholder.drop` | Drop placeholder | 放置夹页条 | WP1 |
| `placeholder.lift` | Lift placeholder | 取下夹页条 | WP5 |
| `placeholder.liftShort` | Lift | 取下 | WP5 |
| `placeholder.next` | Next placeholder | 下一个夹页条 | WP1 |
| `placeholder.previous` | Previous placeholder | 上一个夹页条 | WP1 |
| `placeholder.goTo` | Go to placeholder {n} | 前往夹页条 {n} | WP1 |
| `placeholder.clear` | Clear placeholders | 清除夹页条 | WP1 |
| `placeholder.menu` | Placeholders | 夹页条 | WP5 |
| `placeholder.name` | Placeholder {n} | 夹页条 {n} | WP5 |
| `placeholder.tip` | Placeholder {n} · p. {page} | 夹页条 {n} · 第 {page} 页 | WP5 |
| `placeholder.dropped` | Placeholder {n} | 已放置夹页条 {n} | WP5 |
| `placeholder.moved` | Placeholder {n} moved here | 夹页条 {n} 已移到这里 | WP5 |
| `placeholder.lifted` | Placeholder {n} lifted | 已取下夹页条 {n} | WP5 |
| `placeholder.cleared` | Placeholders cleared | 已清除夹页条 | WP5 |
| `placeholder.none` | No placeholders. Press M to keep your place. | 没有夹页条，按 M 记住当前位置 | WP5 |
| `shortcuts.placeholderDrop` | Drop or lift a placeholder | 放置或取下夹页条 | WP13 |
| `shortcuts.placeholderGo` | Next / previous placeholder | 下一个 / 上一个夹页条 | WP13 |

## Smart page input (W8)

| Key | English | 简体中文 | Used by |
| --- | --- | --- | --- |
| `pageFinder.label` | Go to page, label, section or figure | 跳转到页码、页签、章节或图表 | WP4 |
| `pageFinder.placeholder` | Type a page, a printed label, a section or a figure | 输入页码、印刷页码、章节或图表 | WP4 |
| `pageFinder.page` | Page {page} | 第 {page} 页 | WP4 |
| `pageFinder.printed` | p. {label} (printed) | 第 {label} 页（印刷页码） | WP4 |
| `pageFinder.file` | Page {page} of the file | 文件第 {page} 页 | WP4 |
| `pageFinder.relative` | {delta} pages from here | 距此 {delta} 页 | WP4 |
| `pageFinder.percent` | {percent} through the document | 文档的 {percent} 处 | WP4 |
| `pageFinder.end` | Last page | 末页 | WP4 |
| `pageFinder.figure` | Figure {label} | 图 {label} | WP4 |
| `pageFinder.table` | Table {label} | 表 {label} | WP4 |
| `pageFinder.equation` | Equation ({label}) | 式 ({label}) | WP4 |
| `pageFinder.section` | §{number} {title} | §{number} {title} | WP4 |
| `pageFinder.looking` | Looking for {label}… | 正在查找 {label}… | WP4 |
| `pageFinder.none` | Nothing matches “{query}” | 没有与“{query}”匹配的位置 | WP4 |
| `pageFinder.outOfRange` | This document has {count} pages | 本文档共 {count} 页 | WP4 |
| `pageFinder.results` | {count} places | {count} 个位置 | WP4 |

## Drag out as a quote (W9)

| Key | English | 简体中文 | Used by |
| --- | --- | --- | --- |
| `dragQuote.handle` | Drag to quote | 拖出为引文 | WP7 |
| `dragQuote.source` | {title}, p. {page} | {title}，第 {page} 页 | WP7 |

## Ink, review stack (W10, W11)

No new strings. Deleting a highlight keeps today's feedback and Undo (`history.undo`). The review stack reuses the
grade labels and `review.undo`.

## Command palette and Reading aids (WP1 registers these)

| Key | English | 简体中文 | Used by |
| --- | --- | --- | --- |
| `palette.secondPass` | Second pass through my highlights | 回看我的批注 | WP1 |
| `palette.dropPlaceholder` | Drop placeholder here | 在此放置夹页条 | WP1 |
| `palette.goToPlaceholder` | Go to placeholder {n} | 前往夹页条 {n} | WP1 |
| `palette.clearPlaceholders` | Clear placeholders | 清除夹页条 | WP1 |
| `palette.lookupHistory` | Lookup history | 查词记录 | WP1 |
| `palette.editMeanings` | Edit highlight colour meanings | 编辑划线颜色含义 | WP1 |
| `palette.goTo` | Go to page, section or figure… | 跳转到页码、章节或图表… | WP1 |

## Release (WP13 changes values only)

| Key | English | 简体中文 | Used by |
| --- | --- | --- | --- |
| *`whatsNew.title`* | Reading craft | 阅读手艺 | WP13 |
| *`whatsNew.body`* | Triple-click selects a sentence. Press Shift + H for a second pass through your highlights, M to keep your place, and type a section or a figure into the page field. Your colours can mean something now. | 三击即可选中整句；按 Shift + H 回看你的批注，按 M 夹住当前位置，在页码框中输入章节或图表即可跳转；划线颜色现在也可以有含义了 | WP13 |
