# Phase 16 · new interface copy (draft)

Strings the Phase 16 screens introduce, ready to become `zh-CN.ts` / `en.ts` keys. Key names are suggestions.

## Welcome greeting (§2.5.1), chosen by local time

`<wbr>` marks where a Chinese line may break. In `zh-CN.ts` write it as a zero-width space (`\u200B`), which works in plain React text; the greeting style sets `word-break: keep-all`, so Chinese breaks only there or at punctuation.

| Key | Hours | zh-CN | en |
| --- | --- | --- | --- |
| `welcome.greeting.morning` | 05:00–11:59 | 早上好，<wbr>今天<wbr>读点什么？ | Good morning. What shall we read? |
| `welcome.greeting.afternoon` | 12:00–17:59 | 下午好，<wbr>接着<wbr>读下去吧。 | Good afternoon. Shall we pick up where you left off? |
| `welcome.greeting.evening` | 18:00–22:59 | 晚上好，<wbr>读几页<wbr>安静的书。 | Good evening. A few quiet pages? |
| `welcome.greeting.night` | 23:00–04:59 | 夜深了，<wbr>慢慢读。 | It’s late. Read slowly. |

## Welcome input

| Key | zh-CN | en |
| --- | --- | --- |
| `welcome.input.placeholder` | 拖入 PDF，或按 {shortcut} 打开；输入以搜索最近文档 | Drop a PDF or press {shortcut}; type to search recent documents |
| `welcome.input.dropTarget` | 松开以打开 “{name}” | Drop to open “{name}” |
| `welcome.startHere` | 从这里开始 | Start here |
| `welcome.sampleRow` | LexiPDF 使用示例 | A short tour of LexiPDF |
| `welcome.localOnly` | 所有文档只保存在这台设备上。 | Documents stay on this device. |
| `welcome.allRecents` | 全部 {count} 篇 | All {count} |

## Shell, inspector, settings

| Key | zh-CN | en |
| --- | --- | --- |
| `sidebar.autoOutline` | 自动目录 · 由标题识别 | Auto outline · from headings |
| `inspector.composer.placeholder` | 追问，或输入要查的词… | Ask a follow-up, or look up a word… |
| `inspector.mode.explain` / `.grammar` / `.phrasing` | 解释 / 语法 / 表达 | Explain / Grammar / Phrasing |
| `settings.title` | 设置 | Settings |
| `settings.category.*` | 通用 · 阅读 · 氛围 · 论文阅读 · 翻译与 AI · 备份与同步 · 快捷键 | General · Reading · Ambience · Papers · Translation & AI · Backup & sync · Shortcuts |
| `settings.reading.scope` | 这些设置对所有文档生效。 | These apply to every document. |
| `whatsNew.title` (PR I) | 界面已更新 | A quieter new look |
| `whatsNew.body` (PR I) | 更多操作移到了「⋯」菜单和命令面板（{shortcut}）。 | More actions now live in the “⋯” menu and the command palette ({shortcut}). |

## Icon labels (§2.6)

阅读灯 Reading lamp · 阅读标尺 Reading ruler · 页内注音 Inline gloss · 原位预览 Link peek · 边缘地图 Margin map · 自动滚动 Auto-scroll · 专注模式 Focus mode · 逐段对照 Parallel text · 区域识别 Region recognition · 栏宽适配 Fit column · 裁边 Trim margins · 自动目录 Auto outline
