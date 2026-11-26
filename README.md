# LexiPDF

LexiPDF is a browser-based PDF reading desk for close reading and vocabulary study. Open a local PDF, drop one onto the desk, or try the built-in four-page sample.

## What you can do

- **Read and navigate.** Use the outline, page thumbnails, or full-text search. Switch between Paper, Sepia, and Dark, with optional PDF color inversion in Dark mode.
- **Annotate and export.** Highlight in five colors, underline, strike through, draw a box, or add a sticky note. Export notes as Markdown or save an unencrypted PDF with visible marks and standard PDF comment annotations. Unlock password-protected PDFs to read them.
- **Look up words and translate passages.** Use the bundled English-to-Simplified-Chinese lexicon or import a custom dictionary. Enable online dictionary and machine translation fallback or configure an optional OpenAI-compatible provider for contextual translations.
- **Build a vocabulary notebook.** Bookmark words with their meanings and source sentences. Show saved meanings inline, jump to the source in any cached recent PDF from **All words**, and export vocabulary as Markdown, CSV, or Anki TSV.

PDFs, reading progress, notes, and vocabulary are stored in your browser. Recent PDFs up to 40 MiB are eligible for local caching. Online translation sends the lookup text to the provider, and AI context translation can include the surrounding sentence.

## Run locally

Use Node.js 22.13+ on the 22.x line, or Node.js 24 or 26, and npm.

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. The following commands check and build the project.

```sh
npm run typecheck  # TypeScript
npm run test       # Vitest
npm run build      # Production files in dist/
```

## Keyboard shortcuts

Press **?** or use the keyboard button in the top bar for the full reference. **Ctrl/⌘ + O** opens a PDF and **Ctrl/⌘ + F** searches it. Use **[** and **]** to change pages, **+** or **=** and **-** to zoom, **0** for 100%, and **G** for inline glosses. With an active selection popover, **1–5** apply Amber, Mint, Sky, Rose, and Violet highlights. **Esc** dismisses the active dialog or popover, or exits an annotation placement tool.

## Project layout

| Path | Contents |
| --- | --- |
| `src/components/` | Reading desk, PDF viewer, translation, notes, and vocabulary UI |
| `src/core/pdf/` | PDF.js loading and rendering, text search, annotation geometry, and PDF export |
| `src/core/translation/` and `src/core/text/` | Translation providers, dictionaries, and PDF text processing |
| `src/core/storage/` and `src/store/` | IndexedDB persistence, exports, and React state |
| `src/styles/` | Theme tokens, layout, and viewer overlays |
| `tests/` | Unit and interaction tests |
| `plans/` and `resolutions/` | Phase-by-phase implementation plans and design review records |
