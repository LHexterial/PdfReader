# LexiPDF

LexiPDF is a browser-based PDF reading desk for close reading and vocabulary study, with full **English and Simplified Chinese (简体中文)** UI support and offline PWA installation. Open a local PDF, drop one onto the desk, or try the built-in four-page sample.

## New in v0.3

- **Stream AI translations and study replies.** See translations as they arrive and use **Stop** to cancel generation. In **Translate → Lookup**, try Grammar, Explain, or Expressions, ask follow-up questions about the selected passage, and copy replies or save them to the current page.
- **Read a page side by side.** In **Translate → Page Bilingual**, translate an individual paragraph or the whole page. Select a paragraph to locate it in the PDF. Completed translations are cached locally by document, page, paragraph, language, and model. Online machine translation is available when AI is unconfigured and online fallback is enabled.
- **Recognize formulas, charts, and scans.** Select **Area AI** to drag over a region, or use **Recognize area with AI** on an existing area annotation in **Notes**. Choose Auto, Formula → LaTeX, or Chart / OCR, then copy the result or save it to the area note. Translation settings support a dedicated vision model and a streaming toggle. Both settings are included in workspace backups.

## What you can do

- **Read and navigate.** Use the outline, page thumbnails, custom bookmarks (`B`), clickable PDF internal/external links, jump history (`Alt + ← / →`), and full-text search. Open multiple PDFs in smart document tabs (shown automatically when 2+ documents are open) and switch between Paper, Sepia, and Dark themes (with optional PDF color inversion and live `Auto / 中文 / EN` interface language switching).
- **Annotate and round-trip PDFs.** Highlight in five colors, underline, strike through, draw a box, or add a sticky note. Export standard, editable PDF 1.7 annotations (`/Highlight`, `/Underline`, `/StrikeOut`, `/Square`, `/Text` with `/AP` appearance streams) and import native annotations from existing PDFs without double-rendering. Export notes as Standard, Obsidian (YAML Frontmatter + Callouts), or Outline Markdown—or copy directly to the clipboard. Unlock password-protected PDFs to read them.
- **Look up words and translate passages.** Use the bundled English-to-Simplified-Chinese lexicon or import a custom dictionary (JSON, CSV, or ECDICT). Enable online dictionary and machine translation fallback or configure an optional OpenAI-compatible provider for contextual translations.
- **Build a vocabulary notebook.** Bookmark words with their meanings and source sentences. Show saved meanings inline (`G`), jump to the source in any cached recent PDF from **All words**, and export vocabulary as Markdown, CSV, or Anki TSV.
- **Back up and install offline.** Export and restore portable `.lexipdf.json` workspace snapshots (with Smart Merge or Replace mode, redacting AI API keys by default). Install LexiPDF as a standalone offline PWA with OS `.pdf` File Handling support.

PDFs, reading progress, bookmarks, notes, and vocabulary are stored locally in your browser (IndexedDB). Recent PDFs up to 40 MiB are eligible for local caching. Online translation sends the lookup text to the provider, AI context translation can include the surrounding sentence, and area recognition sends a cropped PNG to the configured AI provider.

## Run locally

Use Node.js 22.13+ on the 22.x line, or Node.js 24 or 26, and npm.

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. The following commands check and build the project:

```sh
npm run typecheck  # TypeScript
npm run test       # Vitest
npm run build      # Production files + native Service Worker in dist/
```

## Keyboard shortcuts

Press **?** or use the keyboard button in the top bar for the full reference:

- **Ctrl/⌘ + O**: Open a local PDF
- **Ctrl/⌘ + F**: Search in document
- **[** / **]**: Previous / next page
- **Alt + ← / →**: Jump back / forward in navigation history
- **B**: Bookmark / unbookmark current page
- **Alt + 1–9**: Switch open document tab
- **+** (or **=**) / **-** / **0**: Zoom in / out / reset to 100%
- **G**: Toggle inline word glosses
- **1–5** (with selection popover open): Apply Amber, Mint, Sky, Rose, or Violet highlight
- **Esc**: Dismiss active dialog/popover or exit an annotation placement tool

## Project layout

| Path | Contents |
| --- | --- |
| `src/components/` | Reading desk, smart document tabs, PDF viewer, link/annotation/gloss layers, backup modal, translation, notes, and vocabulary UI |
| `src/core/pdf/` | PDF.js loading/rendering, text search, internal/external links, annotation geometry, standard PDF annotation export & native import |
| `src/core/translation/` and `src/core/text/` | Translation providers, dictionaries, and PDF text processing |
| `src/core/storage/` and `src/store/` | IndexedDB v3 persistence, workspace backup/restore, Markdown/CSV/Anki exports, multi-tab & study stores |
| `src/i18n/` | Zero-dependency typed `en` / `zh-CN` localization engine |
| `src/platform/` | Storage adapter contract and native PWA / File Handling integration |
| `src/styles/` | Theme tokens, CJK-aware editorial typography, layout, and viewer overlays |
| `tests/` | Unit and interaction test suite |
| `plans/` and `resolutions/` | Phase-by-phase implementation plans and architecture review records |
