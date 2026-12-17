# Phase 23 · Every new string

Written by the design lead before implementation. WP0 adds every row to `src/i18n/en.ts` and `src/i18n/zh-CN.ts` with **exactly** these values. `tests/phase23Assets.test.ts` parses this file and checks each row. Rows marked *(WP11)* change existing keys at release and are skipped by that test until then.

Conventions (style guide §13): sentence case; curly quotes; `…` only for commands that open a dialog or ask for more input; toasts end with `.` in English and nothing in Chinese; no `。` at the end of any Chinese string; a space between CJK and Latin letters or digits; `{name}` placeholders are filled by the caller. Sizes arrive pre-formatted (`186 MB`), percentages too (`62%`), and relative dates come from the existing `lastOpenedLabel()`. Counts use a separate `…One` key where English needs a singular. The Chinese for *Library* is **书架** and for *collection* is **分组** throughout (style guide §13.5 gains both, WP11).

Existing keys the work orders reuse, not repeated here: `app.cancel`, `app.delete`, `app.copied`, `history.undo`, `nav.clearSearch`, `welcome.finished`, `welcome.recentHeading`, `annot.copyAsQuote`, `palette.groupBookmarks`, `vocab.pageShort`, the `welcome.relative.*` units.

## Desk (WP6)

| Key | English | 简体中文 |
| --- | --- | --- |
| `library.link` | Library · {count} | 书架 · {count} |
| `library.linkAria` | Open the library, {count} documents | 打开书架，共 {count} 篇文档 |
| `library.moreInLibrary` | {count} more in the Library | 书架里还有 {count} 篇 |
| `library.moreInLibraryOne` | 1 more in the Library | 书架里还有 1 篇 |

## Library view (WP6)

| Key | English | 简体中文 |
| --- | --- | --- |
| `library.title` | Library | 书架 |
| `library.back` | Desk | 书桌 |
| `library.backAria` | Back to the desk | 返回书桌 |
| `library.search` | Search the library | 搜索书架 |
| `library.viewLabel` | View | 视图 |
| `library.viewList` | List | 列表 |
| `library.viewGrid` | Grid | 网格 |
| `library.listLabel` | Documents | 文档 |
| `library.count` | {count} documents | {count} 篇文档 |
| `library.countOne` | 1 document | 1 篇文档 |
| `library.sortButton` | Sort: {sort} | 排序：{sort} |
| `library.sort.recent` | Recently read | 最近阅读 |
| `library.sort.progress` | Progress | 阅读进度 |
| `library.sort.time` | Time read | 阅读时长 |
| `library.sort.name` | Name | 名称 |
| `library.sort.due` | Words due | 待复习生词 |
| `library.sort.added` | Date added | 加入时间 |
| `library.filtersLabel` | Show only | 只显示 |
| `library.filter.inProgress` | In progress | 在读 |
| `library.filter.finished` | Finished | 已读完 |
| `library.filter.notHere` | Not on this device | 不在本机 |
| `library.cacheUse` | {used} of {total} used on this device | 本机已用 {used}，上限 {total} |
| `library.empty.filtered` | No documents match these filters | 没有符合筛选条件的文档 |
| `library.empty.search` | Nothing in the library matches “{query}” | 书架里没有与“{query}”匹配的内容 |
| `library.empty.collection` | Drag documents here, or use Collections… on a card | 把文档拖到这里，或在文档卡片上选择“分组…” |
| `library.empty.pinned` | Press P on a document to keep it at the top | 在文档上按 P，即可置顶 |
| `library.clearFilters` | Clear filters | 清除筛选 |

## Cards (WP6)

| Key | English | 简体中文 |
| --- | --- | --- |
| `library.progress` | {percent} read | 已读 {percent} |
| `library.timeOnDevice` | {time} on this device | 本机阅读 {time} |
| `library.timeNone` | Not read on this device yet | 尚未在本机阅读 |
| `library.durationHours` | {hours} h {minutes} min | {hours} 小时 {minutes} 分钟 |
| `library.durationMinutes` | {minutes} min | {minutes} 分钟 |
| `library.durationUnderMinute` | under a minute | 不到 1 分钟 |
| `library.notes` | {count} notes | {count} 条笔记 |
| `library.notesOne` | 1 note | 1 条笔记 |
| `library.words` | {count} words | {count} 个生词 |
| `library.wordsOne` | 1 word | 1 个生词 |
| `library.due` | {count} due | {count} 个待复习 |
| `library.kept` | Kept on this device | 保留在本机 |
| `library.notHere` | Not on this device · open or drop the file to continue | 不在本机 · 打开或拖入原文件即可继续 |
| `library.pinnedAria` | {name}, pinned | {name}，已置顶 |
| `library.menuAria` | More for {name} | “{name}”的更多操作 |

## Card menu and selection (WP6)

| Key | English | 简体中文 |
| --- | --- | --- |
| `library.menu.open` | Open | 打开 |
| `library.menu.openSplit` | Open in split window | 在分屏窗口中打开 |
| `library.menu.openFile` | Open file… | 打开文件… |
| `library.menu.pin` | Pin | 置顶 |
| `library.menu.unpin` | Unpin | 取消置顶 |
| `library.menu.collections` | Collections… | 分组… |
| `library.menu.keep` | Keep on this device | 保留在本机 |
| `library.menu.log` | Reading log | 阅读记录 |
| `library.menu.remove` | Remove from library | 从书架移除 |
| `library.selected` | {count} selected | 已选 {count} 篇 |
| `library.selection.clear` | Clear selection | 取消选择 |
| `library.removed` | Removed {name} from the library. | 已从书架移除“{name}” |
| `library.removedMany` | Removed {count} documents from the library. | 已从书架移除 {count} 篇文档 |

## Reading log (WP6)

| Key | English | 简体中文 |
| --- | --- | --- |
| `library.log.title` | Reading log | 阅读记录 |
| `library.log.pages` | {count} pages | {count} 页 |
| `library.log.pagesOne` | 1 page | 1 页 |
| `library.log.showAll` | Show all {count} | 显示全部 {count} 条 |
| `library.log.note` | Reading sessions stay on this device | 阅读记录只保存在本机 |
| `library.log.empty` | No reading sessions on this device yet | 本机还没有阅读记录 |

## Collections (WP7)

| Key | English | 简体中文 |
| --- | --- | --- |
| `library.tab.all` | All | 全部 |
| `library.tab.pinned` | Pinned | 置顶 |
| `library.tab.aria` | {name}, {count} documents | {name}，{count} 篇文档 |
| `library.collections.label` | Collections | 分组 |
| `library.collections.new` | New collection | 新建分组 |
| `library.collections.newName` | New collection name | 新分组名称 |
| `library.collections.rename` | Rename | 重命名 |
| `library.collections.moveLeft` | Move left | 左移 |
| `library.collections.moveRight` | Move right | 右移 |
| `library.collections.delete` | Delete collection… | 删除分组… |
| `library.collections.deleteTitle` | Delete “{name}”? | 删除“{name}”？ |
| `library.collections.deleteBody` | The documents in it stay in the library. | 其中的文档仍会留在书架上 |
| `library.collections.duplicate` | There is already a collection called “{name}” | 已有名为“{name}”的分组 |
| `library.collections.limit` | You can have up to 32 collections | 最多可以创建 32 个分组 |
| `library.collections.docLimit` | A document can be in up to 12 collections | 一篇文档最多可加入 12 个分组 |
| `library.collections.popover` | Collections for {name} | “{name}”的分组 |
| `library.collections.popoverMany` | Collections for {count} documents | {count} 篇文档的分组 |
| `library.collections.added` | Added to {collection}. | 已加入“{collection}” |
| `library.collections.addedMany` | Added {count} documents to {collection}. | 已将 {count} 篇文档加入“{collection}” |

## Ghost cards and keeping files (WP8)

| Key | English | 简体中文 |
| --- | --- | --- |
| `library.dropToOpen` | Drop to open {name} | 松开以打开“{name}” |
| `library.differentFile` | This is a different file | 这是另一个文件 |
| `library.differentFileBody` | {file} doesn’t match {name}. Open it as a new document? | “{file}”与“{name}”不是同一个文件。要作为新文档打开吗？ |
| `library.openAsNew` | Open as a new document | 作为新文档打开 |
| `library.reattached` | {name} is back on this device. | “{name}”已回到本机 |
| `library.keptEvicted` | {name} was removed from this device to make room. Its notes and words stay. | 为腾出空间，已从本机移除“{name}”的文件，笔记和生词仍在 |

## Desk search (WP9)

| Key | English | 简体中文 |
| --- | --- | --- |
| `search.scopesLabel` | Search in | 搜索范围 |
| `search.scope.commands` | Commands | 命令 |
| `search.scope.everything` | Everything | 全部 |
| `search.scope.document` | This document | 本文档 |
| `search.scope.notes` | Notes | 笔记 |
| `search.scope.words` | Words | 生词 |
| `search.scope.fullText` | Full text | 全文 |
| `search.scopeAnnounce` | Searching {scope} | 正在搜索：{scope} |
| `search.placeholder.everything` | Search notes, words, terms and full text… | 搜索笔记、生词、术语和全文… |
| `search.placeholder.document` | Search this document… | 在本文档中搜索… |
| `search.placeholder.notes` | Search highlights and notes… | 搜索高亮和笔记… |
| `search.placeholder.words` | Search saved words and their sentences… | 搜索生词及其例句… |
| `search.placeholder.fullText` | Search the text of every indexed document… | 搜索所有已索引文档的正文… |
| `search.group.notes` | Notes | 笔记 |
| `search.group.words` | Words | 生词 |
| `search.group.terms` | Terms | 术语 |
| `search.group.headings` | Headings | 标题 |
| `search.group.documents` | Documents | 文档 |
| `search.group.fullText` | Full text | 全文 |
| `search.group.recent` | Recent searches | 最近搜索 |
| `search.fullTextCount` | {count} in {documents} documents | {documents} 篇文档中共 {count} 处 |
| `search.fullTextCountOne` | {count} in 1 document | 1 篇文档中共 {count} 处 |
| `search.showAll` | Show all {count} | 显示全部 {count} 条 |
| `search.yourNote` | your note: | 你的笔记： |
| `search.folio` | {title} · p. {page} | {title} · 第 {page} 页 |
| `search.indexing` | Indexing {done} of {total} documents | 正在建立索引 {done} / {total} |
| `search.fullTextOff` | Full text is off | 全文搜索已关闭 |
| `search.turnOn` | Turn on | 开启 |
| `search.nothingFound` | Nothing found for “{query}” | 没有找到“{query}” |
| `search.whyOff` | Full text is off, so only notes, words, terms, bookmarks and headings were searched | 全文搜索已关闭，只搜索了笔记、生词、术语、书签和标题 |
| `search.whyIndexing` | {count} documents aren’t indexed yet | 还有 {count} 篇文档尚未建立索引 |
| `search.whyIndexingOne` | 1 document isn’t indexed yet | 还有 1 篇文档尚未建立索引 |
| `search.partial` | Only the first {pages} pages of {name} are indexed | “{name}”只索引了前 {pages} 页 |
| `search.notHere` | Not on this device | 不在本机 |
| `search.openFileToGo` | Open the file to go there | 打开原文件后跳转 |
| `search.previewLabel` | Preview | 预览 |
| `search.keys.open` | Open | 打开 |
| `search.keys.split` | Split | 分屏 |
| `search.quoteCopied` | Copied as a quote. | 已复制为引文 |
| `search.clearRecent` | Clear recent searches | 清除最近搜索 |
| `palette.searchEverything` | Search everything | 搜索全部内容 |
| `palette.openLibrary` | Open library | 打开书架 |
| `palette.libraryCollection` | Library › {name} | 书架 › {name} |

## Settings › Reading › Search index (WP2)

| Key | English | 简体中文 |
| --- | --- | --- |
| `prefs.index.group` | Search index | 搜索索引 |
| `prefs.index.fullText` | Index the full text of cached documents | 为已缓存文档建立全文索引 |
| `prefs.index.fullTextHint` | The index stays on this device and is built while you aren’t reading | 索引只保存在本机，会在你不阅读时建立 |
| `prefs.index.status` | {count} documents indexed · {size} | 已索引 {count} 篇文档 · {size} |
| `prefs.index.statusOne` | 1 document indexed · {size} | 已索引 1 篇文档 · {size} |
| `prefs.index.partial` | {count} long documents are indexed only in part | {count} 篇长文档只索引了一部分 |
| `prefs.index.remove` | Remove index | 删除索引 |
| `prefs.index.removed` | The search index was removed. | 已删除搜索索引 |

## Shortcuts (WP10)

| Key | English | 简体中文 |
| --- | --- | --- |
| `shortcuts.group.library` | Library | 书架 |
| `shortcuts.library.open` | Open the library (on the desk) | 打开书架（在书桌上） |
| `shortcuts.library.pin` | Pin or unpin | 置顶或取消置顶 |
| `shortcuts.library.select` | Select or deselect | 选择或取消选择 |
| `shortcuts.library.extend` | Extend the selection | 扩展选择 |
| `shortcuts.library.selectAll` | Select all shown | 全选当前显示的文档 |
| `shortcuts.library.tabs` | Previous or next collection | 上一个或下一个分组 |
| `shortcuts.library.menu` | Open the document’s menu | 打开文档菜单 |
| `shortcuts.search.scopes` | Change what you search | 切换搜索范围 |
| `shortcuts.search.escalate` | From document search, search everything | 从文档搜索切换到全部搜索 |

## First-use hints (WP6 library, WP9 search)

| Key | English | 简体中文 |
| --- | --- | --- |
| `library.hint` | Drag a document onto a tab to collect it. Press P to pin it. | 把文档拖到标签上即可归入分组，按 P 置顶 |
| `search.hint` | Press Tab to change what you search. | 按 Tab 切换搜索范围 |

## Fix-up (FX0)

| Key | English | 简体中文 |
| --- | --- | --- |
| `library.collections.deleted` | Deleted “{name}”. Its documents stay in the library. | 已删除分组“{name}”，其中的文档仍在书架上 |
| `library.collections.missing` | That collection no longer exists. | 这个分组已不存在 |
| `library.hintStart` | Press P to pin a document. Use + to start a collection. | 按 P 置顶文档，点 + 新建分组 |
| `library.selection.cleared` | Selection cleared | 已取消选择 |
| `library.notCached` | {name} wasn’t saved on this device: the files you keep fill the space. | 你保留的文件已占满空间，“{name}”未保存到本机 |
| `search.where` | p. {page} · {section} | 第 {page} 页 · {section} |

## Release (WP11)

| Key | English | 简体中文 |
| --- | --- | --- |
| `whatsNew.title` *(WP11)* | A library that remembers | 记得你读过什么的书架 |
| `whatsNew.body` *(WP11)* | Every document you’ve read has a place in the Library, with pins, collections and the time you spent on it. Ctrl/⌘ + Shift + F searches your notes, words and the full text of every document at once | 读过的每篇文档都在书架上，可以置顶、分组，也能看到读了多久；按 Ctrl/⌘ + Shift + F 可同时搜索笔记、生词和所有文档的全文 |
