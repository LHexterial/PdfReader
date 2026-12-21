# Phase 29 · Strings (en / zh-CN)

Every new or changed string for Phase 29. **WP0 adds all of them** to `src/i18n/en.ts` and `src/i18n/zh-CN.ts`, in
the namespaces below. Only WP10 changes the two `whatsNew.*` values. Nobody else edits the i18n files (brief §4.8).

Rules (style guide §13):
- Chinese UI strings never end with `。`.
- `{name}` placeholders are filled by the caller. Numbers, dates, months and percentages are formatted with `Intl`.
- The Chinese UI calls the Library **书架**, so the shelf *view* is **书脊** (beside 列表 and 网格), and "not on
  this device" is **不在本机**, as elsewhere in the app.
- Keys in *italics* already exist. Their value changes in this phase.
- The **Used by** column names the work order that renders the string. The copy-fidelity test (WP0) parses this
  file, so keep the table shape: four columns, one key per row, the key in backticks.
- No string anywhere mentions a streak, consecutive days, a missed day or a goal kept (plan D11). WP0's guard
  fails on `streak`, `in a row`, `consecutive`, `missed`, `连续`, `断签` and `打卡` in the Phase 29 keys.

**Reused, not new:**

| Existing key | Used for |
| --- | --- |
| `library.durationHours`, `library.durationMinutes`, `library.durationUnderMinute` | Calendar month line and day rows |
| `library.notHere`, `library.filter.notHere` | Not-on-this-device panes and ghost spines |
| `library.dropToOpen`, `library.reattached` | Reattaching a file on a ghost spine or a missing pane |
| `library.log.pages`, `library.log.pagesOne` | The `{pages}` part of the calendar's day rows |
| `history.undo` | Layout and connection toasts |

## Connections: peek row, bibliography marks (W2)

| Key | English | 简体中文 | Used by |
| --- | --- | --- | --- |
| `links.onDesk` | On your desk | 已在你的书桌上 | WP4 |
| `links.matchedByTitle` | Matched by title | 按标题匹配 | WP4, WP5 |
| `links.open` | Open | 打开 | WP4, WP5 |
| `links.openBeside` | Open beside | 在旁边打开 | WP4, WP5 |
| `links.openBesideReplaces` | Replaces the pane showing {title} | 将替换显示“{title}”的窗格 | WP4, WP5 |
| `links.notHere` | Not on this device | 不在本机 | WP4, WP5 |
| `links.showInLibrary` | Show in Library | 在书架中显示 | WP4, WP5 |
| `links.progress` | p. {page} / {total} | 第 {page} / {total} 页 | WP4, WP5, WP7 |
| `links.finished` | Finished | 已读完 | WP4, WP5, WP7 |
| `links.markAria` | On your desk: {title} | 已在你的书桌上：{title} | WP4 |
| `links.markDetail` | Open · Open beside | 打开 · 在旁边打开 | WP4 |

## Connections: details line, float, Library (W3)

| Key | English | 简体中文 | Used by |
| --- | --- | --- | --- |
| `links.aboutLead` | On your desk | 书桌上 | WP5 |
| `links.citesCount` | Cites {count} | 引用 {count} 篇 | WP5 |
| `links.citedByCount` | Cited by {count} | 被 {count} 篇引用 | WP5 |
| `links.floatTitle` | Connections | 文献关联 | WP5 |
| `links.cites` | Cites ({count}) | 引用（{count}） | WP5 |
| `links.citedBy` | Cited by ({count}) | 被引（{count}） | WP5 |
| `links.none` | None of your papers cite this one yet | 你的文献里还没有引用这篇的 | WP5 |
| `links.noneCites` | This paper cites none of your papers yet | 这篇还没有引用你的其他文献 | WP5 |
| `links.refAt` | p. {page} | 第 {page} 页 | WP5 |
| `links.refAtAria` | Show the reference on page {page} | 查看第 {page} 页的参考文献 | WP5 |
| `links.more` | +{count} | +{count} | WP5 |
| `links.countTip` | Cites {cites} · Cited by {citedBy} on your desk | 书桌上：引用 {cites} 篇 · 被 {citedBy} 篇引用 | WP5, WP7 |
| `links.countAria` | {count} connections on your desk | 书桌上有 {count} 个关联 | WP5 |
| `links.showConnections` | Show connections | 显示关联 | WP1, WP5 |
| `links.filterChip` | Connected to: {title} | 相关：{title} | WP5 |
| `links.clearFilter` | Clear filter | 清除筛选 | WP5 |

## Desk layouts (W4)

| Key | English | 简体中文 | Used by |
| --- | --- | --- | --- |
| `layouts.title` | Desk layouts | 书桌布局 | WP6 |
| `layouts.libraryButton` | Layouts | 布局 | WP1, WP6 |
| `layouts.save` | Save layout… | 保存书桌布局… | WP1, WP6 |
| `layouts.dialogTitle` | Save desk layout | 保存书桌布局 | WP6 |
| `layouts.name` | Name | 名称 | WP6 |
| `layouts.defaultName` | {title} + {count} | {title} + {count} | WP6 |
| `layouts.positions` | Remember reading positions | 记住阅读位置 | WP6 |
| `layouts.positionsHint` | When off, each document opens where you last read it | 关闭时，每篇文档在你上次读到的位置打开 | WP6 |
| `layouts.saveButton` | Save | 保存 | WP6 |
| `layouts.update` | Update “{name}” | 更新“{name}” | WP6 |
| `layouts.saveAsNew` | Save as new | 另存为新布局 | WP6 |
| `layouts.duplicateName` | A layout with this name already exists | 已有同名布局 | WP6 |
| `layouts.nameTooLong` | Use 40 characters or fewer | 请不超过 40 个字符 | WP6 |
| `layouts.full` | You can keep up to 24 layouts. Remove one to save another | 最多保存 24 个布局，删除一个后才能再保存 | WP6 |
| `layouts.saved` | Saved {name} | 已保存 {name} | WP6 |
| `layouts.updated` | Updated {name} | 已更新 {name} | WP6 |
| `layouts.opened` | Opened {name} | 已打开 {name} | WP6 |
| `layouts.removed` | Removed {name} | 已删除 {name} | WP6 |
| `layouts.all` | All layouts… | 全部布局… | WP1, WP6 |
| `layouts.manage` | Manage layouts… | 管理布局… | WP1, WP6 |
| `layouts.rename` | Rename | 重命名 | WP6 |
| `layouts.duplicate` | Duplicate | 创建副本 | WP6 |
| `layouts.copyName` | {name} copy | {name} 副本 | WP6 |
| `layouts.remove` | Remove | 删除 | WP6 |
| `layouts.moveUp` | Move up | 上移 | WP6 |
| `layouts.moveDown` | Move down | 下移 | WP6 |
| `layouts.documents` | {count} documents | {count} 篇文档 | WP6 |
| `layouts.documentsOne` | 1 document | 1 篇文档 | WP6 |
| `layouts.updatedAt` | Updated {date} | 更新于 {date} | WP6 |
| `layouts.emptyTitle` | No saved layouts | 还没有保存的布局 | WP6 |
| `layouts.empty` | Save the windows you have open, and come back to them in one step | 保存当前打开的窗口，下次一步回到这里 | WP6 |
| `layouts.diagramAria` | {count} panes: {titles} | {count} 个窗格：{titles} | WP6 |
| `layouts.activePane` | active | 当前 | WP6 |

## Shelf (W5)

| Key | English | 简体中文 | Used by |
| --- | --- | --- | --- |
| `library.viewShelf` | Shelf | 书脊 | WP1, WP7 |
| `shelf.gridLabel` | Bookshelf | 书脊视图 | WP7 |
| `shelf.rowLabel` | Shelf {n} | 第 {n} 层 | WP7 |
| `shelf.pages` | {count} p | {count} 页 | WP7 |
| `shelf.tipProgress` | p. {page} / {total} · {percent} | 第 {page} / {total} 页 · {percent} | WP7 |
| `shelf.highlights` | {count} highlights | {count} 处划线 | WP7 |
| `shelf.highlightsOne` | 1 highlight | 1 处划线 | WP7 |
| `shelf.mark.pinned` | Pinned | 已置顶 | WP7 |
| `shelf.mark.today` | Today | 今天 | WP7 |
| `shelf.mark.week` | This week | 本周 | WP7 |
| `shelf.mark.month` | Earlier in {month} | {month}早些时候 | WP7 |
| `shelf.mark.range` | {from} – {to} | {from} – {to} | WP7 |
| `palette.showShelf` | Show the Library as a shelf | 以书脊方式显示书架 | WP1 |

## Reading calendar (W6)

| Key | English | 简体中文 | Used by |
| --- | --- | --- | --- |
| `calendar.title` | Reading log | 阅读记录 | WP1, WP8 |
| `calendar.previous` | Previous month | 上个月 | WP8 |
| `calendar.next` | Next month | 下个月 | WP8 |
| `calendar.month` | {time} · {count} documents | {time} · {count} 篇文档 | WP8 |
| `calendar.monthOne` | {time} · 1 document | {time} · 1 篇文档 | WP8 |
| `calendar.dayAria` | {date}, {time}, {count} documents | {date}，{time}，{count} 篇文档 | WP8 |
| `calendar.dayAriaOne` | {date}, {time}, 1 document | {date}，{time}，1 篇文档 | WP8 |
| `calendar.dayAriaNone` | {date}, no reading recorded | {date}，没有阅读记录 | WP8 |
| `calendar.row` | {start}–{end} · {time} · {pages} | {start}–{end} · {time} · {pages} | WP8 |
| `calendar.noneDay` | No reading recorded | 这天没有阅读记录 | WP8 |
| `calendar.emptyTitle` | Nothing recorded yet | 还没有记录 | WP8 |
| `calendar.empty` | Reading time appears here as you read | 开始阅读后，这里会记下你的阅读时间 | WP8 |
| `calendar.allReading` | All reading | 全部阅读记录 | WP8 |
| `palette.readingCalendar` | Reading log for all documents | 全部文档的阅读记录 | WP1 |

## Command palette and shortcuts (WP1 registers these)

| Key | English | 简体中文 | Used by |
| --- | --- | --- | --- |
| `palette.saveLayout` | Save desk layout… | 保存书桌布局… | WP1 |
| `palette.openLayout` | Open layout: {name} | 打开布局：{name} | WP1 |
| `palette.connections` | Connections of this paper | 这篇论文的文献关联 | WP1 |
| `shortcuts.saveLayout` | Save desk layout | 保存书桌布局 | WP10 |
| `shortcuts.peekOpen` | In a reference preview: open the paper on your desk | 在参考文献预览中：打开书桌上的这篇论文 | WP10 |
| `shortcuts.peekOpenBeside` | In a reference preview: open it beside | 在参考文献预览中：在旁边打开 | WP10 |

## Release (WP10 changes values only)

| Key | English | 简体中文 | Used by |
| --- | --- | --- | --- |
| *`whatsNew.title`* | Research desk | 研究书桌 | WP10 |
| *`whatsNew.body`* | Your papers know each other now: a reference you already have shows On your desk, with Open beside. Save your windows as a desk layout, see your Library as a shelf, and look back over a month of reading. | 你的文献现在互相认识了：已有的参考文献会显示“已在你的书桌上”，并可在旁边打开。还可以把窗口保存为书桌布局，以书脊方式浏览书架，并回看一个月的阅读记录 | WP10 |
