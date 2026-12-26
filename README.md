# LexiPDF

LexiPDF is a browser-based PDF reading desk for close reading and vocabulary study, with full **English and Simplified Chinese (简体中文)** UI support and offline PWA installation. Open a local PDF or drop one onto the desk. On a first visit, four short **First steps** cover the essentials (you can bring them back from the command palette with *Show first steps again*); the rest is yours to find.

## Desktop downloads

Get the Windows x64 installer or portable executable from [GitHub Releases](https://github.com/LHexterial/PdfReader/releases). Both editions are unsigned. Compare the SHA-256 of the file with `SHA256SUMS.txt`. See the [desktop guide](desktop/README.md) for Windows instructions and Linux installation.

## New in v0.14 — a library that remembers

- Press **L** on the desk to open the **Library**. Pin papers, organise them into collections and check time read on this device. Drop the original PDF onto a missing file to reconnect it.
- Press **Ctrl/⌘ + Shift + F** to search across documents, notes, vocabulary, glossary entries and indexed PDF text. **Tab** changes scope. Press **Ctrl/⌘ + F** again in document search to carry the query across.
- Manage the local full-text index in **Settings → Reading**. It runs in the background for cached PDFs. The index and the choice to keep a file on this device stay local.

## New in v0.13 — learn what you read

- **Living contexts and cloze review.** Saved words keep up to five sentences where you met them—across pages and documents—and show inline glosses at their first occurrence on every page while **G** is on. Reviewing cards in `review` state shows cloze sentences two times out of three, rotating through your captured contexts (press **C** for another sentence, **J** to jump to the exact passage, or enable optional typed answers in **Settings → Vocabulary**). The Vocabulary list groups words A–Z with a vertical thumb index when long.
- **Known words, suggested glosses and reading level.** Press **K** in a lookup popover (or **I know this**) to mark words you already know so they step aside immediately with a quiet pencil tick and Undo. Choose a target level (CET-6, IELTS, TOEFL, GRE) in **Settings → Vocabulary** to show quiet dotted-underline suggested glosses for harder words while **G** is on. **Document details** estimates each document's reading level (*Easy*, *Comfortable*, *Demanding*), surfaces *Words to know first*, and opens **Preview them** (offline, no FSRS writes) before you dive in.
- **Document glossary and term peek.** Acronyms and terms a document defines (such as `Large Language Model (LLM)`) are gathered automatically into **Outline → Glossary** (stopping before References) and underlined with a quiet dashed line while **G** is on. Hovering a term opens a 280px term peek (**Enter** jump to definition, **P** pin, **E** edit, **Esc** close). AI Lookup and Page Bilingual automatically follow your glossary, note *Using your glossary*, and mark affected cached bilingual paragraphs *Glossary changed · Translate again* without retranslating on their own.

## New in v0.11 — a steady desk

- **Words that come back.** Open **Review words** from the Vocabulary tab or the command palette to review saved words one card at a time: the word first, then its meaning and the sentence you found it in. Grade each card **Again**, **Hard**, **Good** or **Easy** (keys **1–4**); each button shows when the word will come back, scheduled with FSRS so words return just as they start to fade. Review state is stored with each word, so backup and sync carry it.
- **Tools that stay out of the way.** Draw area, Area AI and sticky notes now show a small floating chip at the top of the desk, so turning them on no longer shrinks the page or moves what you are reading.
- **A lamp that glides.** The reading lamp moves smoothly from paragraph to paragraph again and fades in and out, using only GPU-friendly transforms.
- **Quieter panels.** Notes puts search, **Filter** and **Export** on a single row. The panels drop their capital-letter labels, since the tabs already name them. Settings no longer shows an empty *PDF page appearance* group outside Dark, and the page pill sits exactly over the page's centre.
- **One small hint.** The first time you select text, the popover mentions that **1–5** highlight it. It shows once, and *Show first steps again* brings it back.

## New in v0.10 — one desk, one grammar

- **More room for the page.** Fit page leaves space for the floating toolbar, so you can still see running footers and page numbers. The page pill follows the centre of the reading column. Scrollbars match across the reader and Settings, and a faint rim brings out the edge of the page in Dark.
- **Panels that read like an index.** The sidebar and inspector use index tabs, with a smaller text switcher for **Lookup** and **Page Bilingual**. The inspector shows what to do before your first lookup, and **Document details** tucks into a footer. Document tabs grow with their titles, and the reading progress line lives under the active tab.
- **One family of panels, and First steps instead of a sample.** Navigation and the inspector are matching cards on either side of the desk. New readers get a four-step introduction on the welcome desk in place of the built-in sample document.
- **A shorter More menu and clearer Settings.** The three fit actions share a row, and **Reading aids** and **Windows** open to the left. Switches name what they control, so **Navigation panel** reads naturally when it is on. Settings puts slider values beside their labels and keeps dependent controls in place with a hint for turning them on.

## New in v0.9 — small things, drawn with care

- **Easier to hit.** Every control now has a click target of at least 32 × 32 px with a mouse (44 × 44 px on touch). Where a small look suits the space, such as the page pill or a tab's close button, the target is enlarged invisibly. Settings segments, checkboxes, sync buttons and toast actions are now 32 px tall. An inactive tab's close button can't be clicked until you hover or focus the tab.
- **Ornament from the book trade.** A faint endpaper pattern sits behind the welcome greeting, and a lozenge rule separates Recent reading. Outline entries have contents-page dot leaders. A leaf colophon marks the end of each document. The session summary has bookplate corners, chapter cards carry a small medallion, and Settings has laid paper and an Oxford rule under each heading. Dragging a file shows printer's crop marks closing in. Patterns are below the threshold you'd notice at a glance and turn off in high-contrast modes.
- **Drawings that draw themselves once.** The first-visit sheet, the section rule, the colophon, the medallion and the toast check draw themselves once, for a reason. Only loading (lines being written) and syncing (a seed passing between two sheets) loop, and only while the work runs. With motion reduced, every drawing appears complete. Effects are silent, need no extra PDF canvas redraws, and their styles load with the parts of the app that use them.

## New in v0.8 — a layered desk

- **A desk with depth.** A paper-grain frame (L0) surrounds the softly lit reading desk and inspector card (L1). Paper sheets (L2) cast small contact shadows, menus and the toolbar float in frosted glass (L3), and dialogs sit above them (L4). Fields and pressed controls sit in recessed wells (L−1). Glass becomes solid with reduced transparency or a low rendering budget. A 260-pair WCAG contrast matrix covers Light, Sepia and Dark, including high-contrast variants.
- **Open documents at hand.** The document bar is always visible on desktop by default, with an active folder tab that joins the desk. Change when it appears in **Settings → Reading**. Use **All N** when tabs overflow, or open the filterable **Open documents** list from the rail or **⋯** menu. The command palette also has an **Open documents** group.
- **Toggles you can read at a glance.** An active control sits in a recessed clay well with a short bar beneath its icon, so its state is visible without relying on colour. The **⋯** menu uses switches and checkmarks, and the command palette shows **On** and **Off** badges.
- **A toolbar you can arrange.** Right-click the floating pill, go to **Settings → Reading**, or choose **Customize toolbar…** in the command palette. Drag tools into place or edit the whole layout with the keyboard. The pill shows up to 14 items and puts extras under **⋯**. Your layout is saved and syncs through backups. **Restore default** offers an **Undo** toast.
- **Small details and quiet motion.** Five illustrated empty states, folio page chips, keycaps and engraved rules give the desk a little texture. The undo timer can pause, page and zoom digits roll, selection thumbs slide, and the desk eases into the reader. Reduced-motion fallbacks keep these changes immediate. The effects are silent and require no extra PDF canvas redraws.

## New in v0.7 — a calmer desk

- **A new look.** Warm ivory paper and a soft charcoal night theme, with one clay accent. Reading text is set in a serif and controls in a sans serif, and every size, corner and shadow comes from one shared scale. Sepia and Dark were retuned to match, and every text and control colour passes WCAG AA contrast in all three themes.
- **A reading desk.** The desk greets you for the time of day. Type in the centre box to search recent documents or press **Enter** on an empty search to open the file picker. Dragging a PDF highlights the box as the drop target. Recent documents show a preview, progress and last-read time. New readers see the built-in tour, and readers with existing documents see a dismissible update card.
- **A quieter top bar.** The page pill keeps the page field and bookmark on phones. **Trim margins** and **Bookmark this page** are also available in **⋯** and the command palette. The **⋯** menu provides actions for search, history, view, split windows, reading aids, export and settings.
- **Command palette.** Press **Ctrl/⌘ + K** from the desk or reader, including while typing, to open a local PDF, jump to a heading or bookmark, reopen a recent document or open settings. The palette matches substrings, word initials and pinyin initials. **ydd** finds 阅读灯 and **lwyd** finds 论文阅读. Recently used actions come first.
- **One settings window.** Reading theme, ambience, reading aids, paper reading, translation & AI, backup & sync and keyboard shortcuts share one window. At widths up to 760 px it shows one pane at a time. Use **All settings** to return to the category list. Opening Settings from the palette moves focus to **Close settings**.
- **More room for the page.** A closed navigation sidebar becomes a rail of icons and the inspector floats beside the page. The annotation pill reappears when the pointer nears it or it receives focus, and stays visible while its menus are open. Focus mode keeps Undo, Redo, highlight colours, Inline Gloss and Export available on the pill and disables tools that place area annotations or sticky notes.
- **New icons and app icon.** The lamp, ruler, inline gloss, auto-scroll, focus, bilingual view, area recognition, fit column and trim margins controls have custom icons. The bookmark, sidebar, theme and auto-scroll play/pause icons change with their state. The app has a new logo and home-screen icons.

## New in v0.6 — papers, read comfortably

- **An outline for PDFs that don't have one.** When a paper has no bookmarks, LexiPDF reads its headings while you read: numbered sections ("2.1 Data", "IV. EXPERIMENTS", "第三章"), larger or bolder lines with space above them, and common section names such as Abstract or References. Numbered lists, figure captions, running heads and the paper's title are left out. The outline appears in the sidebar marked **Detected sections · may be incomplete**; rename or remove any entry, or hide the detected outline for that document. Chapter cards, chapter progress and the margin map use it too. Turn it off under **Settings → Papers**.
- **Clean copy.** Copying text from a PDF gives you text you can paste: line breaks inside paragraphs are joined, words split by the typesetter are rejoined (while "state-of-the-art" keeps its hyphens), paragraphs are separated by a blank line, Chinese and Japanese lines are joined without spaces, display equations keep their lines, and page numbers and running heads disappear when a selection crosses pages. The selection menu can still **Copy original text**.
- **Copy as quote.** The selection menu copies the passage with its source: `"…" (Author, 2024, p. xii)` in plain text, or a Markdown block quote with author, title and page. The page is the one printed in the PDF where it has page labels. Exported Markdown notes use the same clean text.
- **Night paper that keeps photos in colour.** With **Night invert** paper, photos keep their colours (a little darker, to sit on the dark page) while text and line drawings are inverted as before. Choose **Keep photos**, **Photos & charts**, or **Invert all** under **Reading theme → Figure colors**.
- **Column view for two-column papers.** Double-tap a column on a phone, or press **Shift + W** (or **Zoom → Fit column**) on a computer, to zoom to that column. **Space**, **Page Down** and the tap zones then step down the column, across to the next one, and on to the next page. Double-tap or press **Shift + W** again to go back. Pages with a different layout end column view.
- **Trim margins.** Choose **Trim margins** in **⋯** or the desktop zoom menu to fit the text block in fit width and fit page modes.
- **Calmer, more consistent motion.** Popovers, cards, dialogs and toasts now fade out as smoothly as they appear, pages show faint text lines until they are drawn, copy buttons confirm with a check mark, and every animation shares one set of timings. **Reduced motion** still turns all of it off.

## New in v0.5 — immersive reading

- **Pick up exactly where you left off.** LexiPDF remembers the position within the page, not just the page number. When you reopen a PDF, it scrolls back to that line and briefly marks it. The position syncs with your reading progress.
- **Know where you are in a chapter.** If a PDF has an outline, a small card shows the chapter name when you scroll into a new chapter. The progress bar shows the current chapter and chapter boundaries. After a few pages, hover over the bar to see how much of the chapter is left at your usual reading pace. Your reading pace stays on this device.
- **Small touches.** Bookmarked pages show a ribbon on the page corner. New highlights and underlines are drawn in like ink. Saved words fly into the vocabulary notebook. Changing the reading theme spreads out from the Reading theme button.
- **Reading ambience settings.** Open **Settings → General** to set motion (System, Reduced, or Full), turn the small touches on or off, keep the screen on while reading, and set chapter progress and chapter cards (Off, Chapters, or With sections). The screen-on lock is released after 10 minutes without scrolling, tapping, or typing.
- **Focus and atmosphere.** Choose **Settings → Reading** and **Settings → Ambience** for optional reading aids. All of them are off by default.
  - **Reading lamp** (**L**): softly dims everything except the paragraph you are reading. It can follow the reading line or the mouse pointer. In two-column papers it lights one column at a time. On scanned pages without text it lights a band around the reading line. With split windows, only the active window is lit and the others are dimmed.
  - **Reading ruler** (**Shift + L**): a translucent band one to three lines tall that keeps your place in dense text. With a mouse it follows the pointer. On touch screens it stays in place and you drag its handle to move it.
  - **Evening warmth**: the page colour warms gradually in the evening and returns to normal in the morning. You set the hours; your location is never used. It only tints the reading area, not exports or thumbnails.
  - **Paper texture and page depth**: a faint paper grain on light and sepia paper, and a slightly raised shadow on the page you are reading.
  - **Fading glosses**: a saved word's inline gloss (**G**) fades a little each day you see it without looking the word up. After about twelve days it hides, and it peeks back when you hover or long-press the word. Looking the word up again restores it. These counts stay on this device.
  - **Focus mode** (**Shift + F**) can switch the reading lamp on for you. Lamp changes you make in focus mode are undone when you leave.
- **Preview links before you follow them.** Hover over a link for a moment, long-press it on a touch screen, or focus it with the keyboard to open a small card that shows the exact spot the link points to. The card shows the page number and chapter. Footnotes on the same page show just the footnote. Press **Enter** to jump there, **P** to pin the card, or **Esc** to close it. Up to three cards can stay pinned in each window: drag them by the header, resize them from the corner, and scroll them to read around the target. External links show their full address before they open.
- **Previews without links.** In papers that don't link their own references, hovering over "Figure 3", "Table 2", "图 4", "Eq. (5)" or a citation such as "[12]" previews the caption or reference entry. LexiPDF only indexes the document the first time you hover over a page, and skips any label it can't match to a single target.
- **Jumps you can follow.** Jumps of more than a couple of pages ease out and back in instead of cutting abruptly. A dot on the right edge shows where you came from and where you landed. The spot you left keeps a small **↩ Back** marker for two minutes. **Alt + ←** returns to the exact line, not just the page.
- **Margin map.** A thin strip on the right edge of the reading pane marks chapters, highlights in their colours, bookmarks and search matches across the whole document, along with the part you are looking at now. Click a mark to go there. On touch screens it only appears while you scroll.
- Turn these off under **Settings → Reading → Links and navigation**.
- **Reading rhythm.** Set a daily goal in minutes or pages under **Settings → Ambience → Reading rhythm**. A thin ring around the page number fills as you read and glows once when you reach the goal. There are no streaks and nothing to lose. LexiPDF only counts time while you are actually reading: scrolling, tapping or typing in the last 90 seconds.
  - **Session summary.** When you finish a session of five minutes or more (close the PDF, return to the desk, or step away for 15 minutes), a small card shows how long you read, how many pages and words you covered, and the first passage you highlighted. Tap a word to open it in the vocabulary notebook, or **Save as image** to share a 1080 × 1350 card.
  - **Eye rest (20-20-20).** Optional, off by default. After 20, 30 or 45 minutes of continuous reading, the reading area dims slightly and a quiet card asks you to look at something 20 feet away for 20 seconds. Any key or tap dismisses it.
- **Touch and feel** (phones and tablets).
  - **Tap zones**: tap the left or right 22% of the reading area to go back or forward, by a screen with a little overlap or by a whole page. Off by default. Links, annotations and text selection always win over a tap zone, and a double tap still zooms. At the first or last page the pages bounce gently.
  - **Edge dimmer**: swipe up or down just inside the right edge of the screen to darken the page below the system minimum brightness.
  - **Haptics**: short, light vibrations when you save a word, add a bookmark, open the selection menu or reach your goal, on devices that support it.
- **Auto-scroll** (**Shift + A**, or **View options** (⋯) on a phone): scrolls the page at a steady speed from 10 to 240 pixels per second. **Space** pauses and resumes, **Esc** stops it. It pauses when you touch the page, use the wheel or paging keys, select text, open a dialog or switch away, and stops at the end of the document.
- **Stays on this device.** Reading sessions, the daily goal, your reading pace, gloss fading counts and the dimmer level are never synced. Workspace backups include reading statistics only if you tick **Include reading statistics**.

## New in v0.4

- **Sync across devices.** Use a GitHub secret Gist or a WebDAV file to sync reading progress, notes, bookmarks, vocabulary, and preferences. Open **Backup & sync** to connect a provider or export a local snapshot.
- **Share exports from a phone or tablet.** On supported mobile browsers, annotated PDFs, Markdown notes, vocabulary exports, and workspace snapshots open the system share sheet. Desktop browsers and browsers without file-sharing support download the file.

## New in v0.3

- **Stream AI translations and study replies.** See translations as they arrive and use **Stop** to cancel generation. In **Translate → Lookup**, try Grammar, Explain, or Expressions, ask follow-up questions about the selected passage, and copy replies or save them to the current page.
- **Read a page side by side.** In **Translate → Page Bilingual**, translate an individual paragraph or the whole page. Select a paragraph to locate it in the PDF. Completed translations are cached locally by document, page, paragraph, language, and model. Online machine translation is available when AI is unconfigured and online fallback is enabled.
- **Recognize formulas, charts, and scans.** Select **Area AI** to drag over a region, or use **Recognize area with AI** on an existing area annotation in **Notes**. Choose Auto, Formula → LaTeX, or Chart / OCR, then copy the result or save it to the area note. Translation settings support a dedicated vision model and a streaming toggle. Both settings are included in workspace backups.

## What you can do

- **Read and navigate.** Use the outline, page thumbnails, custom bookmarks (`B`), clickable PDF internal/external links, jump history (`Alt + ← / →`), and full-text search. Open multiple PDFs in smart document tabs (shown automatically when 2+ documents are open) and switch between Paper, Sepia, and Dark themes (with optional PDF color inversion and live `Auto / 中文 / EN` interface language switching).
- **Annotate and round-trip PDFs.** Highlight in five colors, underline, strike through, draw a box, or add a sticky note. Export standard, editable PDF 1.7 annotations (`/Highlight`, `/Underline`, `/StrikeOut`, `/Square`, `/Text` with `/AP` appearance streams) and import native annotations from existing PDFs without double-rendering. Export notes as Standard, Obsidian (YAML Frontmatter + Callouts), or Outline Markdown—or copy directly to the clipboard. Unlock password-protected PDFs to read them.
- **Look up words and translate passages.** Use the bundled English-to-Simplified-Chinese lexicon or import a custom dictionary (JSON, CSV, or ECDICT). Enable online dictionary and machine translation fallback or configure an optional OpenAI-compatible provider for contextual translations.
- **Build a vocabulary notebook.** Bookmark words with their meanings and source sentences. Show saved meanings inline (`G`), jump to the source in any cached recent PDF from **All words**, review saved words on a spaced schedule with **Review words**, and export vocabulary as Markdown, CSV, or Anki TSV.
- **Back up and install offline.** Export and restore portable `.lexipdf.json` workspace snapshots (with Smart Merge or Replace mode, redacting AI API keys by default). Install LexiPDF as a standalone offline PWA. Desktop Chromium browsers can also associate the installed app with `.pdf` files.

PDFs, reading progress, bookmarks, notes, and vocabulary are stored locally in your browser (IndexedDB). Recent PDFs up to 40 MiB are eligible for local caching. Online translation sends the lookup text to the provider, AI context translation can include the surrounding sentence, and area recognition sends a cropped PNG to the configured AI provider.

## Run locally

Use Node.js 22.22.2 or later on the 22.x line, 24.15.0 or later on the 24.x line, or 26.0.0 or later, and npm.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. The following commands check and build the project:

```sh
npm run typecheck  # TypeScript
npm run test       # Vitest
npm run build      # Production files + native Service Worker in dist/
```

## Use LexiPDF on Android and iOS

- **Android.** Open the HTTPS site in Chrome, Edge, or Firefox. Open the browser menu and choose its **Install app** or **Add to Home screen** option, then launch LexiPDF from the home screen. [Chrome installation](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en) · [Firefox installation](https://support.mozilla.org/en-US/kb/use-web-apps-firefox-android)
- **iPhone and iPad.** Open the HTTPS site in Safari, tap **Share → Add to Home Screen**, enable **Open as Web App** if shown, and tap **Add**. [Apple installation guide](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios)
- **Touch controls.** Pinch to zoom, double-tap to switch between fit width and zoom, and tap the center of the page to toggle the reading controls on a phone. The bottom bar opens Outline, Translate, Notes, and Vocabulary. Long-press PDF text to look it up or annotate it from the bottom sheet.
- **Offline reading.** The production app needs a secure context to register its Service Worker. Use HTTPS when accessing it from another device. Open the installed app online once to cache the app, then open any PDF you intend to read offline. Cached recent PDFs, notes, and vocabulary remain local to that installation. Online and AI translations require a connection.
- **Open PDFs from your device.** Use **Open PDF** inside LexiPDF on any supported browser. On desktop Chromium browsers such as Chrome and Edge, the installed app can also open `.pdf` files from the operating system. [PWA file association](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Associate_files_with_your_PWA)

### Deploy over HTTPS

Run `npm ci` and `npm run build` with a supported Node.js version. Publish the entire `dist/` directory together, including `sw.js`, `manifest.webmanifest`, `icons/`, `assets/`, and `pdf-assets/`.

| Host | Build and publish settings |
| --- | --- |
| Cloudflare Pages | Connect the repository to a Pages project. Set the build command to `npm run build` and the output directory to `dist`. Open the assigned `https://…pages.dev` URL. [Pages build settings](https://developers.cloudflare.com/pages/configuration/build-configuration/) |
| Vercel | Import the repository with the Vite preset. Use `npm run build` and `dist` for any build and output overrides. Open the assigned `https://…vercel.app` URL. [Vercel Vite guide](https://vercel.com/docs/frameworks/frontend/vite) |
| GitHub Pages | In **Settings → Pages**, select **GitHub Actions** as the source. In the workflow, install with `npm ci`, run `npm run build`, upload `dist/` as the Pages artifact, and deploy it. The repository's relative Vite base supports project URLs such as `https://<user>.github.io/<repo>/`. [Vite Pages workflow](https://vite.dev/guide/static-deploy.html#github-pages) |

### Test on a phone over your local network

Connect your phone and development computer to the same network, run the command below, and open the network URL printed by Vite on your phone, for example `http://192.168.1.20:5173`.

```sh
npm run dev -- --host 0.0.0.0
```

PDF hashing and ID generation work over LAN HTTP, so you can open documents and save annotations while testing touch behavior. Test installation and offline caching with a production build served over HTTPS, since the service worker needs a secure context.

## Sync between desktop, Android, and iOS

On each device, open **Backup & sync → Cloud Sync**. Use the same Gist ID and filename or the same WebDAV file URL. Select **Test connection**, then **Sync now**. Enable **Auto-sync on launch** and select **Save sync settings** to have LexiPDF sync quietly when opened online.

The snapshot contains reading progress, notes, vocabulary, bookmarks, preferences, and deletion timestamps for up to 30 days. Keep a copy of each original PDF on every device where you read it. Opening the same PDF file restores its synced progress and overlays. PDF files, custom dictionaries, and translation caches stay on the device. Your AI API key and sync credentials also stay on the device.

### GitHub private Gist

1. In GitHub, open **Settings → Developer settings → Personal access tokens → Tokens (classic)**. Generate a classic token, choose an expiration, and select the `gist` scope. Copy the token when GitHub displays it. [GitHub token setup](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#creating-a-personal-access-token-classic)
2. In LexiPDF, choose **GitHub private Gist** and paste the token. On the first device, leave **Gist ID** blank and run **Sync now**. LexiPDF creates a secret Gist and fills in its ID. To use an existing secret Gist, enter the ID from the end of its URL.
3. On other devices, configure a token from the Gist owner’s account and enter the same ID and filename, which defaults to `lexipdf-sync.json`. GitHub's REST API handles browser CORS directly. Anyone holding the secret Gist URL can view its contents, so keep it private. [GitHub Gist visibility](https://docs.github.com/en/get-started/writing-on-github/editing-and-sharing-content-with-gists/creating-gists) · [GitHub API CORS](https://docs.github.com/en/rest/using-the-rest-api/using-cors-and-jsonp-to-make-cross-origin-requests)

### WebDAV

1. Choose **WebDAV** and enter the full HTTPS path to a file in an existing writable folder, such as `https://dav.example.com/reading/lexipdf-sync.json`. Use your WebDAV username and password or an app password.
2. If LexiPDF and WebDAV use different origins, configure your WebDAV server or reverse proxy to allow the LexiPDF origin, the `GET`, `PUT`, and `OPTIONS` methods, and the `Authorization` and `Content-Type` request headers. Allow the browser's unauthenticated OPTIONS preflight to reach the CORS handler. Use the final URL served by WebDAV, since redirects are rejected.
3. Test the connection, then sync to create the file if it is missing. If the connection fails, check the URL, origin and CORS headers. If uploading fails, check the account's write permission on the folder and file.

The **Local Backup** tab continues to export and restore `.lexipdf.json` snapshots, including v1 backups from earlier versions.

## Keyboard shortcuts

Press **?** or choose **Keyboard shortcuts** from the **⋯** menu for the full reference:

- **Ctrl/⌘ + K**: Command palette: every action, the outline, bookmarks, recent documents and settings
- **Ctrl/⌘ + O**: Open a local PDF
- **Ctrl/⌘ + F**: Search in document
- **[** / **]**: Previous / next page
- **Alt + ← / →**: Jump back / forward in navigation history
- **B**: Bookmark / unbookmark current page
- **Alt + 1–9**: Switch open document tab
- **+** (or **=**) / **-** / **0**: Zoom in / out / reset to 100%
- **G**: Toggle inline word glosses
- **L** / **Shift + L**: Toggle the reading lamp / reading ruler
- **Shift + F**: Toggle focus reading mode
- **Shift + A**: Toggle auto-scroll; **Space** pauses or resumes it, **Esc** stops it
- **W** / **F** / **Shift + W**: Fit width / fit page / fit column (column view); in column view **Space** and **Page Down** step through the columns
- **Enter** / **P** / **Esc** (link preview open): Jump to the target / pin the preview / close it
- **1–5** (with selection popover open): Apply Amber, Mint, Sky, Rose, or Violet highlight
- **Space** / **1–4** / **Ctrl/⌘ + Z** (Review words open): Show the answer / grade Again, Hard, Good or Easy / undo the last grade
- **C** / **J** (Review cloze open): Show another sentence / jump to the card’s source sentence
- **K** / **S** (Lookup popover open): Mark the looked-up word as known / save the looked-up word
- **E** (Term peek open): Edit the glossary term
- **Esc**: Dismiss active dialog/popover or exit an annotation placement tool

## Credits and data sources

- Word difficulty tiers and short meanings used for reading levels and suggested glosses are derived from **ECDICT** (MIT License; see [NOTICE](NOTICE)).
- Open-source fonts and runtime dependencies are listed in **Settings → About**.

## Project layout

| Path | Contents |
| --- | --- |
| `src/components/` | Reading desk, smart document tabs, PDF viewer, link/annotation/gloss layers, backup modal, translation, notes, and vocabulary UI |
| `src/core/pdf/` | PDF.js loading/rendering, text search, internal/external links, annotation geometry, standard PDF annotation export & native import |
| `src/core/translation/` and `src/core/text/` | Translation providers, dictionaries, and PDF text processing |
| `src/core/storage/` and `src/store/` | IndexedDB v3 persistence, workspace backup/restore, Markdown/CSV/Anki exports, multi-tab & study stores |
| `src/core/sync/` | GitHub Gist and WebDAV providers and workspace sync engine |
| `src/i18n/` | Zero-dependency typed `en` / `zh-CN` localization engine |
| `src/platform/` | Storage adapter contract and native PWA / File Handling integration |
| `src/styles/` | Theme tokens, CJK-aware editorial typography, layout, and viewer overlays |
| `tests/` | Unit and interaction test suite |
| `plans/` and `resolutions/` | Phase-by-phase implementation plans and architecture review records |
