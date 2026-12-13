# Phase 22 · Every new string

Written by the design lead before implementation. WP0 adds every row to `src/i18n/en.ts` and `src/i18n/zh-CN.ts` with **exactly** these values. `tests/phase22Assets.test.ts` parses this file and checks each row. Rows marked *(WP11)* change existing keys at release and are skipped by that test until then.

Conventions (style guide §13): sentence case; curly quotes; `…` for commands that open a dialog; toasts end with `.` in English and nothing in Chinese; no `。` at the end of any Chinese string; a space between CJK and Latin letters or digits; `{name}` placeholders are filled by the caller. Percentages arrive pre-formatted (`97%`). Counts use a separate `…One` key where English needs a singular, as the existing `review.dueOne` does.

Where a key already exists in the app (for example `app.cancel`, `annot.saveWord`, `vocab.pageShort`, `review.position`, `palette.stateOn`), the work orders reuse it and it is not repeated here.

## Page marks (WP2)

| Key | English | 简体中文 |
| --- | --- | --- |
| `gloss.describeSaved` | gloss: {meaning} | 注音：{meaning} |
| `gloss.describeSuggested` | suggested gloss: {meaning} | 建议注音：{meaning} |

## Contexts (WP3, WP7)

| Key | English | 简体中文 |
| --- | --- | --- |
| `vocab.seenIn` | Seen in {count} places | 在 {count} 处见过 |
| `vocab.seenInOne` | Seen in 1 place | 在 1 处见过 |
| `vocab.contextsToggle` | Show where you met {word} | 查看在哪里见过“{word}” |
| `vocab.contextChip` | {document}, page {page} | {document}，第 {page} 页 |
| `vocab.contextChipMain` | Main context: {document}, page {page} | 主语境：{document}，第 {page} 页 |
| `vocab.contextNoDocument` | Removed document | 已移除的文档 |
| `vocab.contextMenu` | More for this context | 此语境的更多操作 |
| `vocab.makeMain` | Make main context | 设为主语境 |
| `vocab.removeContext` | Remove | 移除 |
| `vocab.copySentence` | Copy sentence | 复制句子 |
| `vocab.sentenceCopied` | Sentence copied. | 已复制句子 |
| `vocab.jumpToContext` | Go to this sentence | 跳到这句话 |
| `vocab.addSelectedSentence` | Add selected sentence | 添加选中的句子 |
| `vocab.addSelectedSentenceHint` | Select a sentence on the page that contains “{word}” | 先在页面上选中包含“{word}”的句子 |
| `vocab.contextRemoved` | Context removed. | 已移除语境 |
| `vocab.contextAdded` | Sentence added to “{word}”. | 已为“{word}”添加句子 |
| `vocab.contextFull` | “{word}” already keeps five sentences you chose. Remove one first. | “{word}”已保留 5 个你选定的句子，请先移除一个 |
| `history.actionRemoveContext` | context removal | 移除语境 |
| `vocab.thumbIndex` | Jump to letter | 按字母跳转 |
| `vocab.thumbGroup` | {from} to {to} | {from} 到 {to} |

## Review and preview (WP6)

| Key | English | 简体中文 |
| --- | --- | --- |
| `review.cloze` | Cloze card | 挖空卡 |
| `review.clozePrompt` | Recall the missing word, then show the answer. | 回想缺失的词，再显示答案 |
| `review.clozeHint` | {letter} · {count} letters | {letter} · {count} 个字母 |
| `review.clozeBlank` | Blank, {count} letters, starts with {letter} | 空格，{count} 个字母，首字母 {letter} |
| `review.typeAnswerLabel` | Type the missing word: {count} letters, starts with {letter} | 输入缺失的词：{count} 个字母，首字母 {letter} |
| `review.verdictRight` | Right. Suggested grade: {grade} | 答对了，建议评分：{grade} |
| `review.verdictClose` | Close. Suggested grade: {grade} | 很接近，建议评分：{grade} |
| `review.verdictMissed` | Not this time. Suggested grade: {grade} | 这次没想起来，建议评分：{grade} |
| `review.nextContext` | Another sentence | 换一个句子 |
| `review.jumpToContext` | Go to this sentence in the document | 在文档中跳到这句话 |
| `review.hintCloze` | A sentence you met this word in. Type or recall it, then press Space. | 这是你读到这个词时的句子，回想或输入它，然后按空格 |
| `preview.title` | Words to know first | 先认识这些词 |
| `preview.intro` | {count} words in {document} that may be new to you | {document} 中有 {count} 个可能陌生的词 |
| `preview.introOne` | 1 word in {document} that may be new to you | {document} 中有 1 个可能陌生的词 |
| `preview.start` | Start | 开始 |
| `preview.next` | Next | 下一个 |
| `preview.saved` | Saved | 已收藏 |
| `preview.keys` | S save · K known · Space next | S 收藏 · K 认识 · 空格 下一个 |
| `preview.doneTitle` | Ready to read | 可以开始读了 |
| `preview.doneBody` | You saved {saved} and marked {known} as known | 收藏了 {saved} 个，标为认识 {known} 个 |
| `preview.backToDocument` | Back to the document | 回到文档 |
| `preview.empty` | No unfamiliar words found in this document | 这篇文档里没有找到陌生的词 |

## Vocabulary settings (WP8)

| Key | English | 简体中文 |
| --- | --- | --- |
| `prefs.category.vocabulary` | Vocabulary | 生词 |
| `prefs.vocab.review` | Review | 复习 |
| `prefs.vocab.glosses` | Glosses | 注音 |
| `prefs.vocab.known` | Known words | 认识的词 |
| `prefs.vocab.level` | Reading level | 阅读难度 |
| `prefs.vocab.clozeTyping` | Type the answer on cloze cards | 在挖空卡上输入答案 |
| `prefs.vocab.clozeTypingHelp` | Recalling is enough. Typing checks your spelling and suggests a grade. | 回想就够了；输入答案会检查拼写并建议评分 |
| `prefs.vocab.suggestAbove` | Suggest glosses for words above | 为超出此水平的词建议注音 |
| `prefs.vocab.tier.off` | Off | 关闭 |
| `prefs.vocab.tier.cet6` | CET-6 | 六级 |
| `prefs.vocab.tier.ielts` | IELTS | 雅思 |
| `prefs.vocab.tier.toefl` | TOEFL | 托福 |
| `prefs.vocab.tier.gre` | GRE | GRE |
| `prefs.vocab.suggestHelp` | While inline glosses are on (G), harder words than your level get a quiet gloss on the page. | 开启页内注音（G）时，比所选水平更难的词会在页面上显示浅色注音 |
| `prefs.vocab.matureKnown` | Treat words I’ve reviewed for months as known | 复习数月的词视为已认识 |
| `prefs.vocab.matureKnownHelp` | Cards you’ll remember for 90 days or more | 记忆可保持 90 天及以上的卡片 |
| `prefs.vocab.describeGlosses` | Describe glosses to screen readers | 向屏幕阅读器提供注音 |
| `prefs.vocab.describeGlossesHelp` | Adds each gloss to the description of its word on the page | 将注音加入页面上对应词的说明 |
| `prefs.vocab.fadingNote` | Fading glosses are in Ambience. | 注音渐隐设置在「氛围」中 |
| `prefs.vocab.fadingOpen` | Open Ambience | 打开氛围设置 |
| `prefs.vocab.knownCount` | {count} known words | {count} 个认识的词 |
| `prefs.vocab.knownCountOne` | 1 known word | 1 个认识的词 |
| `prefs.vocab.knownNone` | No known words yet. Press K in a lookup to add one. | 还没有认识的词，查词时按 K 即可添加 |
| `prefs.vocab.import` | Import list… | 导入词表… |
| `prefs.vocab.export` | Export | 导出 |
| `prefs.vocab.clear` | Clear… | 清空… |
| `prefs.vocab.importHelp` | A text or CSV file with one word per line | 每行一个词的文本或 CSV 文件 |
| `prefs.vocab.showLevel` | Show reading level for documents | 显示文档的阅读难度 |
| `prefs.vocab.comfortableFrom` | Comfortable from | 适中起点 |
| `prefs.vocab.easyFrom` | Easy from | 轻松起点 |
| `prefs.vocab.levelHelp` | The share of a document’s words that you already know | 文档中你已认识的词所占的比例 |

## Known words (WP4, WP8)

| Key | English | 简体中文 |
| --- | --- | --- |
| `gloss.knowThis` | I know this | 我认识 |
| `gloss.notKnown` | Mark as unknown | 标为不认识 |
| `gloss.markedKnown` | Marked “{word}” as known. | 已将“{word}”标为认识 |
| `gloss.markedUnknown` | “{word}” is no longer marked as known. | 已取消“{word}”的认识标记 |
| `gloss.shortMeaningSource` | Short meaning from the word list | 来自词表的简短释义 |
| `gloss.suggestNeedsG` | Suggested glosses appear when inline glosses are on (G). | 开启页内注音（G）后才会显示建议注音 |
| `history.actionMarkKnown` | marking a word as known | 标为认识 |
| `history.actionClearKnown` | clearing known words | 清空认识的词 |
| `known.importTitle` | Import known words | 导入认识的词 |
| `known.importSummary` | {count} words, {skipped} not recognised | {count} 个词，{skipped} 个无法识别 |
| `known.importNew` | {count} are new to your list | 其中 {count} 个是新增的 |
| `known.importConfirm` | Add {count} words | 添加 {count} 个词 |
| `known.importError` | Couldn’t read that file. Use a text or CSV file with one word per line. | 无法读取该文件，请使用每行一个词的文本或 CSV 文件 |
| `known.imported` | Added {count} known words. | 已添加 {count} 个认识的词 |
| `known.exported` | Known words downloaded. | 已下载认识的词 |
| `known.clearTitle` | Clear known words? | 清空认识的词？ |
| `known.clearBody` | All {count} known words will be cleared on every synced device. You can undo this right after. | 将在所有同步的设备上清空全部 {count} 个认识的词，清空后可以立即撤销 |
| `known.clearConfirm` | Clear | 清空 |
| `known.cleared` | Known words cleared. | 已清空认识的词 |

## Reading level (WP8)

| Key | English | 简体中文 |
| --- | --- | --- |
| `level.title` | Reading level | 阅读难度 |
| `level.easy` | Easy | 轻松 |
| `level.comfortable` | Comfortable | 适中 |
| `level.demanding` | Demanding | 吃力 |
| `level.coverage` | about {percent} of words known | 约 {percent} 的词已认识 |
| `level.aria` | {band}, about {percent} of words known | {band}，约 {percent} 的词已认识 |
| `level.computing` | Estimating… | 正在估算… |
| `level.tooFew` | Too few words to estimate | 词数太少，无法估算 |
| `level.sampled` | estimated from {count} pages | 根据 {count} 页估算 |
| `level.wordsFirst` | Words to know first | 先认识这些词 |
| `level.wordAria` | Look up “{word}” where it first appears | 在首次出现处查看“{word}” |
| `level.preview` | Preview them | 预习 |

## Glossary (WP5, WP9)

| Key | English | 简体中文 |
| --- | --- | --- |
| `glossary.switcher` | Outline view | 目录视图 |
| `glossary.contents` | Contents | 目录 |
| `glossary.tab` | Glossary | 术语 |
| `glossary.filter` | Filter terms | 筛选术语 |
| `glossary.detected` | Detected · may be incomplete | 自动识别 · 可能不完整 |
| `glossary.add` | Add term | 添加术语 |
| `glossary.addSelection` | Add to glossary | 加入术语表 |
| `glossary.fieldTerm` | Term | 术语 |
| `glossary.fieldExpansion` | Full form | 全称 |
| `glossary.fieldTranslation` | Translation | 译名 |
| `glossary.save` | Save | 保存 |
| `glossary.edit` | Edit “{term}” | 编辑“{term}” |
| `glossary.more` | More for “{term}” | “{term}”的更多操作 |
| `glossary.useEverywhere` | Use in all documents | 用于所有文档 |
| `glossary.usedEverywhere` | Used in all documents | 已用于所有文档 |
| `glossary.remove` | Remove | 移除 |
| `glossary.removed` | Term removed. | 已移除术语 |
| `glossary.addedToast` | Added “{term}” to the glossary. | 已将“{term}”加入术语表 |
| `glossary.duplicate` | “{term}” is already in the glossary. | “{term}”已在术语表中 |
| `history.actionRemoveTerm` | term removal | 移除术语 |
| `glossary.emptyTitle` | No terms yet | 还没有术语 |
| `glossary.emptyBody` | Terms you add or that the document defines appear here | 你添加的术语和文档中定义的术语会显示在这里 |
| `glossary.noMatch` | No terms match | 没有匹配的术语 |
| `glossary.fromPage` | from p. {page} | 见第 {page} 页 |
| `glossary.firstDefined` | First defined on p. {page} | 首次定义于第 {page} 页 |
| `glossary.peekAria` | Glossary term “{term}” | 术语“{term}” |
| `glossary.peekKeys` | Enter go · P pin · E edit | Enter 跳转 · P 固定 · E 编辑 |
| `glossary.hintPeek` | Terms come from the document. Press E to edit one. | 术语来自文档本身，按 E 可以编辑 |
| `glossary.used` | Using your glossary | 已按你的术语表翻译 |
| `glossary.usedAria` | Show the {count} glossary terms used | 查看用到的 {count} 个术语 |
| `glossary.outdated` | Glossary changed | 术语表已更改 |
| `glossary.translateAgain` | Translate again | 重新翻译 |

## Entry points (WP10)

| Key | English | 简体中文 |
| --- | --- | --- |
| `palette.previewWords` | Preview words in this document | 预习本文档的生词 |
| `palette.openGlossary` | Open glossary | 打开术语表 |
| `palette.addToGlossary` | Add selection to glossary | 将选中内容加入术语表 |
| `palette.suggestedGlosses` | Suggested glosses | 建议注音 |
| `palette.vocabularySettings` | Vocabulary settings | 生词设置 |
| `shortcuts.knowWord` | Mark the looked-up word as known (lookup open) | 将查询的词标为认识（查词弹窗打开时） |
| `shortcuts.saveWord` | Save the looked-up word (lookup open) | 收藏查询的词（查词弹窗打开时） |
| `shortcuts.nextContext` | Show another sentence (cloze card) | 换一个句子（挖空卡） |
| `shortcuts.jumpContext` | Go to the card’s sentence (review) | 跳到卡片的原句（复习时） |
| `shortcuts.termEdit` | Edit the term (term peek) | 编辑术语（术语预览中） |

## Release (WP11)

| Key | English | 简体中文 |
| --- | --- | --- |
| `whatsNew.title` *(WP11)* | Words that follow you | 跟着你走的生词 |
| `whatsNew.body` *(WP11)* | Saved words keep the sentences you meet them in and come back as cloze cards. Words you know step aside, harder ones get a quiet gloss, and each document keeps a glossary of its terms | 收藏的生词会记住你遇到它们的句子，并以挖空卡回来复习；认识的词不再打扰，较难的词有浅色注音，每篇文档也有自己的术语表 |
