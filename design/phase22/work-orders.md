# Phase 22 work orders

Each work order (WP) is written for **one agent**. It stands on its own once you have read [the brief](brief.md). Every work order inherits the rulings in brief §2, the rules in brief §4 and the evidence duty in brief §7. Those aren't repeated here.

Every work order uses the same headings: **Goal · Depends on · Specification · Steps · Files · Acceptance · Tests · Evidence**. Copy keys refer to [`copy/strings.md`](copy/strings.md). "Kit" means `design/phase22/`. "Plan" means `plans/22-phase22-learn-what-you-read.md`.

---

## WP0 · Kit assets and copy

**Goal.** Put every asset, token and string that later work orders need into the app, so that nobody else edits icons, art, tokens or i18n. Ship **no visible change**.

**Depends on.** Nothing. Runs in wave 1 beside WP1, and the two touch disjoint files.

**Specification**

| Item | Source | Target | Rule |
| --- | --- | --- | --- |
| 6 icons | kit `icons/LexiIconsPhase22.tsx` | append to `src/components/icons/index.tsx` | Exports `Cloze`, `WordContexts`, `GlossSuggest`, `WordKnown`, `ReadingLevel`, `Glossary`, unchanged |
| 5 drawings | kit `assets/` via `export-to-app.mjs --to-app` | `src/components/ornaments/art/{context-primary,known-tick,spot-known-words,spot-words-first,words-first}.svg` | Generated. Never hand-edited |
| Empty-state art | the generated snippet | `EmptyGlossaryIllustration` in `src/components/icons/EmptyIllustrations.tsx` | Paste beside the Phase 17 components. Delete `src/components/icons/EmptyIllustrations.phase22.txt` |
| Tokens | kit `tokens/phase22.next.css` | `src/styles/tokens.css` | Interface tokens go into each existing theme block. Page-mark tokens go into each existing `[data-paper]` block. High-contrast and forced-colours overrides go into the existing blocks of each kind. Values unchanged. Growth ≤ 3,000 B of entry CSS |
| Copy | `copy/strings.md` | `src/i18n/en.ts`, `src/i18n/zh-CN.ts` | Every key with exactly the value given, grouped next to related keys. The `whatsNew.*` values stay as they are (WP11 changes them) |
| R18 note | — | kit `manifest.json` `WordContexts.placement` | Remove "Palette: Show contexts for this word" and add `"$note": "Palette placement dropped in Phase 22 (brief R18)"` |

**Steps**

1. Cut `phase22/wp0-assets` from `phase22-learn`. Run `npm run build` and record the entry JS and CSS bytes in your notes. **This is the official Phase 22 baseline** (brief §4.3). Compare it with the brief's numbers and explain any difference.
2. Append the icons. Check that each renders with `stroke="currentColor"` at 16 and 20.
3. Run `node design/phase22/tools/export-to-app.mjs --to-app`. Paste the snippet's component into `EmptyIllustrations.tsx`, matching the house formatting, and delete the `.txt`. Run `npx vitest run tests/phase18Ornaments.test.tsx`: its art checks (no `<style>`, `<title>`, comments, hex, `xmlns`, `width`/`height`; no `sparkle|star`) now cover the five new files and must pass **without edits**. If one fails, fix it in the kit's generator (`build-assets.py`) only with the owner's approval. Never weaken the test.
4. Fold the tokens. Keep one short comment per block, `/* Phase 22 · … */`. Build again and record the entry CSS growth.
5. Add the strings, then run the existing i18n tests (`tests/phase5I18n.test.tsx` and its siblings). The key sets must stay equal, and no Chinese string may end with `。`.
6. Add the R18 note to `manifest.json`.
7. Write `tests/phase22Assets.test.ts`:
   - Every icon is exported and renders an `<svg>` with `currentColor`.
   - Each of the five art files exists and passes the house cleanliness rules (reuse the helper from the Phase 18 test if it's exported; otherwise inline the same regexes).
   - `EmptyGlossaryIllustration` renders `aria-hidden`.
   - **Token coverage:** parse every custom property the kit's `tokens/phase22.next.css` defines and assert each is defined in `tokens.css` for Paper, Sepia and Dark (and, for page-mark tokens, for every `[data-paper]` mode).
   - **Copy fidelity:** parse the tables in `design/phase22/copy/strings.md` and assert that every key exists in both locales with exactly the listed value. Rows marked *(WP11)* are skipped.
8. Write `tests/phase22Guards.test.ts`. For every Phase 22 source file in brief §3.1 (hard-code the list), when the file exists: no hex colour (`#rgb`, `#rrggbb`, `#rrggbbaa`) outside comments, no `Sparkles` import, no `speechSynthesis`, `SpeechRecognition` or `new Audio(` and no literal `ms` / `s` durations in CSS. Missing files are skipped with `it.skipIf`. WP11 removes the skips.
9. Run `python3 design/phase22/tools/contrast.py`. It must still pass, because you copied the values unchanged.

**Files.** You own: `src/components/icons/index.tsx`, `src/components/icons/EmptyIllustrations.tsx`, `src/components/ornaments/art/` (the five new files only), `src/styles/tokens.css`, `src/i18n/en.ts`, `src/i18n/zh-CN.ts`, `design/phase22/manifest.json` (R18 only), `design/phase22/export/` (regenerated preview, if the script touches it), `tests/phase22Assets.test.ts`, `tests/phase22Guards.test.ts`. Touch nothing else.

**Acceptance**
- No visible change anywhere in the app. Entry JS grows by 0 B (nothing imports the new code yet). Entry CSS grows by ≤ 3,000 B and stays ≤ 132,960 B.
- `npx tsc --noEmit`, the full suite (three runs) and `npm run build` pass. `contrast.py` passes.
- No `.txt` file left under `src/`.

**Tests.** `tests/phase22Assets.test.ts`, `tests/phase22Guards.test.ts`.

**Evidence.** `notes.md` with the baseline, the CSS growth and the test list. One PNG, `icons--paper--en.png`: a temporary scratch render of the six icons at 16 and 20 px on Paper and Dark. Make it with a throwaway HTML page **outside `src/`**, or crop the review board's Icons section, and say which you used.

---

## WP1 · Contracts and storage

**Goal.** Freeze every contract in brief §3.2, implement storage, sync, backup and merge rules for every new field (brief §3.4), and create the mount point for the background runtimes. Ship **no visible change**.

**Depends on.** Nothing. Runs in wave 1 beside WP0.

**Specification**

1. **Types**, exactly as brief §3.2 and plan §3.5, in `src/types/vocab.ts` (`TierLevel`, `VocabularyPreferences`, `VocabContext`, `contexts?` on `VocabEntry`, `KnownWordRecord`, `ReadingLevel`), new `src/types/glossary.ts` (`GlossaryTerm`, `DocumentGlossary`), new `src/types/text.ts` (`PageTextModel`, `TextParagraph`, `TextSpan`, `TextToken`, `PageTextSource`), `src/types/pdf.ts` (`PdfDocumentMeta.glossary?`, `.level?`; `ReaderPreferences.vocabulary?`, `.glossary?`), `src/types/backup.ts` (`data.knownWords?: KnownWordRecord[]`), `src/types/translation.ts` (`TranslationResult.glossaryTerms?: string[]`, `ParagraphTranslation.outdated?: boolean`, `ParagraphTranslation.glossaryTerms?: string[]`, and `glossaryHash?: string` on whatever type the translation cache record uses). Re-export them from `src/types/index.ts`.
2. **Vocabulary preferences.** `src/core/vocab/vocabularyPreferences.ts`: `DEFAULT_VOCABULARY` and `resolveVocabulary(prefs?: Partial<VocabularyPreferences>): VocabularyPreferences`. It clamps `comfortableFrom` to 90–99 and `easyFrom` to 95–100, keeps `easyFrom > comfortableFrom` (raising `easyFrom` if needed), and drops an unknown `glossTier`. Sanitise `ReaderPreferences.glossary` (≤ 200 terms, field caps from brief §4.9) where preferences are loaded.
3. **Reader store.** Add `patchDocumentMeta(documentId, patch: { glossary?: DocumentGlossary; level?: ReadingLevel | null })` to the reader actions. It updates the open document's `docMeta` in state, the recents list if it holds metadata, and IndexedDB, through the store's existing queued write path. `null` removes the field. Follow how `editInferredOutline` does it.
4. **Settings keys.** Extend the `settings` key union in `db.ts` with `'knownWords' | 'clozeRotation'`, and add `knownWordsStorage.get()/put(record map)` and `clozeRotationStorage.get()/put(map)`, with sanitisers (lemma `^[a-z][a-z'-]{1,47}$`, finite timestamps).
5. **Legacy contexts.** `src/core/vocab/contextsRead.ts`:
   - `entryContexts(entry): VocabContext[]`. Returns `entry.contexts` when present. Otherwise it returns one context from `contextSentence` (`source: 'saved'`, `primary: true`, a stable id derived from the entry id, `wordStart` from a case-insensitive search for `entry.word`, then for `entry.normalized`, else `-1`).
   - `primaryContext(contexts)`: the `primary` one, else the first.
   - `withContexts(entry, contexts): VocabEntry`. Sets `contexts`, sets `contextSentence` to the primary sentence, and keeps every other field.
6. **Merges.** `src/core/vocab/mergePhase22.ts` (pure):
   - `mergeContexts(a, b)`: union by normalised sentence (lower case, folded whitespace, punctuation and digits removed). When both sides have the same sentence, keep the one with `primary`, else the newer `addedAt`. At most one `primary` survives (the newer). Order: primary, then `manual` and `saved`, then newest. Cut to 5.
   - `mergeKnownWords(a, b)`: per lemma, the record whose latest of `at` / `removedAt` is newer.
   - `mergeGlossary(a, b, aOpenedAt, bOpenedAt)`: modelled on `mergeInferredOutlines`. Take detected `items` from the higher `algorithm` (on a tie, the more recently opened side). Merge `edits.changed` per term by `edits.changedAt`, and union `edits.removed` (a later `changedAt` for the same id un-removes it). Reader-added terms (`source: 'reader'`) are unioned by id, with changes applied by `changedAt`.

   Wire them into `syncMerge.ts`: vocab records that match by `normalized` merge their `contexts` with `mergeContexts`, whichever record wins otherwise. `mergeDocument` merges `glossary`. `data.knownWords` merges. Strip `level` from every document in **both** sync snapshots and backup export.
7. **Backup.** `backup.ts` exports and imports `data.knownWords`, and the existing document and vocab paths carry `glossary` and `contexts`. Import sanitises every new field. A v0.12 snapshot (no new fields) imports cleanly into v0.13. A v0.13 snapshot keeps `contextSentence` on every vocab entry, so v0.11 and v0.12 readers still show a sentence.
8. **D6.** When a document is deleted (find the existing delete path in `db.ts`), remove `documentId` and `rects` from every context that points at it, in the same transaction. Contexts keep their text and `documentName`.
9. **Word-mark sources.** `src/store/wordMarkSources.ts`, exactly the API in brief §3.2, as a tiny external store (`subscribe` / `getSnapshot` style, like `glossExposure.ts`). `version` increments on every input change. Inputs per document are kept in a `Map` that is cleared by `setDocumentTerms(id, [])`. Events are synchronous fan-out with listener isolation: one throwing listener must not stop the others.
10. **Review deck options.** `reviewDeckState.ts`: `openReviewDeck(options?)` and `getReviewDeckOptions()`, as brief §3.2. Calling `openReviewDeck()` with no arguments behaves exactly as today.
11. **One-time hints.** `src/store/onceHints.ts`, as brief §3.2. `firstStepsState.ts` `replayFirstSteps()` also clears both hint keys. That is the only edit in that file.
12. **Runtime mount.** Create `src/components/learning/LearningRuntime.tsx`, which lazily renders `VocabularyRuntime` and `GlossaryRuntime` from their own files. Create both as stubs: `export default function VocabularyRuntime() { return null; }`. In `App.tsx`, mount `<LearningRuntime />` once, through `React.lazy`, after the shell is idle (follow how the other lazy shell pieces are mounted), inside the providers it needs. It must stay out of `CORE_ASSETS`.

**Steps.** Do 1–2 first and commit (`feat(phase22): add learning contracts`) so the types are stable early. Then do 3–8 with tests, then 9–12.

**Files.** You own: `src/types/{vocab,glossary,text,pdf,backup,translation,index}.ts`, `src/core/vocab/{vocabularyPreferences,contextsRead,mergePhase22}.ts`, `src/core/storage/{db,syncMerge,backup}.ts`, `src/store/{useReaderStore.tsx,readerState.ts}` (the action and defaults only), `src/store/{wordMarkSources,onceHints}.ts`, `src/components/vocab/reviewDeckState.ts`, `src/components/layout/firstStepsState.ts` (one function), `src/components/learning/*`, `src/App.tsx` (one mount), `tests/phase22Contracts.test.ts`, `tests/phase22Storage.test.ts`.

**Acceptance**
- No visible change. Entry JS growth ≤ 2,048 B. Entry CSS growth 0.
- Every function above is covered by a test. Round trips: v0.12 snapshot → v0.13 import; v0.13 snapshot → a v0.12-shaped reader (simulate by deleting the new fields after parsing; `contextSentence` is still present); v0.13 → v0.13 merge of two profiles.
- Merges are deterministic: merging `a` with `b` equals merging `b` with `a` for contexts and known words (property test over 200 random cases with a seeded PRNG).
- `LearningRuntime` loads lazily. `dist/index.html` doesn't reference it.

**Tests.** `tests/phase22Contracts.test.ts` (sources store, events and listener isolation, deck options, hints and their reset, preference resolution and clamping), `tests/phase22Storage.test.ts` (accessors with `fake-indexeddb`, D6, `entryContexts` and `withContexts`, the three merges, snapshot round trips, level stripped from sync and backup).

**Evidence.** `notes.md` with a **Contracts** section that copies the final signatures verbatim. Later work orders consume these, and the reviewer checks them against brief §3.2. No screenshots.

---

## WP2 · Page text model and word marks

**Goal.** Know which words sit where on each page, and draw every word mark (saved, suggested, term, known tick) from that one map. With only saved words and today's settings, the saved-spot gloss stays pixel-identical to v0.12, and saved words also gloss their first occurrence on every other page (D2).

**Depends on.** WP1 (types, `wordMarkSources`). WP0's tokens and strings must be merged before you take screenshots.

**Specification**

1. **Sentences** (`src/core/text/sentences.ts`): `splitSentences(text): TextSpan[]`. Use `TextSegmenter` with `granularity: 'sentence'`, then merge false breaks after `et al.`, `e.g.`, `i.e.`, `cf.`, `Fig.`, `Figs.`, `Eq.`, `Eqs.`, `Sec.`, `No.`, `vs.`, `approx.`, `resp.`, single-letter initials (`J. Smith`), decimals (`3.5`), and numbered citations followed by lower case. Keep the abbreviation list exported and tested.
2. **Tokens** (`src/core/text/tokens.ts`): `tokenize(text, sentences): TextToken[]`. Use `granularity: 'word'` and `isWordLike` only. Keep Latin-script words of 2 or more letters (letters, internal `'` `’` `-`). `surface` is NFKC, `normalized` is `normalizeVocabWord(surface)`, `lemmas` is `getLemmaCandidates(normalized)`, and `sentence` is the index of the containing span. CJK produces no tokens.
3. **Page text model** (`src/core/pdf/pageText.ts`): `loadPageText(doc, docInstance, page, signal?)` and `peekPageText(doc, docInstance, page)` (R8), built from `loadPageLayout` (no second `getTextContent()`), skipping `noise` paragraphs. Each paragraph's `text` is the same cleaned text the lamp and bilingual panel use. Keep an LRU of 24 pages keyed like the paragraph cache. Add a clear hook in `paragraphCache.ts` so `clearDocumentParagraphCache` and `clearParagraphCache` empty it too (the only edit there). Build in slices of at most `INDEX_SLICE_MS` (8 ms) through `readerIdle()`, yielding while any pane scrolls or zooms. Export a `createPageTextSource(doc, docInstance): PageTextSource` for WP8 and WP9. **Lazy:** this module and the two above must load through dynamic `import()`, never from the entry chunk.
4. **When to build.** Only for pages that are visible ± 1, and only while **G** is on. With **G** off, Phase 22 does no per-page text work at all. The reading-level and term scans (WP8, WP9) use their own source and are separate.
5. **Geometry** (`src/components/viewer/wordGeometry.ts`): map each paragraph's cleaned text onto the ready text layer's `textDivs` using the grapheme-range technique of `search.ts` `indexText`. Build a DOM `Range` for each **needed** token (at most 30 per page), read `getClientRects()`, merge rects on one line, and convert to normalised page rects with the rotation-aware line logic of `textReferences.ts`. Measure once per text-layer render, in an idle slice after the layer appears, and cache with the model. A token that can't be located gets no mark. Pages without a text layer get no marks.
6. **Word marks** (`src/core/vocab/wordMarks.ts`, pure): `computeWordMarks(page, inputs)` with plan §3.4's priority (term, then saved, then suggested), plus:
   - R11: on the page where an entry was saved (`entry.documentId` and `entry.pageNumber` match), its only mark is the **saved spot**, which uses `entry.rects[0]` exactly as today (no geometry). Elsewhere, the first occurrence per page.
   - R12: terms mark their first occurrence per page, never inside `definedAt`'s sentence. Multi-word terms match token runs of up to 4 tokens. A term with `caseSensitive` (acronyms) matches the surface exactly. Others match on normalised form or lemma.
   - A word is saved when its `normalized` form, or any lemma, matches an entry's `normalized` or `lemma`.
   - Suggested: `tier.above(lemma)`, not known, not saved, not a term, and `tier.meaning(lemma)` exists. First occurrence per page.
   - If more than 25 candidates exist, return saved marks only. Never more than 60.
   - Saved entries whose lemma is **known** still get their mark, flagged `hidden: true`, which renders as the fading-gloss *hidden, peeks on hover* state.
   - Recomputation is triggered by `wordMarkSources` `version` and vocabulary changes, for **cached pages only**. It never re-extracts text.
7. **`useWordMarks(windowId, doc, docInstance, page)`** (`src/store/useWordMarks.ts`): returns `{ marks: Array<WordMark & { rects: NormalizedRect[] }>, termsOn: boolean }`. It is memoised per page, and its identity is stable when nothing changed.
8. **GlossLayer** (`src/components/viewer/GlossLayer.tsx`) renders from `useWordMarks`:
   - **Saved:** the existing `.gloss-anchor` + `.gloss-chip`, unchanged markup, attributes and styles. Focus pulse, fading opacity, hover and long-press peek all behave exactly as today.
   - **Suggested:** `.word-mark[data-kind="suggest"]` (dotted underline) plus `.gloss-chip.gloss-suggest` with the short meaning. `aria-hidden`. Enters with `data-state="entering"` (fade, `--dur-3`, no stagger) the first time the page's marks are ready.
   - **Term:** `.term-mark[data-term-id]`, drawn only when the overlay has `data-terms="on"` (**G** on and the document has terms). Hit area 4px above and below the word. After `PEEK_HOVER_DELAY_MS` of hover, call `getTermPeekHandler()?.open(termId, documentId, rect, 'pointer')`; on leave call `close()`. No handler means nothing happens. Term marks are `aria-hidden` and not focusable, because the Glossary panel is their keyboard path.
   - **Known:** subscribe to `announceKnown`. For the announced lemma, every suggested mark on this page enters `data-state="known"`. If the announcement names this page and rects, the `known-tick.svg` glyph is drawn at the word's right edge (2px gap, vertically centred) with `.known-tick` motion. After the kit's sequence (tick `--dur-3`, hold `--dur-3`, fade `--dur-3 × --exit-factor`, about 650 ms), remove the marks and the tick on `animationend`. Under reduced motion, remove them at once and draw no tick.
   - **Exposure:** the IntersectionObserver now runs whenever **G** is on, not only with fading. When a saved chip (not the saved spot) has been fully visible for `GLOSS_EXPOSURE_DWELL_MS` while the tab is visible, emit `emitSavedGlossSeen` with the token's sentence text, offsets and rects. Exposure counting for fading glosses runs only when fading is on, exactly as today. Both share one observer callback.
   - **Describe glosses:** when `describeGlosses` is on, set `aria-description` on the text-layer span that holds each saved or suggested word, using `gloss.describeSaved` / `gloss.describeSuggested`. Remove it when the setting turns off or the mark goes.
9. **CSS:** fold the kit's `components/word-marks.next.css` and the matching rules from `motion/phase22.next.css` (suggest entering, known, known tick, term entering) into `src/styles/annotations.css` next to `.gloss-chip`, with their reduced-motion blocks. Entry CSS growth ≤ 2,000 B.
10. **PdfPage.tsx.** Pass what GlossLayer needs (`doc`, `docInstance`, `windowId`, and a way to read the ready text layer, such as a ref or callback that `RenderedPage` already has) as **props only**. Change nothing in rendering, canvas or scheduling.
11. **Long-document fixture:** `tests/fixtures/longPaper.ts` generates 300 synthetic `PageTextLayout` pages (about 450 words each, with repeated words, acronyms and abbreviations) for tests.
12. **Sentence corpus:** write `design/phase22/corpus/sentences.txt` with **200** cases in the register of scientific papers. Write them yourself, and don't paste text from real papers. Format: one paragraph per line, sentence boundaries marked with ` ⟂ ` (space, U+27C2, space), and `#` lines as comments. Cover abbreviations, citations (`[12]`, `(Smith et al., 2019)`), decimals, inline equations, hyphenated line-break words as `cleanPdfText` leaves them, and 10 CJK or mixed paragraphs (passthrough).

**Steps**

1. **First commit, before any refactor:** `test(phase22): pin v0.12 saved-spot gloss markup`. It adds `tests/phase22GlossLayer.test.tsx` with a snapshot of GlossLayer's saved-spot output (anchor style, chip attributes, classes, text) for a fixed set of entries, rotations 0/90/180/270, with and without fading. This snapshot must stay **byte-identical** through your work. The reviewer will check that this commit comes first.
2. `sentences.ts` + corpus test. `tokens.ts`. `pageText.ts` + LRU + slicing (fake clock). `wordGeometry.ts` (jsdom with stubbed `getClientRects`, four rotations). `wordMarks.ts`. `useWordMarks`. GlossLayer. CSS. `longPaper.ts` and the performance tests.
3. Browser checks on the 12-page fixture and a real paper (brief §9).

**Files.** You own: `src/core/text/{sentences,tokens}.ts`, `src/core/pdf/pageText.ts`, `src/core/pdf/paragraphCache.ts` (clear hook only), `src/components/viewer/{wordGeometry.ts,GlossLayer.tsx}`, `src/components/viewer/PdfPage.tsx` (GlossLayer props only), `src/core/vocab/wordMarks.ts`, `src/store/useWordMarks.ts`, `src/styles/annotations.css`, `tests/fixtures/longPaper.ts`, `design/phase22/corpus/sentences.txt`, `tests/phase22{Sentences,PageText,Geometry,WordMarks,GlossLayer}.test.ts(x)`, `tests/phase22Perf.test.ts`.

**Acceptance**
- The saved-spot snapshot from step 1 is unchanged. In the browser, a word saved on page 2 of the fixture renders at the same pixel position and look as v0.12 at 100 % and 150 % (crop comparison).
- With **G** on, that word is also glossed at its first occurrence on pages 1, 3 and 4, and in a second cached document that contains it. With **G** off, nothing is drawn and no page text is built (assert with a spy in tests).
- `computeWordMarks` runs in ≤ 2 ms per page with 5,000 saved and known words (benchmark test with a generous CI margin; record the local numbers).
- Page text slices never exceed 8 ms of work by the fake clock. In the browser, on the 300-page PDF, there are no long tasks over 50 ms from Phase 22 code, and marks appear ≤ 500 ms after a page's text layer (measure with temporary `performance.mark`s, listed in your notes).
- **Zero** extra canvas draws: the existing render-count and page-geometry tests pass **unedited**, and a new test toggles **G**, a tier source and terms through `wordMarkSources` and asserts the draw count stays the same.
- With a tier source and terms published by test helpers: suggested marks use dots, terms use dashes and appear only under **G**, the known sequence runs and cleans up, reduced motion removes everything at once, and hovering a term calls the registered handler after 350 ms.
- CLS = 0 while toggling **G** on and off on a page with saved, suggested and term marks.
- Entry JS growth ≤ 4,096 B. Entry CSS growth ≤ 2,000 B. `pageText`, `sentences` and `tokens` are in a lazy chunk.

**Tests.** `phase22Sentences.test.ts` (corpus ≥ 97 % exact boundaries, abbreviation list, decimals, citations, CJK passthrough), `phase22PageText.test.ts` (model from layout fixtures, noise skipped, LRU 24, clear hook, slicing by fake clock, nothing built with **G** off), `phase22Geometry.test.tsx` (range → rects in four rotations, multi-line merge, unlocatable tokens produce nothing, the 30-token cap), `phase22WordMarks.test.ts` (priority, first occurrence, R11, R12, lemma matching, the 25/60 limits, known saved → hidden, recompute without re-extraction), `phase22GlossLayer.test.tsx` (snapshot, suggested and term rendering, known sequence, reduced motion, seen events after the dwell, exposure counting unchanged, describe-glosses attributes, draw counts), `phase22Perf.test.ts` (300-page fixture, slice budget, marks budget).

**Evidence**
- `glosses-saved-spot--paper--en.png` plus `glosses-saved-spot--board-vs-app.png` (v0.12 crop beside v0.13 crop at 100 % and 150 %).
- `glosses-first-occurrence--{paper,sepia,dark}--en.png` (page 3 of the fixture, **G** on).
- `marks-all-kinds--{paper,sepia,dark}--en.png`. Temporarily publish a tier source and two terms from the console (list the snippet in **Temporary edits**), on a real paper at 100 %.
- `marks-all-kinds--hc.png` (forced colours).
- `known-sequence--reduced.png` (after K under reduced motion: no tick, mark gone).
- **Performance:** long-task log, mark latency samples, `computeWordMarks` timings, draw counts before and after.

---

## WP3 · Living contexts

**Goal.** A saved word gathers the sentences you meet it in (saved, looked up, seen), up to five, with protection for the ones you chose. The reader can make one main, remove one or add one. Data and store only, no list UI (that's WP7).

**Depends on.** WP1 (`VocabContext`, `entryContexts`, `withContexts`, merges, `subscribeSavedGlossSeen`). WP2 emits the *seen* events, but you can test against the bus without it.

**Specification** (plan W1, with brief §4.9)

1. `src/core/vocab/contexts.ts` (pure):
   - `contextKey(sentence)`: the same normalisation WP1's merge uses. Import it from `mergePhase22.ts` if WP1 exported it. Otherwise ask the owner to have WP1 export it rather than duplicating it.
   - `isDifferent(sentence, kept)`: Jaccard similarity of word sets below 0.8 against every kept context.
   - `trimSentence(sentence, wordStart, wordLength)`: at most 400 characters, cut at word boundaries with `…`, always keeping the word, with offsets adjusted.
   - `locateWord(sentence, entry)`: offsets of the first token whose normalised form or a lemma matches the entry's `normalized` or `lemma`, else `-1`.
   - `captureContext(contexts, candidate, now): { contexts; result: 'added' | 'replaced' | 'duplicate' | 'full' | 'daily-limit' }`. The capacity, replacement and protection rules are plan W1's. The one-per-document-per-day limit is derived from kept contexts (`documentId` + local day of `addedAt`, using `localDay()` from `glossExposure.ts`).
   - `setPrimary`, `removeContext`, `addManual` (manual contexts are protected, and `full` when all five are protected).
2. **Store** (`useVocabStore.tsx`):
   - **Save:** a new entry gets one `saved` + `primary` context from its sentence, document, page and rects.
   - **Lookup:** in `useTranslationStore.tsx` `select()`, next to `noteGlossLookup`, call a new `vocab.noteLookupContext(selection, documentId)`. It captures a `lookup` context only if the word is already saved. This is the only edit in that file (brief §5.3).
   - **Seen:** at store creation, subscribe to `subscribeSavedGlossSeen` and capture `seen` contexts. Resolve `documentName` from the reader store's open documents or recents.
   - **Actions:** `makeMainContext(entry, contextId)`, `removeContext(entry, contextId)` (undoable through history with toast `vocab.contextRemoved` and label `history.actionRemoveContext`), `addManualContext(entry, sentence, source: { documentId, pageNumber, rects? })` (toasts `vocab.contextAdded` / `vocab.contextFull`). Every write goes through `withContexts`, so `contextSentence` always equals the primary sentence.
   - With **G** off nothing is seen, so nothing is captured. That is intended.
3. Exposure counting for fading glosses is unchanged.

**Files.** You own: `src/core/vocab/contexts.ts`, `src/store/useVocabStore.tsx`, `src/store/useTranslationStore.tsx` (one call in `select()`), `tests/phase22Contexts.test.ts`, `tests/phase22ContextStore.test.tsx`.

**Acceptance** (plan §8.5)
- A saved word whose gloss is seen for 1.5 s in a second document gains a `seen` context. The same sentence again adds nothing. A near-duplicate (Jaccard ≥ 0.8) adds nothing. A second new sentence from the same document on the same day adds nothing.
- A sixth context replaces the oldest `seen` or `lookup` one, never a `saved`, `manual` or `primary` one. When all five are protected, it's dropped.
- `contextSentence` always equals the primary sentence after every action, and `removeContext` undo restores the exact context, including its id and position.
- Entry JS growth ≤ 1,024 B.

**Tests.** `phase22Contexts.test.ts` (every pure rule, including trimming and offsets with Unicode, and the daily limit across midnight with a fake clock), `phase22ContextStore.test.tsx` (save, lookup and seen captures through the store with `fake-indexeddb`; undo; legacy entries without `contexts`; a deleted document's contexts still listed without a link).

**Evidence.** `notes.md`. After WP2 has merged into `phase22-learn`, merge it into your branch and record `contexts-captured--paper--en.png`: DevTools › IndexedDB showing one entry with `saved`, `lookup` and `seen` contexts captured from the 12-page fixture and a second PDF. Until then, write "pending WP2" under **Evidence index**.

---

## WP4 · Tiers, known words and reading level (engines)

**Goal.** The data and rules behind suggested glosses and reading levels: an offline generator for tier data and short meanings, a lazy loader, a known-word store with import and export, and pure reading-level arithmetic. No UI (that's WP8).

**Depends on.** WP1. **Owner input needed:** the ECDICT dictionary CSV (MIT). The owner downloads it and gives you its path. **Don't download it yourself, and never commit it.**

**Specification**

1. **Generator** (`scripts/build-word-tiers.mjs`, run by hand: `node scripts/build-word-tiers.mjs <path-to-ecdict.csv>`):
   - Parse the CSV with a streaming parser you write (quoted fields with embedded newlines; no dependencies). The columns used are `word`, `translation`, `tag`, `frq`, `exchange`.
   - **Lemmas only:** skip rows whose `exchange` has a `0:` base form different from the word. Keep lowercase Latin words of 2–48 characters (`'` and `-` allowed inside).
   - **Levels:** `tag` tokens `cet4`, `cet6`, `ielts`, `toefl`, `gre` → bits 0–4. **Bands:** `frq` rank ≤ 2,000 → 1, ≤ 5,000 → 2, ≤ 10,000 → 3, ≤ 20,000 → 4, else 0. Include a lemma when it has any level bit or a band.
   - **`src/data/wordTiers.json`:** `{ "v": 1, "levels": ["cet4","cet6","ielts","toefl","gre"], "bands": [2000,5000,10000,20000], "groups": { "<code>": "<sorted lemmas joined by spaces>" } }`, where `code = levelBits | band << 5`. Grouping keeps the file small. You may choose a more compact encoding if it's documented in the script header, decoded by the loader, and tested.
   - **`src/data/tierMeanings.json`:** `{ "v": 1, "m": { "<lemma>": "<meaning>" } }` for lemmas that have a level bit but **not** `cet4`. The meaning is the first sense of `translation`: drop part-of-speech prefixes (`n.`, `vt.`, `adj.`, `[计]` and the like), cut at the first `,` `，` `;` `；`, trim, and keep at most 10 characters (cut with no ellipsis; the gloss label adds its own). Skip empty results.
   - Print counts per level and band and the raw and gzip sizes of both files. **Exit non-zero** when `wordTiers.json` > 60 kB gzip or `tierMeanings.json` > 160 kB gzip. If a budget can't be met, stop and ask the owner. Don't drop data on your own.
   - Commit both outputs. Write `NOTICE` at the repository root crediting ECDICT (name, URL `https://github.com/skywind3000/ECDICT`, MIT licence text). WP11 adds the README line.
2. **Loader** (`src/core/vocab/wordTiers.ts`): `loadWordTiers(): Promise<WordTiers>` and `loadTierMeanings(): Promise<TierMeanings>`, each a dynamic `import()` of its JSON, cached after the first load. `WordTiers`: `rank(lemma): TierLevel | undefined` (easiest level), `band(lemma): 0–4`, `above(lemma, level)`, `atOrBelow(lemma, level)`, `lemmaFor(word): string` (the first `getLemmaCandidates` candidate present, else the normalised word). Level order: `cet4 < cet6 < ielts < toefl < gre`. Neither JSON may reach the entry chunk or `CORE_ASSETS`.
3. **`createTierSource(level, tiers, meanings): TierSource`** (brief §3.2), for WP8 to publish.
4. **Known words** (`src/core/vocab/knownWords.ts`, pure):
   - `effectiveKnown(records, entries, matureAsKnown): Set<string>`: reader and import records without `removedAt`, plus, with `matureAsKnown`, the lemmas of entries whose `review.stability ≥ 90`.
   - `parseKnownList(text, tiers?)`: TXT or CSV (first column), BOM, quotes, `#` comments, blank lines. Lemmatise with `tiers.lemmaFor` when tiers are given. Returns `{ lemmas, recognised, skipped }`, where *recognised* means a Latin word of ≥ 2 letters. Numbers, CJK and symbols are skipped, and blank lines don't count.
   - `formatKnownList(records)`: one lemma per line, sorted, with a trailing newline.
5. **Store** (`src/store/useKnownWords.tsx`): module-level, loaded lazily from `knownWordsStorage`, with queued writes. Actions:
   - `markKnown(lemma, source)` and `markUnknown(lemma)`, recorded in history (label `history.actionMarkKnown`) with toasts `gloss.markedKnown` / `gloss.markedUnknown`.
   - `importLemmas(lemmas)`, which returns the count of new ones.
   - `clearAll()`, undoable with label `history.actionClearKnown` and toast `known.cleared`.
   - `exportText()`.

   It publishes `setKnownSource(effectiveKnown(...))` whenever records, vocabulary or `matureAsKnown` change. It also exposes `knownVersion()` (the effective set's size) for reading-level staleness.
6. **Reading level** (`src/core/vocab/readingLevel.ts`, pure):
   - `STOP_WORDS`: a set of ≤ 200 English function words.
   - `computeReadingLevel(pages: AsyncIterable<PageTextModel> | PageTextModel[], { known, tiers, tier, comfortableFrom, easyFrom }, signal): Promise<ReadingLevel>`. Coverage and bands follow plan W3 with R13. *Known* = the effective known set ∪ lemmas `atOrBelow(tier)` ∪ band 1 (top 2,000). Stop words and numbers are excluded from both counts. `recognised` < 300 yields `hardWords: []`.
   - `samplePages(numPages)`: every page up to 300; otherwise 60 evenly spaced pages, `sampled: true`.
   - `scanReadingLevel(source: PageTextSource, options, signal)`: walks `samplePages` through `source.load` and yields between pages.
   - `isStale(level, { knownVersion, tier, comfortableFrom, easyFrom })` (R13).
   - `wordsToKnowFirst`: up to 20 lemmas `above(tier)`, not known, ordered by count in the document descending, then by easiest level descending (rarer first), then alphabetically.

**Files.** You own: `scripts/build-word-tiers.mjs`, `src/data/wordTiers.json`, `src/data/tierMeanings.json`, `NOTICE`, `src/core/vocab/{wordTiers,knownWords,readingLevel}.ts`, `src/store/useKnownWords.tsx`, `tests/phase22{Tiers,KnownWords,ReadingLevel}.test.ts`.

**Acceptance**
- The generator runs on the owner's CSV, prints its table, and both outputs are within budget. Running it twice produces byte-identical files.
- `phase22Tiers.test.ts` reads the committed files, decodes them, asserts the gzip budgets (`zlib.gzipSync`), and spot-checks 20 lemmas whose tags you verified by hand against the CSV (listed in your notes).
- Neither JSON appears in `dist/index.html` or the entry chunk. Entry JS growth ≤ 1,024 B.
- Reading-level arithmetic matches hand-computed fixtures. Sampling picks 60 evenly spaced pages above 300. Staleness follows R13.

**Tests.** `phase22Tiers.test.ts`, `phase22KnownWords.test.ts` (parsing edge cases, lemmatising, maturity rule, store actions with undo and sync-shaped records, the published source updates), `phase22ReadingLevel.test.ts` (coverage, bands at the thresholds, sampling, < 300 recognised, staleness, ordering of words to know first).

**Evidence.** `notes.md` with the generator's printed output, the size table, and the 20 hand-checked lemmas with their tags and meanings. No screenshots.

---

## WP5 · Glossary engine and translation prompts

**Goal.** Detect the terms a document defines, keep a per-document and a desk-wide glossary the reader can edit, publish terms to the page, and make AI translation use the reader's term translations. No panel or peek UI (that's WP9).

**Depends on.** WP1.

**Specification**

1. **Detection** (`src/core/text/terms.ts`, pure, `TERMS_ALGORITHM = 1`): the four patterns in plan W4. Initial-letter matching in the Schwartz–Hearst manner allows one skipped stop word and a plural `s`. Reject parentheticals that are years, section references, statistics, single letters or all digits. `detectTerms(paragraph: TextParagraph, page: number): DetectedTerm[]` and `scanDocumentTerms(source: PageTextSource, references: { page: number } | undefined, signal): Promise<GlossaryTerm[]>`. The scan stops at the *References* page, which the caller supplies from the outline (WP9 finds it: an outline title matching `references|bibliography|参考文献`, case-insensitive). The first definition wins, and its page and top are recorded. Term ids are a stable hash of the normalised term.
2. **Corpus:** write `design/phase22/corpus/terms.txt` yourself (don't copy from papers): ≥ 60 positive lines `+ <sentence> => <TERM> | <expansion>` and ≥ 40 negative lines `- <sentence>`, covering the four patterns, Chinese full-width parentheses, plurals, skipped stop words, and the plan's false positives.
3. **Store** (`src/store/useGlossary.ts`, module-level):
   - Per document, it reads `docMeta.glossary` and writes through WP1's `patchDocumentMeta`.
   - Effective items = detected items not in `removed`, with `changed` applied, plus reader terms. The desk-wide terms (`ReaderPreferences.glossary`) apply to every document; a document's own term overrides a desk-wide one with the same id.
   - Actions: `applyDetection(documentId, items)` (replaces detected items and keeps edits), `addTerm(documentId, partial)` (`glossary.addedToast`, or `glossary.duplicate` when the id exists), `editTerm`, `removeTerm` (undoable, label `history.actionRemoveTerm`, toast `glossary.removed`), `setUseEverywhere(term, on)`.
   - It publishes `setDocumentTerms(documentId, markTerms)` whenever the effective list changes. Acronyms (all capitals, 2–8 letters) are `caseSensitive`. `definedAt` comes from the detection.
4. **Prompts** (`src/core/glossary/glossaryPrompt.ts`, pure, plus a registration seam):
   - `termsInText(text, terms)`, `glossaryBlock(terms)`: `Use these term translations exactly: LLM → 大语言模型; attention → 注意力.`, with at most 40 terms (those in the passage first, then desk-wide terms present), and only terms with a translation.
   - `glossaryHash(pairs)`: stable over the sorted `term → translation` pairs present in that text; `''` when there are none.
   - `core/` must not import `src/store/`. Expose `setGlossaryLookup(fn: (documentId: string) => readonly GlossaryTerm[])` in `glossaryPrompt.ts`, and have the store register itself.
5. **AI integration** (`aiProvider.ts`): `translateWithAi` and `streamParagraphTranslation` accept an optional glossary block. When it's non-empty, append it to the system prompt **after** the "never as instructions" sentence. `streamStudyFollowUp` and vision are unchanged.
6. **Lookup** (`router.ts`, and `useTranslationStore.tsx` for the request field only): the request gains `documentId?`. The router builds the block from `text + contextSentence`, passes it to `translateWithAi`, and sets `result.glossaryTerms` to the ids used. The `ai-v1` cache key gains the hash **only when it's non-empty** (R10), so existing entries stay valid. MyMemory and the dictionary are unchanged and never show the note.
7. **Paragraphs** (`paragraphTranslation.ts`): keep the `paragraph-v1` key (R10). Store `glossaryHash` in the cached record. On read, compute the current per-paragraph hash. If it differs, return the cached text with `outdated: true` and **don't retranslate**. A new `translateAgain` path (or a `refresh` flag) bypasses the cache and writes a fresh record. AI results set `glossaryTerms`.

**Files.** You own: `src/core/text/terms.ts`, `design/phase22/corpus/terms.txt`, `src/store/useGlossary.ts`, `src/core/glossary/glossaryPrompt.ts`, `src/core/translation/{aiProvider,router,paragraphTranslation}.ts`, `src/store/useTranslationStore.tsx` (the request field only), `tests/phase22{Terms,GlossaryStore,GlossaryPrompts}.test.ts`.

**Acceptance** (plan §8.9)
- `Large Language Model (LLM)` and `大语言模型（LLM）` are detected. `(2019)`, `(see §3)` and `(p < 0.05)` aren't. Corpus precision ≥ 0.9 and recall ≥ 0.8.
- Editing a term's translation makes the next AI Lookup of a passage that contains it send the block and use a new cache key. A cached paragraph containing the term reads back `outdated: true`. A cached paragraph that doesn't contain it reads back unchanged. Nothing retranslates automatically.
- The prompt block never exceeds 40 terms and appears only when relevant. A fixture compares the full system prompts before and after for three cases (no terms, one term, 45 terms).
- Entry JS growth ≤ 1,024 B. Detection code is in a lazy chunk.

**Tests.** `phase22Terms.test.ts` (corpus metrics, each pattern, rejections, References cut-off, stable ids), `phase22GlossaryStore.test.ts` (effective list, edits, removal and undo, desk-wide override, published mark terms, merge with a re-detection), `phase22GlossaryPrompts.test.ts` (block contents and limit, hashes, Lookup keys, paragraph *outdated*, `translateAgain`, MyMemory untouched).

**Evidence.** `notes.md` with corpus metrics (TP, FP, FN) and the three prompt fixtures. No screenshots.

---

## WP6 · Review deck: cloze and preview

**Goal.** Reviews show a cloze face on two of every three mature reviews, rotating through the word's contexts, with an optional typed answer. A new preview mode shows the words to know first in a document.

**Depends on.** WP0 (icons, art, tokens, strings), WP1 (deck options, hints, cloze rotation storage, `entryContexts`), WP3 (contexts exist), WP4 (`wordsToKnowFirst` data, tiers and meanings, the known store).

**Specification**

1. **Face choice** (`src/components/vocab/clozeFace.ts`, pure): `chooseFace(entry, rotation): { face: 'meaning' } | { face: 'cloze'; context }`. Cards in `new` or `learning` state get *meaning*. Cards in `review` or `relearning` with at least one context that has `wordStart ≥ 0` and ≥ 6 words get *cloze* when `reps % 3 !== 0`, using the context shown least recently (rotation from `clozeRotationStorage`, device-local). Otherwise *meaning*.
2. **Cloze face** (`ClozeCard.tsx`), inside the existing sheet (layout in plan W2, look in kit `cloze.next.css`):
   - The face indicator: the `Cloze` icon (16) with `review.cloze` as its accessible name, in the header's existing slot.
   - The prompt line reads `review.clozePrompt` instead of `review.prompt`. The existing source button keeps its place, and on cloze faces its tooltip and accessible name are `review.jumpToContext`.
   - The hint line `review.clozeHint`, then the sentence with the gap (serif `--text-xl`), cut to at most 2 lines on either side of the gap with `…`. Below it, the existing folio chip (document · page).
   - The gap is `role="img"` with `aria-label` from `review.clozeBlank`, until it's revealed.
   - **Show answer** (Space) sets `data-revealed`. The word inks into the gap in `--accent-ink`, and the meaning (today's back) rises below a hairline. The motion is the kit's.
   - **C** (before revealing) switches to the next eligible context: the sentence cross-fades, and the gap doesn't travel. The button `review.nextContext` is visible only with ≥ 2 eligible contexts.
   - **J** closes the deck and jumps to the context's document and page with the Phase 13 landing marker, reusing the deck's existing "open source" path. A different document opens in a new tab. A context without a link (D6) disables J and shows the folio as plain text.
   - The rotation is updated when the card is graded, not when it's shown.
3. **Typed answers** (when `clozeTyping` is on): the gap becomes an `<input>` of the same width (kit `.cloze-gap input`), labelled `review.typeAnswerLabel`. **Enter** checks the answer: the surface form or any lemma candidate is *right*; edit distance 1 on words of ≥ 6 letters is *close*; anything else is *missed*. The suggested grade (right → Good, close → Hard, missed → Again) gets `.cloze-verdict` (a 2px clay underline). The live region says `review.verdict{Right,Close,Missed}`. The reader still presses a grade. An empty Enter just reveals. Space inside the field types a space and doesn't reveal.
4. **First-use hint:** `useOnceHint('cloze')` shows `review.hintCloze` under the hint line the first time a cloze face appears, spent when the card is graded.
5. **Preview mode** (`PreviewDeck.tsx`, chosen when `getReviewDeckOptions().mode === 'preview'`), in the same sheet:
   - **Intro card:** the static `spot-words-first` drawing at 132 × 99, `preview.title`, `preview.intro` (`preview.introOne` for 1), and **Start** (`preview.start`, Space).
   - **Cards:** word (serif), short meaning by the local route (R16), and the first sentence the word appears in from this document (via the WP2 page text source; if that isn't available yet, no sentence). Actions: **Save word** (S; saves with that sentence as its `saved` context, the document and the page; `preview.saved` state after saving), **I know this** (K; `markKnown`), and **Next** (`preview.next`, → or Space). Position uses `review.position`, and the keys line is `preview.keys`. The card change uses `.preview-card[data-state="entering"]`. **Nothing touches FSRS.**
   - **End card:** `words-first` drawing animated once per session (still afterwards and under reduced motion), `preview.doneTitle`, `preview.doneBody`, **Back to the document** (`preview.backToDocument`).
   - **Empty:** `preview.empty` with the existing empty-state pattern.
6. **Motion and CSS:** fold kit `cloze.next.css` and the cloze, verdict, context-switch and preview rules from `motion/phase22.next.css` into `ReviewDeck.css`.
7. Speech: the existing pronounce button stays as is on meaning faces. Don't add one to cloze or preview faces, because it would give the answer away.

**Files.** You own: `src/components/vocab/{ReviewDeck.tsx,ReviewDeck.css,ClozeCard.tsx,PreviewDeck.tsx,clozeFace.ts}`, `tests/phase22{Cloze,Preview}.test.tsx`.

**Acceptance** (plan §8.6)
- A `review`-state card shows cloze on reviews where `reps % 3 !== 0`, rotating contexts across sessions (fake clock and storage). `new` and `learning` cards show meaning.
- The gap width equals the hidden word's rendered width at 100 % and 200 % zoom with no JavaScript measuring (code review plus screenshot). Before the reveal, the word isn't selectable, findable or read.
- Typed answers for the word `result`: `result` and `Result` → *right*; `results` → *right* (a lemma candidate maps back); `resukt` → *close* (6+ letters, distance 1); `reason` → *missed*; for the 4-letter `data`, `dta` → *missed* (no *close* under 6 letters). The suggested grade is underlined, and no grade is pressed automatically.
- **J** lands on the exact sentence with the marker. **C** changes the sentence, and the gap stays put.
- Preview: S saves, K marks known, Space advances, FSRS state is unchanged (asserted), and no network request is made (asserted with a fetch spy).
- CLS = 0 for reveal, C, typed-answer verdict, and every preview step. The deck sheet width never changes.
- Both reduced-motion paths show end states. The live region announces verdicts.

**Tests.** `phase22Cloze.test.tsx` (face choice, rotation, gap markup and labels, reveal, C, J, typed verdicts, the hint, reduced motion, the live region), `phase22Preview.test.tsx` (flow, S and K, no FSRS writes, no fetch, intro and end art, empty).

**Evidence**
- `cloze-front--{paper,sepia,dark}--{en,zh}.png`, `cloze-back--paper--en.png`, `cloze-typed-close--paper--en.png`, `cloze-front--board-vs-app.png`, `cloze-back--reduced.png`.
- `preview-intro--paper--en.png`, `preview-card--{paper,dark}--zh.png`, `preview-end--paper--en.png`, `preview-end--reduced.png`.
- CLS table.

---

## WP7 · Vocabulary list: contexts and thumb index

**Goal.** Each saved word shows where you met it, and long lists sorted A–Z get letter groups and the thumb-index jump bar.

**Depends on.** WP0, WP1 (`entryContexts`), WP3 (context actions).

**Specification**

1. **Contexts row** (inside each vocabulary row in `VocabPanel.tsx`):
   - A disclosure button `vocab.seenIn` / `vocab.seenInOne` with the `WordContexts` icon (16), `aria-expanded`, and the accessible name `vocab.contextsToggle`. Collapsed by default. It's shown when the entry has ≥ 1 context.
   - Expanded: one folio chip per context (existing folio chip look: document name middle-ellipsised + `vocab.pageShort`; `vocab.contextNoDocument` for unlinked contexts). The main context carries the `context-primary` glyph before its text (`aria-hidden`), and its chip's accessible name is `vocab.contextChipMain` (others `vocab.contextChip`).
   - **Hover or focus** for `PEEK_HOVER_DELAY_MS` shows the sentence in a tooltip-sized card (serif `--text-sm`, max 320px, the word marked as the deck marks it).
   - **Click** jumps, as the deck's **J** does (`vocab.jumpToContext` as the tooltip). Unlinked chips aren't clickable.
   - The **⋯** button (`vocab.contextMenu`), or right-click, opens a menu: `vocab.makeMain`, `vocab.removeContext`, `vocab.copySentence` (toast `vocab.sentenceCopied`).
   - Removal plays `float-away` on the chip and removes it on `animationend` (at once under reduced motion), then calls `removeContext`. Undo comes from the toast.
   - At the end of the row: the ghost text button **Add selected sentence** (R17, `vocab.addSelectedSentence`). It's enabled only while the active window's page selection contains the word (match on normalised form or lemma). Otherwise it's disabled with the tooltip `vocab.addSelectedSentenceHint`. It calls `addManualContext` with the selection's text, trimmed by `trimSentence`.
2. **A–Z groups** (when the sort is `alpha`): letter headings (sans `--text-xs`, `--quiet`, sticky inside the list; the kit's `.glossary-letter` look is for the glossary, so use `vocab-letter` with the same tokens). Non-Latin first letters go under `#`, last.
3. **Thumb index** (kit `thumb-index.next.css`, R3): a `nav` labelled `vocab.thumbIndex` on the list's right edge. Use one cut per letter when 26 × 24px fit in the list's viewport height, otherwise the 8 groups A–C … V–Z. Each cut's accessible name is its letter, or `vocab.thumbGroup` for a group. Groups with no words are `disabled`. The current group (from scroll position, with an IntersectionObserver on headings and no scroll handler work) has `aria-current="true"`, and the clay cut moves via `--cut-y` with the kit's transition. Clicking a cut scrolls its group's heading to the top. On coarse pointers each cut grows to 44px tall, and the bar uses groups. Hide the bar when there are < 30 words, the panel is < 280px wide, or the list fits without scrolling (R3). The bar overlays the list's right padding: reserve that padding always in alpha sort, so showing or hiding the bar moves nothing.
4. **Typing a letter** while the list (not the search field) has focus jumps to that group.
5. CSS: the kit's thumb-index rules and the vocab-row additions go in the new `src/components/vocab/VocabList.css`, imported by `VocabPanel.tsx` (R7).

**Files.** You own: `src/components/vocab/VocabPanel.tsx`, `src/components/vocab/VocabList.css`, any small new component files under `src/components/vocab/` you create for this, `tests/phase22VocabList.test.tsx`.

**Acceptance**
- With three contexts, the row shows *Seen in 3 places*. Expanding shows three chips, the main one with the ribbon glyph. Hover shows the sentence, click lands on it with the marker, *Make main context* moves the glyph and updates `contextSentence`, and *Remove* animates out with a working Undo.
- *Add selected sentence* is enabled only with a qualifying selection, and adds a `manual` context.
- With 120 words in A–Z sort, letter headings stick and the thumb index shows groups, the current group follows scrolling, clicking jumps, and typing `m` jumps to M. With 29 words, or a 260px panel, the bar is hidden and nothing shifts.
- CLS = 0 for expand and collapse, chip removal, and the thumb bar appearing or disappearing. Keyboard: every chip, menu item and cut is reachable and labelled. Hit areas ≥ 32px (44 coarse).

**Tests.** `phase22VocabList.test.tsx` (contexts row and menu, the R17 button states, A–Z grouping including `#`, thumb grouping thresholds, `aria-current` updates, letter typing, the hide conditions, reduced motion).

**Evidence.** `contexts-row--{paper,sepia,dark}--{en,zh}.png`, `contexts-menu--paper--en.png`, `context-hover--paper--en.png`, `thumb-index--{paper,dark}--en.png` (120 words), `thumb-index--board-vs-app.png`, `thumb-index-coarse--paper--en.png` (touch emulation), the CLS table, and the hit-audit result.

---

## WP8 · Vocabulary settings, suggestions and reading level

**Goal.** Give the reader every control and view for F2: Settings › Vocabulary, suggested glosses on the page, *I know this* from the lookup popover, importing and exporting known words, the reading level in Document details and on desk cards, and *Words to know first*.

**Depends on.** WP0, WP1 (preferences, runtime stub, `patchDocumentMeta`), WP2 (marks render, page text source), WP4 (engines and the known store).

**Specification**

1. **`VocabularyRuntime.tsx`** (replace WP1's stub), mounted lazily:
   - Starts the known store and keeps `setKnownSource` current.
   - When `suggestGlosses` is on, loads tiers and meanings (lazily, only then) and publishes `createTierSource(glossTier ?? 'cet6', …)`. When off, it publishes `undefined`.
   - **Reading-level scheduler:** for the active document, when `showReadingLevel` is on and the document has been open for 10 s, if `level` is missing or stale (R13), run `scanReadingLevel` over `createPageTextSource` in idle time with an `AbortSignal` tied to the document, then `patchDocumentMeta(id, { level })`. Loads tiers (not meanings) for the scan. A known-word import that changes the effective set by > 2 % recomputes on the next open, as plan W3 says. Export `ensureReadingLevel(documentId): Promise<ReadingLevel | undefined>` (computes now if missing or stale, sharing the in-flight scan) for WP10.
   - **Hint toast:** the first time the reader turns suggestions on while **G** is off, show `gloss.suggestNeedsG`, once (localStorage flag `lexipdf:hint:suggest-needs-g`; not reset by First steps).
2. **Settings › Vocabulary** (`VocabularySettings.tsx`, lazy, its own chunk ≤ 12 kB gzip). Add the `vocabulary` category to `SettingsCategory` and `settingsCategories` in `shellActions.tsx`, and to `SettingsDialog.tsx`, with the `GlossSuggest` icon and the label `prefs.category.vocabulary`, placed after *Translation & AI*. The pane follows the existing settings pane structure and controls:
   - **Review** (`prefs.vocab.review`): switch `prefs.vocab.clozeTyping` with help `prefs.vocab.clozeTypingHelp`.
   - **Glosses** (`prefs.vocab.glosses`): a segmented control `prefs.vocab.suggestAbove` with options `prefs.vocab.tier.{off,cet6,ielts,toefl,gre}` (R14), help `prefs.vocab.suggestHelp`; switch `prefs.vocab.matureKnown` with help `prefs.vocab.matureKnownHelp`; switch `prefs.vocab.describeGlosses` with help `prefs.vocab.describeGlossesHelp`; and the line `prefs.vocab.fadingNote` with a link button `prefs.vocab.fadingOpen` that switches to the Ambience category.
   - **Known words** (`prefs.vocab.known`): the `spot-known-words` drawing at 120 × 90 at the top of the group, the count (`prefs.vocab.knownCount` / `prefs.vocab.knownCountOne` / `prefs.vocab.knownNone`), and the buttons `prefs.vocab.import`, `prefs.vocab.export` and `prefs.vocab.clear`, with help `prefs.vocab.importHelp`.
   - **Reading level** (`prefs.vocab.level`): switch `prefs.vocab.showLevel`; sliders `prefs.vocab.comfortableFrom` (90–99) and `prefs.vocab.easyFrom` (95–100), always kept ordered; help `prefs.vocab.levelHelp`.
   - Sliders show percentages with tabular numerals.
3. **Import and export** (`KnownWordsImport.tsx`, lazy): **Import list…** opens a file picker for `.txt` and `.csv`, parses with `parseKnownList` (tiers loaded), then a summary dialog: `known.importTitle`, the `spot-known-words` drawing (the one drawing in that dialog), `known.importSummary`, `known.importNew`, **Add N words** (`known.importConfirm`, then toast `known.imported`), and Cancel (`app.cancel`). A read failure shows `known.importError`. **Export** downloads `lexipdf-known-words.txt` with toast `known.exported`. **Clear…** opens a confirm dialog (`known.clearTitle`, `known.clearBody`, `known.clearConfirm`), then the undoable clear.
4. **Lookup popover footer** (`TranslationActions` in `TranslationCard.tsx`, R15). For a single Latin word, two equal ghost buttons at the end of the action row:
   - Not saved and not known: **Save word · S** (existing save action and label `annot.saveWord`) and **I know this · K** (`gloss.knowThis`, icon `WordKnown`).
   - Saved and not known: **I know this · K** only.
   - Known: **Mark as unknown · K** (`gloss.notKnown`).

   When the meaning shown comes from the short-meanings pack (the route found nothing else), add the quiet line `gloss.shortMeaningSource` under it. The route order is plan W3's.
5. **Keys** (`src/utils/shortcuts.ts`, `src/store/useReaderShortcuts.ts`): **K** and **S** produce `know-word` / `save-word` commands only while the selection popover is open on a single Latin word and focus isn't in an editable field. **K** toggles known. **S** saves (no-op if saved). Both act exactly like the buttons.
6. **I know this, on the page:** call `markKnown`, then `announceKnown({ lemma, documentId, pageNumber, rects })` with the selection's rects, so WP2 draws the tick beside the word the reader looked up and fades every suggested mark of that lemma.
7. **Reading level in Document details** (`ReadingLevel.tsx` + `ReadingLevel.css`, R7; rendered from `DocumentDetails` in `RightInspector.tsx`). Kit `level-rule.next.css`:
   - Row title `level.title` with the `ReadingLevel` icon (16). The band word (`level.easy` / `level.comfortable` / `level.demanding`) and `level.coverage` (always *about*, a whole percentage). The 120 × 12 rule is a `meter` with `aria-valuetext` from `level.aria`. The marker animates once per document per session when details opens (`data-animate`).
   - States: computing → `level.computing`, with the dotted rule and no marker. Fewer than 300 recognised words → `level.tooFew`, dotted, no marker. Sampled → add `level.sampled`.
   - **Words to know first** (`level.wordsFirst`, with the count in tabular numerals): up to 20 serif `--muted` lemmas separated by ` · `, each a button with `level.wordAria`. Activating one jumps to the word's first occurrence (Phase 13 landing). Once the text layer is ready (≤ 1 s), select the token's `Range`, so the normal selection popover opens. If it isn't ready in time, just land. Then **Preview them** (`level.preview`) calls `openReviewDeck({ mode: 'preview', documentId, lemmas })`.
   - Hidden entirely when `showReadingLevel` is off.
8. **Desk cards** (`WelcomeScreen.tsx`): recent cards whose meta has a fresh `level` show the band word as a sans `--text-xs` `--muted` line, in space the card already reserves (no height change between cards with and without it). Never a number.

**Files.** You own: `src/components/learning/VocabularyRuntime.tsx`, `src/components/layout/{VocabularySettings.tsx,KnownWordsImport.tsx,ReadingLevel.tsx,ReadingLevel.css}`, `src/components/layout/{SettingsDialog.tsx,shellActions.tsx}` (category only), `src/components/layout/RightInspector.tsx` (DocumentDetails row), `src/components/layout/WelcomeScreen.tsx` (band line), `src/components/translation/TranslationCard.tsx` (`TranslationActions` only), `src/utils/shortcuts.ts`, `src/store/useReaderShortcuts.ts`, any vocabulary-settings CSS file next to the pane, `tests/phase22{Suggestions,VocabSettings,LevelView}.test.tsx`.

**Acceptance** (plan §8.7, §8.8)
- With IELTS suggestions and **G** on, each above-tier, unknown, unsaved word with a meaning is glossed once per page, quieter than saved glosses (dots, no border, muted). Saved words keep their style.
- **K** in the popover marks the word known: the tick draws beside the selected word and every suggestion of that lemma fades on visible pages (≈ 650 ms). The undo toast works. The lemma is suppressed in every document. **K** again (Mark as unknown) brings suggestions back.
- Turning suggestions on with **G** off shows the hint once. Tier data loads only after suggestions are turned on (network panel evidence).
- Reading level appears in Document details with *about*, and on desk cards as a band word. It recomputes after an import that changes coverage. The marker animates once per session.
- Settings › Vocabulary: every control persists across reload and syncs through preferences. Sliders keep their order. Import of a 1,000-line file with 37 bad lines reports the counts correctly.
- CLS = 0 for opening the pane, toggling every switch, the popover footer states, the level row computing → value, and desk cards with and without the band line.
- Chunk sizes: Settings › Vocabulary ≤ 12 kB gzip. Entry JS growth ≤ 512 B.

**Tests.** `phase22Suggestions.test.tsx` (runtime publishes sources, lazy loading only when on, the hint flag, K and S keys and their guards, popover footer states, the announce payload), `phase22VocabSettings.test.tsx` (every control, slider ordering, import and export and clear with undo), `phase22LevelView.test.tsx` (scheduler timing with a fake clock, staleness triggers, the meter values, computing and too-few states, words-to-know-first activation, the desk-card line, reduced motion).

**Evidence**
- `settings-vocabulary--{paper,sepia,dark}--{en,zh}.png`, `known-import-summary--paper--en.png`, `known-clear-confirm--paper--zh.png`.
- `suggested-glosses--{paper,sepia,dark}--en.png` (real paper, IELTS, 100 %) and `suggested-glosses-150--paper--en.png`.
- `popover-footer--{unsaved,saved,known}--paper--en.png`, `know-this-tick--paper--en.png` (mid-sequence; use Slow ×4 or a paused animation and note it), `know-this--reduced.png`.
- `level-details--{paper,dark}--{en,zh}.png`, `level-computing--paper--en.png`, `level-board-vs-app.png`, `desk-band--paper--en.png`.
- Network evidence that `wordTiers` and `tierMeanings` load only on demand. The CLS table.

---

## WP9 · Glossary panel and term peek

**Goal.** The reader sees, edits and extends the document's glossary in Outline › Glossary, meets terms on the page through a peek, and sees when AI translation followed the glossary or a cached translation is out of date.

**Depends on.** WP0, WP1 (runtime stub, peek-handler seam), WP2 (term marks, page text source), WP5 (store, detection, `glossaryTerms`, `outdated`).

**Specification**

1. **`GlossaryRuntime.tsx`** (replace WP1's stub):
   - Term scan scheduler: for each open document, after it has been open for 5 s, if `docMeta.glossary?.algorithm !== TERMS_ALGORITHM`, run `scanDocumentTerms` in idle time over `createPageTextSource`. Pass the References page from the outline (PDF outline or inferred outline titles matching `references|bibliography|参考文献`). Then call `applyDetection`. Abort on close.
   - Registers the term peek handler (`registerTermPeekHandler`), which opens a peek with subject `{ kind: 'term', termId, documentId }`.
2. **Peek subject** (`usePeekStore.ts`, `PeekCard.tsx`, `PeekHost.tsx`): add `{ kind: 'term'; termId: string; documentId: string }` to `PeekSubject`. `sameSubject` compares term id and document. Pinning works for term subjects and obeys `MAX_PINNED_PEEKS` per window. The card is 280px wide (R9), and `TermPeek.tsx` (lazy) renders its body:
   - The term (sans `--text-sm` 560), the full form (serif `--text-md`), the translation (serif `--muted`, or nothing), and `glossary.firstDefined` as a folio link.
   - Keys: **Enter** jumps to the definition (Phase 13 landing), **P** pins, **Esc** closes, **E** opens the Glossary panel with that term in edit mode. The keys line is `glossary.peekKeys`. The accessible name is `glossary.peekAria`.
   - Motion: the kit's `.term-peek` rules, `float-rise` in and `float-away` out.
   - First-use hint: `useOnceHint('term-peek')` shows `glossary.hintPeek` the first time a term peek opens.
   - Term peeks open only while **G** is on (WP2 only fires the handler then). Keyboard access to terms is the panel.
3. **Switcher** (`LeftSidebar.tsx`): on the Outline tab, a `TextSwitcher` (`glossary.switcher`) with `glossary.contents` and `glossary.tab`, where the outline status line sits. It appears only when the document has at least one effective term or the reader added one, and the mode is remembered per document (sessionStorage or the reader store; it isn't synced). The switcher's sliding indicator and a `--dur-2` cross-fade of the panel content (at once under reduced motion). When the Glossary mode is hidden, the Outline tab looks exactly as today.
4. **Glossary panel** (`GlossaryPanel.tsx` + `glossary.css`, lazy, ≤ 10 kB gzip; kit `glossary.next.css`, R4):
   - Filter field (`glossary.filter`), letter headings, rows: term, full form, translation or `—`, page ref (`vocab.pageShort`), and `glossary.fromPage` for detected rows.
   - Hover or focus reveals **✎** (`glossary.edit`) and **⋯** (`glossary.more`: `glossary.useEverywhere` / its checked state `glossary.usedEverywhere`, and `glossary.remove`).
   - The note `glossary.detected` appears once at the bottom when any unedited detected row exists.
   - **Inline edit:** ✎, double-click or **E** from a peek turns the row into the three stacked fields `glossary.fieldTerm`, `glossary.fieldExpansion` and `glossary.fieldTranslation`. **Enter** saves (`glossary.save` as the visible button too), **Esc** cancels, and **Tab** moves between fields. Fields fade in with `--dur-2`.
   - **+ Add term** (`glossary.add`) opens the same fields at the top.
   - Empty state: `<EmptyState>` with `EmptyGlossaryIllustration`, `glossary.emptyTitle`, `glossary.emptyBody`, and the action `glossary.add` with the `Glossary` icon. No matches: `glossary.noMatch`.
   - `openGlossary({ documentId, termIds?, editTermId?, addDraft? })` lives in a small new store module, `src/store/glossaryView.ts`, not in the lazy panel. That way callers (WP10, the "Using your glossary" link, the selection action) don't pull the panel chunk in. It opens the left sidebar, the Outline tab and the Glossary mode, filtered, in edit, or with the add fields pre-filled, as asked. The panel reads its request from that module.
5. **Add to glossary** (`SelectionAnnotationActions.tsx`): an icon button with the `Glossary` icon and `glossary.addSelection`, shown for selections of 1–6 words of ≤ 80 characters. It calls `openGlossary` with the add fields pre-filled with the selection.
6. **"Using your glossary"** (`GlossaryUsedNote.tsx`): a quiet sans `--text-xs` line `glossary.used` under an AI result whose `glossaryTerms` is non-empty (`glossary.usedAria` as the accessible name). Clicking it calls `openGlossary({ termIds })`. Insert it in `TranslationCard`'s result body (one element, brief §5.3) and in `PageBilingualPanel.tsx` under each AI paragraph that used the glossary.
7. **Outdated** (`PageBilingualPanel.tsx`): a paragraph with `outdated: true` shows a `--quiet` line, `glossary.outdated` · `glossary.translateAgain`, fading in with `--dur-3`. The second part is a text button that calls WP5's `translateAgain`. The old text stays until the new one streams in. Nothing retranslates on its own.

**Files.** You own: `src/components/learning/GlossaryRuntime.tsx`, `src/store/glossaryView.ts`, `src/store/usePeekStore.ts`, `src/components/viewer/{PeekCard.tsx,PeekHost.tsx,TermPeek.tsx}`, `src/components/viewer/peek.css` (term-peek rules only), `src/components/layout/{LeftSidebar.tsx,GlossaryPanel.tsx,glossary.css}`, `src/components/translation/{SelectionAnnotationActions.tsx,PageBilingualPanel.tsx,GlossaryUsedNote.tsx}`, `src/components/translation/TranslationCard.tsx` (one element), `tests/phase22{Glossary,TermPeek}.test.tsx`.

**Acceptance** (plan §8.9, §8.11)
- On the 12-page fixture, the glossary lists LLM and RLHF (detected, with *from p. …*), and nothing from the References page. Editing LLM's translation to 大语言模型: the next AI Lookup of a passage with "LLM" shows *Using your glossary*, and its click filters the panel to LLM. A cached bilingual paragraph containing LLM shows *Glossary changed · Translate again*, and one without it doesn't.
- With **G** on, hovering "LLM" for 350 ms opens the term peek. Enter jumps to the definition, P pins (a fourth pin replaces the oldest, as today), E opens edit, Esc closes. With **G** off, hovering does nothing.
- Inline edit keys work. Add from the selection pre-fills. Remove animates and undoes. *Use in all documents* makes the term appear in a second document.
- The Outline tab without terms is pixel-identical to v0.12 (crop comparison). CLS = 0 for switching modes, entering edit, adding, removing, peek open and close, and the outdated line appearing.
- Chunk size: Glossary panel ≤ 10 kB gzip. Entry JS growth ≤ 512 B (the term peek subject and `glossaryView.ts`).

**Tests.** `phase22Glossary.test.tsx` (switcher visibility and memory, rows, filter, inline edit keys, add from selection, remove with undo, use everywhere, empty and no-match states, used note, outdated line and translate again, `openGlossary`), `phase22TermPeek.test.tsx` (subject equality, pin limit, keys, G gating through the handler, hint once, reduced motion).

**Evidence**
- `glossary-panel--{paper,sepia,dark}--{en,zh}.png`, `glossary-edit--paper--en.png`, `glossary-empty--paper--en.png`, `glossary-board-vs-app.png`.
- `term-peek--{paper,dark}--en.png`, `term-peek-pinned--paper--en.png`, `term-peek--reduced.png`.
- `glossary-used--paper--zh.png`, `bilingual-outdated--paper--en.png`, `outline-unchanged--board-vs-app.png` (v0.12 vs v0.13 Outline tab without terms).
- The CLS table and hit-audit result.

---

## WP10 · Entry points

**Goal.** Make the new features reachable from the command palette and the shortcuts reference.

**Depends on.** WP6, WP8, WP9 (merged).

**Specification**

1. **Palette** (`shellActions.tsx`, *Actions* group, the existing command shape):
   - `palette.previewWords` (icon `WordKnown`). Needs an open document. Calls `openReviewDeck({ mode: 'preview', documentId, lemmas })` with the document's `level.hardWords`. If the level isn't computed yet, await WP8's `ensureReadingLevel(documentId)` first. The deck shows `preview.empty` when the list is empty.
   - `palette.openGlossary` (icon `Glossary`). Needs a document. Calls `openGlossary`.
   - `palette.addToGlossary` (icon `Glossary`). Needs a selection. Same as the popover action.
   - `palette.suggestedGlosses` (icon `GlossSuggest`, `stateKind: 'toggle'` with `palette.stateOn` / `stateOff`). Toggles `suggestGlosses`. If `glossTier` is undefined, turning it on sets `cet6`.
   - `palette.vocabularySettings` (icon `GlossSuggest`). Opens Settings › Vocabulary.
   - Pinyin initials work for the Chinese labels through the existing matcher (check, don't change it).
   - `shellActions.tsx` is in the entry chunk. Reach `ensureReadingLevel` (in WP8's lazy `VocabularyRuntime.tsx`) only through dynamic `import()` inside the command's `run`. `openGlossary` (`src/store/glossaryView.ts`) and `openReviewDeck` are small and may be imported statically.
2. **Shortcuts reference** (`ShortcutsModal.tsx`), in the *Translation & vocabulary* section: **K** `shortcuts.knowWord`, **S** `shortcuts.saveWord`, **C** `shortcuts.nextContext`, **J** `shortcuts.jumpContext`, **E** `shortcuts.termEdit`. Each says in which context it works, as the existing rows do.

**Files.** You own: `src/components/layout/shellActions.tsx` (palette commands), `src/components/layout/ShortcutsModal.tsx`, `tests/phase22EntryPoints.test.tsx`.

**Acceptance.** Every palette entry runs, respects its *needs document* or *needs selection* state, and is found by English text and by pinyin initials. The toggle shows its state. The shortcuts table lists the five keys in both languages. Entry JS growth ≤ 512 B.

**Tests.** `phase22EntryPoints.test.tsx`.

**Evidence.** `palette-learning--{paper,dark}--{en,zh}.png` (the palette filtered to the new commands), `shortcuts-vocabulary--paper--{en,zh}.png`.

---

## WP11 · Close-out and cross-check

**Goal.** Release v0.13.0, write the docs, and run the end-to-end check that is the last line of defence before the lead's review.

**Depends on.** All of WP0–WP10 merged into `phase22-learn`. Runs on `phase22-learn` itself.

**Steps**

1. **Guards on.** Remove the `skipIf` from `tests/phase22Guards.test.ts`. Every Phase 22 file in brief §3.1 must exist and pass.
2. **Cross-check walk.** On the 12-page fixture, a real paper and the 300-page PDF, in Paper, Sepia and Dark, in English and Chinese, walk plan §8 criteria 1–12 one by one, plus the **seen → context** chain end to end (WP2 → WP3 → WP7) and the **K → tick → suggestions gone in another document** chain (WP8 → WP4 → WP2). Record each criterion as pass or fail with evidence in `evidence/WP11/notes.md`. **List everything you find, even what you fixed**, with the commit that fixed it. You may fix defects anywhere, in `fix(phase22): …` commits that each name the work order whose lane they enter.
3. **Budgets.** Final entry JS and CSS against the WP0 baseline, every new chunk's size, `CORE_ASSETS`, and the long-task log on the 300-page PDF.
4. **Release.** Version `0.13.0` in `package.json` and `package-lock.json` (version fields only). `whatsNew.title` and `whatsNew.body` take the values marked *(WP11)* in `copy/strings.md`.
5. **Docs.**
   - Style guide → **v1.6**: new sections for word marks (saved, suggested, term, known tick, density rules), the cloze face, the thumb index, the level rule and the glossary row. Add the `Glossary` and `WordKnown` terms to §13.5 (`Glossary` 术语表, `Known word` 认识的词, `Suggested gloss` 建议注音, `Cloze card` 挖空卡, `Reading level` 阅读难度). Update §9 placements for the three new drawings. Add a changelog entry.
   - Kit `README.md`: mark it implemented, and link the brief and the resolution.
   - `README.md`: a features paragraph for Phase 22, and the ECDICT credit next to the other credits.
   - Plan: set its status line to implemented and link the resolution.
   - `resolutions/22-phase22-resolution.md` **in Chinese**, in the same shape as `resolutions/21-phase21-resolution.md`: what shipped, the rulings R1–R21 and how each was realised, deviations by work order, budgets, test counts, and open follow-ups for Phases 23–25 (the frozen contracts).
6. **Snapshots.** Run the visual snapshot script (`design/phase19/tools/visual-snapshots.mjs`) if it covers the touched surfaces, and record the result.
7. **Final runs.** `npx tsc --noEmit`, `npm run build`, the full suite three times, the contrast tools, the spacing audit and the hit audit on every new surface.

**Files.** Anything needed for fixes (listed in notes), `package.json` and `package-lock.json` (version), the two `whatsNew` values, `design/STYLE_GUIDE.md`, `design/phase22/README.md`, `README.md`, `plans/22-phase22-learn-what-you-read.md` (status line), `resolutions/22-phase22-resolution.md`, `tests/phase22Guards.test.ts`.

**Acceptance.** Brief §6 holds in full. `evidence/WP11/notes.md` has the plan §8 table with a result and evidence link per criterion.

**Evidence.** `whats-new--{paper,dark}--{en,zh}.png`, `about-version--paper--en.png` (v0.13.0 in Settings › About), and every screenshot the walk needed. Name them `walk-<criterion>--<theme>--<locale>.png`.
