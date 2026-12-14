# Phase 23 work orders

Each work order (WP) is written for **one agent**. It stands on its own once you have read [the brief](brief.md). Every work order inherits the rulings in brief §2, the rules in brief §4 and the evidence duty in brief §7. Those aren't repeated here.

Every work order uses the same headings: **Goal · Depends on · Specification · Steps · Files · Acceptance · Tests · Evidence**. Copy keys refer to [`copy/strings.md`](copy/strings.md). "Kit" means `design/phase23/`. "Plan" means `plans/23-phase23-library-and-desk-search.md`. "Board scene `x`" means `design/phase23/mockups/frame.html?scene=x` (brief §9).

---

## WP0 · Kit assets and copy

**Goal.** Put every asset, token and string that later work orders need into the app, so nobody else edits icons, art, tokens or i18n. Ship **no visible change**.

**Depends on.** Nothing. Runs in wave 1 beside WP1, and the two touch disjoint files.

**Specification**

| Item | Source | Target | Rule |
| --- | --- | --- | --- |
| 7 icons | kit `icons/LexiIconsPhase23.tsx` | append to `src/components/icons/index.tsx` | Exports `PinMark`, `Collections`, `KeepOnDevice`, `NotOnDevice`, `ReadingLog`, `DeskSearch`, `TextIndex`, unchanged, **with** their `/*#__PURE__*/` annotations |
| 3 drawings | kit via `export-to-app.mjs --to-app` | `src/components/ornaments/art/{library-shelf,pin-lozenge,spot-text-index}.svg` | Generated. Never hand-edited |
| Crosshatch motif | same script | `src/components/ornaments/motifs/crosshatch.css` | Lazy, like the other motifs (R31). Nothing imports it yet |
| Empty-state art | the generated snippet | `EmptyCollectionIllustration` in `src/components/icons/EmptyIllustrations.tsx` | Paste beside the Phase 17 and 22 components. Delete `src/components/icons/EmptyIllustrations.phase23.txt` |
| Tokens | kit `tokens/phase23.next.css` | `src/styles/tokens.css` | Each theme block's tokens go into the existing `.app-shell` theme blocks; the high-contrast and forced-colours overrides go into the existing blocks of each kind. Values unchanged. Growth ≤ 1,792 B of entry CSS |
| Copy | `copy/strings.md` | `src/i18n/en.ts`, `src/i18n/zh-CN.ts` | Every key with exactly the value given, grouped next to related keys. The `whatsNew.*` values stay as they are (WP11 changes them) |

**Steps**

1. Cut `phase23/wp0-assets` from `phase23-library`. Run `npm run build` and record the entry JS and CSS bytes. **This is the official Phase 23 baseline** (brief §4.3). Compare it with `design/phase22/evidence/WP11/notes.md` and explain any difference. If entry CSS has less than 2,688 B of room below 132,960 B, stop and ask the owner before going on.
2. Append the icons. Check each renders `stroke="currentColor"` at 16 and 20. Build, and confirm entry JS grew by 0 B (nothing imports them yet).
3. Run `node design/phase23/tools/export-to-app.mjs --to-app`. Paste the snippet's component into `EmptyIllustrations.tsx`, matching the house formatting, and delete the `.txt`. Run `npx vitest run tests/phase18Ornaments.test.tsx`: its art checks now cover the three new SVGs and must pass **without edits**. If one fails, fix the kit generator only with the owner's approval. Never weaken the test.
4. Fold the tokens, one short comment per block (`/* Phase 23 · … */`). Build again and record the entry CSS growth.
5. Add the strings, then run the existing i18n tests. The key sets must stay equal, and no Chinese string may end with `。`.
6. Write `tests/phase23Assets.test.ts`:
   - Every icon is exported and renders an `<svg>` with `currentColor`.
   - The three art files and `crosshatch.css` exist and pass the house cleanliness rules (reuse the Phase 18 helper if it's exported; otherwise inline the same regexes). `crosshatch.css` defines `--motif-crosshatch` and is imported by nothing in `src/` yet.
   - `EmptyCollectionIllustration` renders `aria-hidden`.
   - **Token coverage:** parse every custom property `tokens/phase23.next.css` defines and assert each is defined in `tokens.css` for Paper, Sepia and Dark.
   - **Copy fidelity:** parse the tables in `copy/strings.md` and assert every key exists in both locales with exactly the listed value. Rows marked *(WP11)* are skipped.
7. Write `tests/phase23Guards.test.ts`. For every Phase 23 source file in brief §3.1 (hard-code the list), when it exists: no hex colour outside comments; no `Sparkles` import; no `speechSynthesis`, `SpeechRecognition` or `new Audio(`; no `innerHTML` or `dangerouslySetInnerHTML`; no literal `ms` / `s` durations in CSS. Missing files are skipped with `it.skipIf`. WP11 removes the skips.
8. Run `python3 design/phase23/tools/contrast.py`. It must still pass, because you copied the values unchanged.

**Files.** You own: `src/components/icons/index.tsx`, `src/components/icons/EmptyIllustrations.tsx`, `src/components/ornaments/art/` (the three new files), `src/components/ornaments/motifs/crosshatch.css`, `src/styles/tokens.css`, `src/i18n/en.ts`, `src/i18n/zh-CN.ts`, `design/phase23/export/` (regenerated preview), `tests/phase23Assets.test.ts`, `tests/phase23Guards.test.ts`. Touch nothing else.

**Acceptance**
- No visible change anywhere. Entry JS grows by 0 B. Entry CSS grows by ≤ 1,792 B and stays ≤ 132,960 B.
- `npx tsc --noEmit`, the full suite (three runs) and `npm run build` pass. `contrast.py` passes.
- No `.txt` file left under `src/`.

**Tests.** `tests/phase23Assets.test.ts`, `tests/phase23Guards.test.ts`.

**Evidence.** `notes.md` with the baseline, the CSS growth and the test list. One PNG, `icons--paper--en.png`: the review board's Icons section, cropped.

---

## WP1 · Contracts, storage and the search tokenizer

**Goal.** Freeze every contract in brief §3.2, implement storage, sync, backup and merge for every new field (brief §3.4, R13–R17), write the search tokenizer (R18), and create the seams and stubs later orders fill. Ship **no visible change**.

**Depends on.** Nothing. Runs in wave 1 beside WP0.

**Specification**

1. **Types**, exactly as brief §3.2: `src/types/pdf.ts` (meta fields, `ReaderPreferences.library?` and `indexFullText?`), new `src/types/library.ts`, new `src/types/search.ts` (including `TEXT_INDEX_ALGORITHM = 1` and the two engine interfaces), `src/types/backup.ts` (`data.collections?: LibraryCollection[]`). Re-export from `src/types/index.ts`.
2. **Sanitising.** `sanitizeDocumentMeta` keeps the new fields only when valid: booleans; finite non-negative timestamps; `collections` deduplicated, ids matching `^c_[a-z0-9]{10}$`, at most 12. Preferences: `library.sort` and `library.view` from their unions, else dropped.
3. **DB v5** (`db.ts`): bump `DB_VERSION` to 5 and create the `textIndex` store (`keyPath: 'documentId'`) in a new `if (oldVersion < 5)` branch. Add `textIndexStorage` (brief §3.2) with the plan's caps (2 MiB per record, 64 MiB in total, measured as `postings.byteLength + texts.size + vocabulary` UTF-16 length × 2). `put` rejects with `RangeError('text-index-cap')` past either cap, so the caller can write a partial record.
4. **Collections storage.** Settings key `'libraryCollections'` (a `Record<id, LibraryCollection>`), `collectionsStorage.get()/put()`, sanitiser (name 1–40 characters after trim, finite timestamps, at most 32 live plus tombstones).
5. **Eviction (R16) and coupling (R17).** `enforceBlobBudget` sorts unkept candidates first (oldest `lastOpenedAt` first), then kept ones (oldest first). It collects the ids of kept documents it evicted. Every transaction that deletes a blob also deletes `textIndex` for that id: widen the transactions in `saveDocument` (eviction) and `readerStorage.removeDocument` to include `'textIndex'`, and check for any other place that deletes from `documentBlobs`. After a committed save that evicted kept documents, call the `onKeptEvicted` listeners with their ids.
6. **`addedAt` (R15).** `saveDocument` writes `addedAt: existing?.addedAt ?? clean.addedAt ?? Date.now()`. It's never overwritten.
7. **`finishedAt` (R8).** Where `useReadingSessionStore` stores a finished session (`finishedDocument: true`), call `patchDocumentMeta(documentId, { finishedAt: session.endedAt })` if the document has no `finishedAt`. Use the session's own end time field.
8. **Merges** in new `src/core/library/mergeLibrary.ts` (pure):
   - `mergeLibraryMeta(winner, a, b)`: applies R14 on top of the whole-record winner. `pinned`/`pinnedAt` from the side with the later `pinnedAt`. `collections`/`collectionsUpdatedAt` from the side with the later `collectionsUpdatedAt`. `finishedAt` and `addedAt` = the minimum of the defined values. Removes `keepCached`.
   - `mergeCollections(a, b, now)`: per id, the record with the later `updatedAt` (a `removedAt` counts as an update). Drops tombstones whose `removedAt` is older than 90 days.
   - Wire both into `syncMerge.ts` (`mergeDocument` calls `mergeLibraryMeta`; `mergeWorkspaceSnapshots` merges `data.collections`). Snapshots and backups strip `keepCached`. Backup export writes `data.collections` (live and tombstones). Import with **merge** uses `mergeCollections`; with **replace** it writes the imported map. Either way an imported document keeps this device's `keepCached`.
9. **Reader store.** Extend `patchDocumentMeta`'s patch type with `pinned`, `pinnedAt`, `collections`, `collectionsUpdatedAt`, `keepCached`, `finishedAt`. `null` removes a field, as in Phase 22.
10. **Search tokenizer** `src/core/search/tokenize.ts`: `searchTokens(text, field)` as brief §3.2. Use `TextSegmenter` word segmentation for Latin, `getLemmaCandidates` for lemmas, and `pinyinInitial` (only for `name` and `heading`: one extra token per Han run holding the initials). Pure, no DOM. This file goes into lazy chunks only.
11. **Seams.** `src/store/libraryView.ts` and `src/store/deskSearchView.ts` exactly as brief §3.2, as tiny external stores (`useSyncExternalStore`). `openDeskSearch` stores the request and calls the registered opener. `takeDeskSearchRequest` returns it once and clears it. In `App.tsx`, call `registerPaletteOpener(openCommandPalette)` in an effect.
12. **Hints.** Extend the `useOnceHint` id union with `'library' | 'desk-search'`. `replayFirstSteps()` already resets every id through `resetOnceHints`. Check that it covers the new ones.
13. **Runtime host and stubs.** `src/components/library/DeskRuntime.tsx` renders `<IndexerRuntime />` and `<CacheNotices />`. `App.tsx` mounts it once, lazily, in an idle callback after first paint (as `LearningRuntime`). The five stubs, with final props:

    ```ts
    IndexerRuntime(): null
    CacheNotices(): null
    CollectionTabs(props: { collections: LibraryCollection[]; counts: Record<string, number>; current: string;
      onSelect(id: string): void; onDropCards(collectionId: string, documentIds: string[]): void }): JSX.Element  // stub: the All tab only, using IndexTabs
    CollectionsPopover(props: { documentIds: string[]; anchor: HTMLElement; onClose(): void }): null
    LibraryCardDrop(props: { meta: PdfDocumentMeta; onReattached(meta: PdfDocumentMeta): void }): null
    ```

    `current` is `'all'`, `'pinned'` or a collection id.

**Steps**

1. Cut `phase23/wp1-contracts`. **Commit the types first**, as their own commit.
2. Sanitisers and preferences, with tests.
3. DB v5, `textIndexStorage`, `collectionsStorage`, eviction, coupling, `addedAt`, the `onKeptEvicted` listeners. Write `tests/phase23Db.test.ts` first, using `fake-indexeddb` as the Phase 22 storage tests do.
4. Merges and backup, then `tests/phase23LibraryMerge.test.ts`. Extend `tests/phase10SyncMerge.test.ts` and `tests/phase5Backup.test.ts` only by **adding** cases.
5. `finishedAt` and `patchDocumentMeta`.
6. `searchTokens` and `tests/phase23Tokenize.test.ts`, including the **frozen fixture** (below).
7. Seams, hints, `DeskRuntime` and stubs. Build, and record entry JS growth (≤ 2,560 B).

**Files.** You own: `src/types/{pdf,library,search,backup,index}.ts`, `src/core/storage/{db,syncMerge,backup}.ts`, `src/core/library/mergeLibrary.ts`, `src/core/search/tokenize.ts`, `src/store/{libraryView,deskSearchView,onceHints}.ts`, `src/store/useReaderStore.tsx`, `src/store/readerState.ts`, `src/store/useReadingSessionStore.tsx`, `src/App.tsx`, `src/components/library/{DeskRuntime,IndexerRuntime,CacheNotices,CollectionTabs,CollectionsPopover,LibraryCardDrop}.tsx`, your tests. Touch nothing else.

**Acceptance**
- No visible change. Entry JS grows by ≤ 2,560 B. Entry CSS by 0 B.
- A populated v4 database opens at v5 with every store intact. A blob eviction or document removal leaves no `textIndex` record behind.
- With a 3-document budget where 2 are kept, saving a fourth evicts the unkept one first. Saving a fifth then evicts a kept one and calls the listener with its id.
- Two snapshots with different pins, collections and finish dates merge per R14. `keepCached` never appears in a snapshot or a backup file. Collection renames and deletions on two devices merge per R13.
- `searchTokens` output for the frozen fixture matches exactly.
- Your **Contracts** section matches brief §3.2 character for character, or you have the owner's written agreement to the change.

**Tests**
- `tests/phase23Db.test.ts`: upgrade v4 → v5; caps and `RangeError`; eviction order and listener; coupled deletion on eviction and removal; `addedAt` written once.
- `tests/phase23LibraryMerge.test.ts`: every R14 field both ways; `keepCached` stripped; collection merge with renames, soft deletes and the 90-day drop; backup round trip with merge and replace.
- `tests/phase23Tokenize.test.ts`: Latin with lemmas (*smoothed* → *smooth*), NFKC (full-width letters, ligatures `ﬁ`), digits, Han bigrams and the single-character case, mixed `Transformer 模型`, pinyin initials for `name` only. The **frozen fixture**: ten strings in the test file with their full expected token arrays.
- Additions to `phase10SyncMerge` and `phase5Backup` as listed above.

**Evidence.** `notes.md` only, with the frozen contracts pasted under **Contracts**. No screenshots.

---

## WP2 · Full-text index and Settings › Search index

**Goal.** Build, store, pause and remove a per-document full-text index in the background, expose it through `FullTextEngine`, and give the reader the switch and the *Remove index* button.

**Depends on.** WP1. Wave 2.

**Specification**

1. **Format** (`textIndex.ts`, pure). `encode(pages: string[][] /* tokens per page */, texts: string[]): { postings, vocabulary, pageLengths }`. `vocabulary` is sorted. For each term, the page numbers are ascending, **delta-encoded as unsigned LEB128 varints**, and concatenated in vocabulary order. A block-offset table (one varint per term: the byte length of its block) comes first. `decode` and `pagesFor(record, term)` read it back. Prefix lookups binary-search `vocabulary`. Lemma tokens are indexed as extra terms on the same page. `pageLengths` counts tokens per page (clamped to 65,535).
2. **Texts.** `gzip(JSON.stringify(pageTexts))` through `CompressionStream('gzip')`. If it's missing, store the JSON uncompressed and set the Blob type to `application/json`. Read it back accordingly.
3. **Caps.** If `put` rejects with `text-index-cap`, rebuild with the first `n` pages so the record fits (binary search on `n`), and set `partial: { indexedPages: n }`.
4. **Worker** (`textIndexWorker.ts`, a module worker created with `new Worker(new URL('./textIndexWorker.ts', import.meta.url), { type: 'module' })`). Messages: `{ type: 'index-page', job, page, text }` → tokens (via `searchTokens(text, 'text')`); `{ type: 'finish', job }` → `{ postings, vocabulary, pageLengths, texts }` with transferables; `{ type: 'abort', job }`. The worker holds one job at a time.
5. **Scheduler** (`textIndexer.ts`), exactly plan §3.3's table:
   - The **open document** is indexed if its record is missing, stale (`algorithm` differs, or `pdfHash` ≠ the blob id) or partial-but-could-grow. Work starts after 10 s of reading and runs one page per `readerIdle()` slice, text via `loadPageText` (Phase 22).
   - **Background documents:** on the welcome desk or in the Library, or after 30 s idle in the reader, the newest cached unindexed document is loaded with PDF.js (no rendering), indexed, and destroyed. One at a time.
   - **Pause:** any `pointerdown`, `keydown`, `wheel` or `scroll` stops the background job within one slice (≤ 16 ms) and resumes it after 2 s of quiet. The open document continues only in idle slices. Never while `isAnyPaneScrolling()`.
   - Off switch: everything stops at once, and in-flight jobs abort.
6. **`IndexerRuntime`** (replaces the WP1 stub) subscribes to the active document, the desk state and the preference, and drives the scheduler. The indexer modules load with dynamic `import()`, only when the preference is on and at least one document is cached.
7. **`textIndexClient.ts`** implements `FullTextEngine`:
   - `search(text, limit)`: tokens via `searchTokens`. The last word is a prefix while typing. `"…"` phrases are exact. Candidate pages are those containing every word (or its lemma, or a prefix match). Score with R19's BM25 (k1 1.2, b 0.75, tf = 1). Then decompress the candidate pages of the top documents and verify (every word present; phrases contiguous). Build a snippet of ≤ 160 characters around the best window, cut at word boundaries, with `marks` ranges. `total` counts verified hits in the documents checked, and `documents` counts those documents.
   - Records are decoded lazily and kept in an LRU of 24 decoded records.
   - `pageText` returns one page's text (R20).
   - `progress()` and `subscribe` expose `IndexProgress` for the palette and Settings.
8. **Settings › Reading › Search index** (`SettingsDialog.tsx`, Reading category): a group headed `prefs.index.group`, the art `spot-text-index` (120 × 90, `<Ornament still />`), a switch `prefs.index.fullText` with hint `prefs.index.fullTextHint`, a status line (`prefs.index.status` / `statusOne`, size via `formatBytes`; plus `prefs.index.partial` when any record is partial), and a ghost button `prefs.index.remove` (clears the store and shows the toast `prefs.index.removed`; turning the switch on again rebuilds). The preference is WP1's `ReaderPreferences.indexFullText` (absent = on, D2).

**Steps**

1. Cut `phase23/wp2-text-index`. Write `tests/phase23TextIndex.test.ts` for the codec first (round trip on random postings, prefix lookup, caps, partial).
2. Worker and scheduler with fake timers (`tests/phase23Indexer.test.ts`).
3. Client and search (`tests/phase23FullText.test.ts`).
4. Runtime and Settings. Measure on the 24-document set, then on one real paper and one Chinese PDF.

**Files.** You own: `src/core/search/{textIndex,textIndexWorker,textIndexer,textIndexClient}.ts`, `src/components/library/IndexerRuntime.tsx`, the Search index group in `src/components/layout/SettingsDialog.tsx` (one contiguous block in the Reading category), your tests.

**Acceptance**
- With the switch on, 24 cached documents are indexed in the background. No main-thread long task > 50 ms, pausing within one slice of input (show the trace). Each background PDF.js document is destroyed (no growth in `pdfjs` documents after the run).
- Removing a document or evicting its blob removes its record (through WP1's coupling). Turning the switch off stops work at once. *Remove index* empties the store, and turning the switch on rebuilds.
- A Chinese PDF finds 两个字 queries. A phrase query finds only contiguous matches. A lemma query (*smoothed*) finds *smoothing*. Search over 200 indexed documents meets brief §4.4 (fixture timing in the test).
- The worker chunk ≤ 10 kB gzip and isn't in `CORE_ASSETS`. Entry JS grows by 0 B.

**Tests.** `tests/phase23TextIndex.test.ts`, `tests/phase23Indexer.test.ts`, `tests/phase23FullText.test.ts`.

**Evidence.** `settings-index--{paper,dark}--{en,zh}.png` (Settings › Reading with the group), `settings-index-partial--paper--en.png` (one partial record, forced by a temporary small cap), and a long-task trace summary in `notes.md`.

---

## WP3 · Catalogue and ranking

**Goal.** Build the in-memory catalogue of everything the reader wrote, keep it current record by record, and rank it with the plan's query rules.

**Depends on.** WP1. Wave 2.

**Specification**

1. **Records** (`catalogue.ts`). One `CatalogueRecord` per:
   - **annotation:** `highlight`, or `note` when it has a comment or is a sticky note; fields `quote`, `note`.
   - **vocab entry:** `word`, with fields `word` and `note` (the meaning). Plus one `context` record per context sentence (`context`), with that context's `documentId`, page and rects.
   - **glossary term:** per document and desk-wide; `term` from term, expansion and translation.
   - **bookmark:** `bookmark` title.
   - **outline entry:** PDF outline and Phase 20 inferred outline; `heading`.
   - **document:** `name`.
2. **Building.** `ready()` reads each store once, in `readerIdle()`-style slices of ≤ 8 ms, and builds per-field inverted maps of `searchTokens` terms. It's lazy: nothing happens until the palette, a desk scope or Library search first asks.
3. **Incremental updates.** Subscribe to the existing stores' change notifications. Apply add, update and remove per record, never a rebuild. Document removal drops its records.
4. **Release.** `release()` starts a 5-minute timer. Any call to `ready()` cancels it. When it fires, the maps are dropped.
5. **Ranking** (`query.ts`, pure, shared with WP2's client where useful). `parse(text)` → words, phrases and a trailing prefix. `score` = BM25 (k1 1.2, b 0.75) per field, times the plan's boosts: note comment ×3, saved word ×2.5, highlight quote ×2.2, glossary term ×2.2, bookmark ×1.8, word context ×1.6, heading ×1.5, document name ×1.5. An exact (non-lemma) match scores ×1.25 over a lemma match. Tiebreak: documents opened in the last 30 days first, then newer `updatedAt`. `snippet(text, tokens)` builds ≤ 160 characters around the best window, cut at word boundaries, with `marks`.
6. `search(text, kinds, limit)` returns `DeskResult`s with `secondary` filled (a note's comment, a word's meaning). `byDocument(text)` returns the best hit per document, for Library search.
7. **Fixture** `tests/fixtures/library200.ts`: 200 documents (mixed English and Chinese names), 10,000 annotations, 5,000 words with contexts, 300 terms, 800 bookmarks, 4,000 headings. Deterministic, seeded. It exports plain store records, so WP5 and WP6 can load it too.

**Files.** You own: `src/core/search/{catalogue,query}.ts`, `tests/fixtures/library200.ts`, your tests.

**Acceptance**
- On the fixture: build ≤ 200 ms total with no slice > 8 ms; a query ≤ 15 ms (median of 50 varied queries, timed in the test); heap for the maps ≤ 8 MB (measure with `performance.memory` in the browser, or estimate in the test and say which).
- A note comment outranks a full-text-equivalent highlight quote with the same text. A phrase matches only contiguously. `smoo` matches *smoothing* as a prefix while typing. An edited note is found by its new text without a rebuild.
- Entry JS grows by 0 B.

**Tests.** `tests/phase23Catalogue.test.ts` (build, incremental add / update / remove, release timer with fake timers), `tests/phase23Query.test.ts` (BM25 values on a 5-record fixture computed by hand in the test, boosts, phrases, prefix, snippets, tiebreak).

**Evidence.** `notes.md` with the timing table and the memory figure.

---

## WP4 · Library engine

**Goal.** Everything the Library does that isn't drawing: card models, sorting and filtering, collections operations, the view store, deferred removal, and re-attaching a ghost document's file.

**Depends on.** WP1. Wave 2.

**Specification**

1. **`libraryModel.ts`** (pure): `buildCards(input: { documents, cachedIds, sessions, annotations, vocab, collections, now }): LibraryCardModel[]` as brief §3.2:
   - `secondsOnDevice` is the sum of `activeSeconds` over the stored sessions with that `documentId`.
   - `words` counts entries whose primary context (Phase 22 `primaryContext(entryContexts(e))`) has that `documentId`. `due` counts those due now.
   - `finished` follows R8.
   - `sortCards(cards, sort)`: `recent` by `lastReadAt` desc; `progress` desc; `time` desc; `name` by `localeCompare` with `numeric: true` in the UI locale; `due` desc then `recent`; `added` by `addedAt` desc. **Pinned cards come first** in every sort, ordered by `pinnedAt` desc.
   - `filterCards(cards, filters, tab)`: *In progress* = 1–97 % and not finished; *Finished* = R8; *Not on this device* = `!cached`. Filters combine with AND. The `pinned` tab shows pinned cards; a collection tab shows its live members.
   - `readingLog(sessions, documentId): ReadingLogEntry[]`, newest first (`pages` from `ReadingSession.pagesVisited`).
2. **`collections.ts`** (pure): `create(name)`, `rename(id, name)`, `move(id, -1 | 1)`, `remove(id)` (sets `removedAt`), `assign(meta, ids, on)`. Caps: 32 live collections (`library.collections.limit`), 12 per document (`library.collections.docLimit`); a name unique case-insensitively (`library.collections.duplicate`). Every function returns either a result or `{ error: <string key> }`. Never throws for user input.
3. **`useLibrary.ts`** (lazy, imported by the Library chunk only): state `{ tab, sort, view, filters, query, selection: Set<string>, anchor? }`. Actions:
   - `pin(ids, on)` writes `pinned` and `pinnedAt: now` through `patchDocumentMeta`.
   - `assign(ids, collectionId, on)` writes `collections` and `collectionsUpdatedAt`.
   - `keep(ids, on)` writes `keepCached`.
   - `createCollection`, `renameCollection`, `moveCollection` and `deleteCollection` go through `collectionsStorage`. Delete offers Undo through `showToast` with `action`, restoring the record.
   - `sort` and `view` persist to `ReaderPreferences.library`. Tab, filters, query and selection are memory only, and reset when the Library closes.
4. **`pendingRemoval.ts`** (entry, ≤ 512 B; R10): `requestRemoval(meta)` marks the id hidden (a tiny external store the desk and Library read), shows `library.removed` (or `library.removedMany` for a selection) with the Undo action, and commits through the existing `removeRecent(id)` when the toast closes or another request comes in. Undo un-hides. `useHiddenIds()` returns the pending set.
5. **`reattach.ts`**: `reattachFile(meta, file): Promise<'reattached' | 'different' | 'error'>`. Hash the bytes with the same sha256 the open path uses. On a match, save the blob through `readerStorage.saveDocument` (keeping meta) and return `'reattached'`. On a mismatch, return `'different'` and write nothing.

**Files.** You own: `src/core/library/{libraryModel,collections,reattach}.ts`, `src/store/{useLibrary,pendingRemoval}.ts`, your tests.

**Acceptance**
- `buildCards` over the 200-document fixture runs in ≤ 30 ms. Reading time equals the sum of stored sessions exactly (plan §8.7).
- Every sort and filter combination in the plan matches a hand-computed expectation. Pinned cards always lead.
- Caps and duplicates return their copy keys. Deleting a collection keeps its documents in the library, and Undo restores the collection and its tab position.
- A pending removal is invisible on the desk and in the Library, is undone by Undo, and is never written if the page unloads first (test: the store state is dropped and the document is still in IndexedDB).
- `reattachFile` with the right file stores the blob. With a different file it writes nothing.
- Entry JS grows by ≤ 512 B (`pendingRemoval` only).

**Tests.** `tests/phase23LibraryModel.test.ts`, `tests/phase23Collections.test.ts`, `tests/phase23PendingRemoval.test.ts`, `tests/phase23Reattach.test.ts`.

**Evidence.** `notes.md` with the timing figure. No screenshots.

---

## WP5 · Desk search engine

**Goal.** One facade that turns a query and a scope into ranked groups, and the store the palette renders from.

**Depends on.** WP1 for the contracts; WP2 and WP3 for the end-to-end test. Wave 2, merging last: build against fakes of `CatalogueEngine` and `FullTextEngine`, then merge `phase23-library` into your branch once WP2 and WP3 have merged, and add the end-to-end test.

**Specification**

1. **`deskSearch.ts`**: `search(query: DeskQuery, signal): Promise<DeskGroup[]>`.
   - *Everything*: every group in the order of brief §4.1.3, 3 results each, `total` filled.
   - *Notes*: `note` and `highlight`. *Words*: `word` then `context`. *Full text*: full text only. Each single-kind scope returns up to 50 results.
   - *This document*: `searchDocument` (R23) on `activeDocumentId`, as `kind: 'match'` rows, up to 50.
   - Engines are imported lazily. Full text is skipped when the preference is off.
   - `cached` is true when a blob exists. Snippet marks come from the engines.
2. **`useDeskSearch.ts`**: state `{ scope, text, groups, status: 'idle' | 'searching' | 'done', expanded: Set<groupId>, progress: IndexProgress }`.
   - A 120 ms debounce. Each query aborts the previous one (`AbortController`).
   - `showAll(group)` re-queries that group with a limit of 50 and expands it in place.
   - It subscribes to `FullTextEngine` progress.
   - On close, it calls `catalogue.release()`.
3. **`recentSearches.ts`** (R25): `remember(text)`, `list()`, `clear()`. Eight entries, newest first, deduplicated case-insensitively, never `commands` scope.
4. Results never contain HTML. `marks` are ranges for the renderer.

**Files.** You own: `src/core/search/{deskSearch,recentSearches}.ts`, `src/store/useDeskSearch.ts`, your tests.

**Acceptance**
- With fakes: group order, per-group limits, *Show all*, aborts (a slow earlier query never overwrites a later one), off switch skips full text, *This document* hidden without a document.
- End to end on `library200` with a real indexed set of 24 documents: a note's comment in another document, a saved word's context, a glossary term and a full-text phrase are all found (plan §8.8, engine half), within brief §4.4's budgets.
- Entry JS grows by 0 B.

**Tests.** `tests/phase23DeskSearchEngine.test.ts` (fakes, then end to end), `tests/phase23RecentSearches.test.ts`.

**Evidence.** `notes.md` with the end-to-end timing table.

---

## WP6 · Library view, cards and the desk link

**Goal.** The Library itself (kit `library-view` and `library-card`), the desk's link into it, deferred removal on the desk, the hero, the reading log, selection and keys.

**Depends on.** WP0, WP4. Wave 3. Merges first in its wave.

**Specification**

1. **Desk (R1)** in `WelcomeScreen.tsx`, with kit `desk-link.next.css` folded into `app.css`:
   - Cap the recent list at 5 rows.
   - With ≥ 4 documents, the heading's count becomes the link (`library.link`, `aria-label` `library.linkAria`) that calls `openLibrary()`. With ≤ 3 the desk is unchanged.
   - When the desk filter matches more than 5 documents, add the line `library.moreInLibrary` / `moreInLibraryOne`, which calls `openLibrary({ query })`.
   - The row ✕ calls `requestRemoval` (R10). Rows in `useHiddenIds()` aren't rendered.
2. **Swap (R2).** When `useLibraryRoute().open`, `WelcomeScreen` renders `<LibraryView />` (lazy, with a fallback that reserves the welcome card's size) in place of its desk content, with the kit's entering state. ← Desk (`library.back`, `library.backAria`) and Esc call `closeLibrary()`. Esc first clears selection, then the search, then closes.
3. **Header.** ← Desk; the title `library.title`; the search pill (`library.search`, `/` focuses it; filters by name and collection names at once, and by content through `catalogue.byDocument` once that's ready); the list/grid toggle (`library.viewLabel`, `viewList`, `viewGrid`, lucide `List` / `LayoutGrid`). Kit `library-view.next.css`.
4. **Hero (R3, R4).** `library-shelf.svg` in the 640 × 240 slot, on the All tab, ≥ 760px, ≥ 1 document. It plays once ever when the Library opens with ≥ 3 documents (`ornamentMemory` `hasSeen` / `markSeen('library-shelf')`), and is `still` otherwise.
5. **Tabs slot.** Render WP7's `<CollectionTabs …/>` with its frozen props. The stub shows *All* only until WP7 merges.
6. **Toolbar.** The sort button (`library.sortButton` with the current `library.sort.*`, lucide `ArrowUpDown`) opens a menu of the six sorts. Three pressed-toggle filters (`library.filter.*`, `library.filtersLabel`); *Not on this device* uses the `NotOnDevice` icon. Right-aligned: `library.count` / `countOne`, or `library.cacheUse` while *Not on this device* is pressed (R27). With a selection, the **selection bar** takes this row: `library.selected`, then *Open*, *Pin*, *Collections…*, *Remove* (`library.menu.*`), then `library.selection.clear`.
7. **List.** A `listbox` (`library.listLabel`, multiselectable) rendered as a windowed list: rows are 76px, or 96px with a snippet, with 12 rows over-scan. **Grid:** a responsive grid (min 168px columns), windowed by rows. Reflow uses R9 (`useFlipItems(listRef, order, 2, true)`).
8. **Card** (`LibraryCard.tsx`, kit `library-card.next.css`):
   - `.recent-thumb[data-document-id]` (R5).
   - Title: serif, `MiddleEllipsisText`.
   - Meta line: `library.progress` · `library.timeOnDevice` (or `library.timeNone`; durations via `library.duration*`) · `lastOpenedLabel()`. A finished card starts with `welcome.finished` and the ink check (R7).
   - Counts line: `library.notes` / `notesOne`, `library.words` / `wordsOne`, `library.due`, the Phase 22 reading level band, and `library.kept` with `KeepOnDevice` when kept.
   - The pin lozenge (`pin-lozenge.svg`, `library.pinnedAria`) with the kit's set/leave states.
   - ⋯ (`library.menuAria`, `tabindex="-1"`).
   - A content-match snippet line (serif, `<mark>` from ranges).
   - **Ghost cards** (`!cached`): `data-ghost`, the hatch span (`.library-thumb-hatch`, which imports the lazy `crosshatch.css`), meta `library.notHere`, and WP8's `<LibraryCardDrop meta onReattached />` inside.
9. **Card menu.** `library.menu.open`; `openSplit` (only when a document is open: `splitWindow('vertical')` then `openRecent(meta, target)`); `openFile` (ghost only: WP8 handles it through the same `LibraryCardDrop`, which exposes its picker via a ref or prop; agree the mechanism with WP8 in your notes); `pin` / `unpin`; `collections` (opens WP7's popover); `keep` (checked item); `log`; `remove`. The menu opens on ⋯, right-click, **ContextMenu** and **Shift + F10**.
10. **Reading log (R11).** `ReadingLog.tsx`, the kit's `.reading-log` popover anchored to the card (a bottom sheet ≤ 760px):
    - Title `library.log.title`.
    - Rows: serif date and start time, minutes, and pages (`library.log.pages` / `pagesOne`), 20 at most, then `library.log.showAll`.
    - The note `library.log.note`; `library.log.empty` when there are no sessions.
11. **Keys** (plan W1 table, R12) on the Library root:
    - ↑ ↓ (list) or arrows (grid) move focus; Enter opens; Shift + Enter opens in a split window.
    - P pins; T opens Collections…; Space toggles selection; Shift + ↑↓ extends it; Ctrl/⌘ + A selects all shown.
    - Delete removes; / focuses search; [ ] change tabs; Esc steps back.
    - Every handled key calls `preventDefault()`.
12. **Empty states.**
    - `library.empty.filtered` with `library.clearFilters`.
    - `library.empty.search` (with the query).
    - `library.empty.pinned`.
    - An empty collection shows `EmptyCollectionIllustration` and `library.empty.collection`.
13. **Hint (R29).** The first time the Library opens with ≥ 1 document, show `library.hint` once (`useOnceHint('library')`) as the house one-time hint under the toolbar. It's spent on dismiss or on the first pin or drag.
14. **Narrow (≤ 760px).** No hero, tabs scroll horizontally, the grid has two columns, menus and the log are bottom sheets (kit rules).

**Files.** You own: `src/components/layout/WelcomeScreen.tsx`, the desk-link block in `src/styles/app.css`, `src/components/library/{LibraryView,LibraryCard,ReadingLog}.tsx`, `src/components/library/library.css`, your tests.

**Acceptance**
- With ≤ 3 documents the desk matches its v0.13 snapshot. With more, it shows ≤ 5 rows and the link. The more-line opens the Library with the query.
- The desk ✕ and Library *Remove* both offer Undo, and nothing is deleted before the toast closes.
- 500 documents (fixture) render within 100 ms after data. Scrolling stays at 60 fps with no long task.
- Every key in the plan's W1 table works. Focus is never lost on removal or filter change: it moves to the next card, else the previous one, else the list.
- Opening a card runs the existing desk View Transition (R5). Reduced motion swaps at once.
- CLS = 0 for: open and close the Library, switch list/grid, sort, filter, select and clear, open the log, pin.
- Entry JS grows by ≤ 1,024 B, entry CSS by ≤ 896 B. The Library chunk (with WP7 and WP8's stubs) is ≤ 24 kB gzip, leaving room for them.

**Tests.** `tests/phase23Library.test.tsx` (desk link thresholds and snapshot, the swap, keys, selection, sort and filter UI, the empty states, the hint once, removal with Undo on desk and Library, the narrow layout class switch), `tests/phase23ReadingLog.test.tsx`.

**Evidence.**
- `desk-link--{paper,dark}--{en,zh}.png`.
- `library--{paper,sepia,dark}--en.png`, `library--paper--zh.png`.
- `library-grid--paper--en.png`, `library-search--paper--en.png`, `library-select--dark--zh.png`, `library-log--sepia--en.png`, `library-empty-collection--paper--en.png`.
- `library--760--paper--en.png` (760 × 1000).
- `library--reduced.png`.
- `library--board-vs-app.png` for scenes `library`, `library-select` and `library-log`.

---

## WP7 · Collections UI

**Goal.** Collection tabs with counts, inline creation, rename, move and delete, the Collections… popover with mixed state, and drag to a tab.

**Depends on.** WP0, WP4. Wave 3, beside WP6. Replace the bodies of the WP1 stubs. Merge `phase23-library` into your branch after WP6 has merged, before taking screenshots.

**Specification**

1. **`CollectionTabs`** (kit `collection-tabs.next.css` → `CollectionTabs.css`), built on the existing `IndexTabs`:
   - *All* (`library.tab.all`), *Pinned* (`library.tab.pinned`), then live collections by `order`. Each tab shows its count (`RollingDigits`), and the tablist has `library.tab.aria`.
   - **+** (`library.collections.new`) unrolls an inline field (`library.collections.newName`; Enter saves, Esc cancels, blur saves a non-empty name).
   - Right-click or ⋯ on a collection tab opens `library.collections.rename` (the same inline field, in place), `library.collections.moveLeft` / `moveRight`, and `library.collections.delete` (confirm with `library.collections.deleteTitle` and `deleteBody`, then an Undo toast through WP4).
   - Errors (`limit`, `duplicate`) show under the field as the house inline error.
2. **Drag to a tab.**
   - Library cards are draggable, carrying the selection when the dragged card is selected.
   - On a collection tab that isn't *All*, isn't *Pinned*, and doesn't already hold every dragged card, the drop rule shows (`data-drop="valid"`, `aria-dropeffect="copy"`).
   - Drop calls `onDropCards`, then the toast `library.collections.added` / `addedMany`.
   - Dragging a PDF **file** over a tab does nothing.
3. **`CollectionsPopover`** (kit `.collections-popover`), anchored to the card or the selection bar:
   - Title `library.collections.popover` / `popoverMany`.
   - One checkbox per live collection. A checkbox shows mixed state when only some of `documentIds` are in that collection; clicking a mixed box adds all.
   - *New collection…* creates and checks a new collection inline.
   - Group label `library.collections.label`.
4. Keys: `[` / `]` (handled by WP6) call your `onSelect`. Arrow keys inside the tablist follow `IndexTabs`. **T** (WP6) opens your popover.

**Files.** You own: `src/components/library/{CollectionTabs,CollectionsPopover}.tsx`, `src/components/library/CollectionTabs.css`, your tests.

**Acceptance**
- Collections can be created, renamed, reordered, deleted and assigned through the menu, drag and multi-select. They survive a reload. Deleting keeps the documents. Undo restores the collection.
- Mixed state is correct for 3 selected cards in 1, 2 and 3 collections. The caps and the duplicate rule show their messages.
- Every drag action has a keyboard path. CLS = 0 for adding, renaming and the drop rule.
- Plan §8.4's sync check between two profiles (export from one, import-merge into the other; a rename on each side resolves per R13).

**Tests.** `tests/phase23CollectionsUi.test.tsx`.

**Evidence.**
- `library-tabs--{paper,sepia,dark}--en.png` (a drop rule showing and the new-collection field open), `library-tabs--paper--zh.png`.
- `collections-popover--paper--en.png` (mixed state).
- `library-tabs--760--paper--en.png`.
- `library-tabs--board-vs-app.png` (scene `library-tabs`).

---

## WP8 · Ghost cards and keeping files

**Goal.** Bring a missing file back by dropping or opening it, refuse the wrong file clearly, and tell the reader when a kept file had to go.

**Depends on.** WP0, WP4. Wave 3, beside WP6. Merge `phase23-library` into your branch after WP6 has merged, before taking screenshots.

**Specification**

1. **`LibraryCardDrop`** (replaces the stub) inside each ghost card:
   - While a PDF file is dragged over the card, show `DropZoneArt` without its sheet inside `.library-card-crops` (kit; `LibraryCardDrop.css`), with the label `library.dropToOpen` for assistive technology.
   - On drop, call `reattachFile`:
     - `'reattached'`: the hatch fades (the kit's `[data-state="reattached"]`), then the toast `library.reattached`, and the document opens at its synced position (`openRecent` with `lastAnchor`).
     - `'different'`: a dialog `library.differentFile` with body `library.differentFileBody`, buttons `library.openAsNew` (opens the file as a new document) and `app.cancel`.
   - **Open file…** (from WP6's menu) runs the same flow through a file picker (`accept="application/pdf"`).
2. **`CacheNotices`** (replaces the stub): subscribe to `onKeptEvicted` and show `library.keptEvicted` once per evicted id, using the document's name.
3. **Search hand-off:** export `openFileToGo(meta, target)` from `LibraryCardDrop.tsx`'s module, for WP9's uncached flow (`search.openFileToGo`). It runs the picker, then `reattachFile`, then opens at `target` (page and rect) instead of the synced position.

**Files.** You own: `src/components/library/{LibraryCardDrop,CacheNotices}.tsx`, `src/components/library/LibraryCardDrop.css`, your tests.

**Acceptance**
- The right file re-attaches and opens at the synced position (plan §8.5). A different file is refused with the dialog, and nothing is overwritten.
- With a small temporary budget, a kept document survives pressure that evicts an unkept one. When only kept documents remain, the toast names the evicted one (plan §8.6).
- The drop signal plays once per drag-enter and is gone under reduced motion. CLS = 0.

**Tests.** `tests/phase23Ghost.test.tsx` (drop and picker flows with a mocked `reattachFile`, the dialog, the toast listener).

**Evidence.**
- `library-ghost--{paper,dark}--{en,zh}.png` (the filter pressed, with `library.cacheUse`).
- `ghost-drop--paper--en.png` (a file over a card).
- `different-file--paper--en.png`, `kept-evicted--paper--en.png`.
- `library-ghost--board-vs-app.png` (scene `library-ghost`).

---

## WP9 · Desk search in the palette

**Goal.** Scopes in the palette, grouped desk results with a preview column, and the actions to land on a result.

**Depends on.** WP0, WP5. Wave 3.

**Specification**

1. **Scopes (R21, R22).** In `CommandPalette.tsx`:
   - A `radiogroup` (`search.scopesLabel`) of chips: `search.scope.commands`, `everything`, `document` (hidden without an active document), `notes`, `words`, `fullText`. The sliding indicator (`useSlidingIndicator`, duration 2) marks the current one.
   - Tab / Shift + Tab in the input change scope; the change is announced with `search.scopeAnnounce`.
   - *Commands* is **exactly** today's palette (640px, groups, behaviour). Desk scopes set `data-wide` (880px), placeholders `search.placeholder.*`, and render the lazy `DeskSearchResults`.
   - On open, read `takeDeskSearchRequest()` to start in a scope with a query.
2. **Groups and rows** (`DeskSearchResults.tsx`, kit `desk-search.next.css` Part B → `deskSearch.css`, Part A → `CommandPalette.css`):
   - Group headers `search.group.*` (bookmarks reuse `palette.groupBookmarks`), with `search.fullTextCount` / `fullTextCountOne` on the full-text group and `search.showAll` rows that expand in place (rows rise in, kit, 6 staggers at most).
   - Rows: the lead icon by kind (the highlight's colour dot for highlights); the serif snippet with `<mark>`s built from ranges; for notes, the second line `search.yourNote`; for words, the meaning in `--muted`; the folio chip `search.folio` (short title: the name without extension, middle-truncated to 24 characters; `vocab.pageShort` where no title fits).
   - Uncached rows show `NotOnDevice` before the folio.
3. **Index status (R28).**
   - The full-text group header shows `search.indexing` with `loop-writing` at 16px while the indexer runs, `search.fullTextOff` with the action `search.turnOn` when the switch is off, and `search.partial` as a row note on a partial document's hits.
   - Empty results show `search.nothingFound`, plus `search.whyOff` or `search.whyIndexing` / `whyIndexingOne` when that's the reason.
4. **Preview (R20)**, at ≥ 1100px only, `aria-hidden` (`search.previewLabel` as the region's `title` for sighted hover):
   - The document title (serif) and where (page, section).
   - Then one of:
     - **open in a tab:** a `peekRender` crop around the match with the match marked;
     - **cached:** the matched page's text from `FullTextEngine.pageText` (or the record's own text), serif, with marks;
     - **uncached:** the snippet, `search.notHere` and the crosshatch strip.
   - The key line: `search.keys.open` and `search.keys.split`.
   - The preview follows the selection after 120 ms still, and fades in when ready.
5. **Actions:**
   - **Enter** opens at the spot: `openRecent(meta, { page, rect })`, with the existing landing marker and the `↩ Back` origin marker.
   - **Shift + Enter** opens in a split window beside the current document.
   - **Alt + Enter** copies the snippet as a quote (`formatQuote` with `loadQuoteSource`), then the toast `search.quoteCopied`.
   - **Enter on an uncached result** shows `search.openFileToGo` and calls WP8's `openFileToGo(meta, target)`.
   - Opening or copying calls `remember(text)` (R25).
6. **Recent searches.** An empty query in a desk scope lists `search.group.recent` (8 at most) and `search.clearRecent`.
7. **Palette commands** in `shellActions.tsx`: `palette.searchEverything` (`openDeskSearch({ scope: 'everything' })`), `palette.openLibrary` (`openLibrary()`), and one `palette.libraryCollection` per live collection (`openLibrary({ collection })`). The collections list loads lazily when the palette opens.
8. **Hint (R29).** The first time a desk scope opens, show `search.hint` once (`useOnceHint('desk-search')`) under the chips. It's spent on the first scope change or on dismiss.
9. On close, `useDeskSearch` releases the catalogue (WP5).

**Files.** You own: `src/components/layout/{CommandPalette,DeskSearchResults}.tsx`, `src/components/layout/{CommandPalette,deskSearch}.css`, the new commands in `src/components/layout/shellActions.tsx`, your tests.

**Acceptance**
- *Commands* looks and behaves exactly as in v0.13 (snapshot and the existing palette tests unedited).
- Plan §8.8 in the UI: from another document, `Ctrl/⌘ + Shift + F` (once WP10 lands; until then the palette command) finds a note's comment, a word's context, a term and a full-text phrase. Enter lands on the spot with the landing marker. Shift + Enter opens a split. Alt + Enter copies a quote. An uncached result explains how to get there.
- The preview never loads a PDF (a spy on `getDocument` stays at zero while previewing). Zero extra `PdfPage` draws (render-count tests unedited).
- At 1024 wide there's no preview column and the list uses the full 880px. CLS = 0 for scope changes, Show all and the preview.
- Entry JS grows by ≤ 1,024 B. The desk-search chunk ≤ 18 kB gzip.

**Tests.** `tests/phase23DeskSearch.test.tsx` (scope cycling and announcement, the Commands snapshot, groups and Show all, preview selection rules, the three Enter actions, the uncached flow, recent searches, the hint once).

**Evidence.**
- `palette-everything--{paper,sepia,dark}--en.png`, `palette-everything--paper--zh.png`.
- `palette-everything--1024--paper--en.png`.
- `palette-expanded--paper--en.png`, `palette-ghost--dark--en.png`, `palette-empty--paper--en.png`, `palette-recent--paper--en.png`.
- `palette-commands--paper--en.png` (unchanged).
- `palette--reduced.png`.
- `palette-everything--board-vs-app.png` and `palette-ghost--board-vs-app.png`.

---

## WP10 · Shortcuts

**Goal.** The three new ways in (R24) and the shortcuts reference.

**Depends on.** WP6, WP9. Wave 4.

**Specification**

1. **`Ctrl/⌘ + Shift + F`.** In `getReaderShortcut`, return `{ command: 'desk-search' }` next to `command-palette` (before the modifier branch returns on Shift), when no dialog is open. In `useReaderShortcuts`, call `openDeskSearch({ scope: 'everything' })`.
2. **`Ctrl/⌘ + F` escalation.** When document search (`#reader-search-query` or `#focus-search-query`) is already focused, the next `Ctrl/⌘ + F` calls `openDeskSearch({ scope: 'everything', query: <its value> })` instead of re-selecting it.
3. **`L` on the desk.** A keydown handler on the welcome desk: `L` without modifiers, outside text fields, while the desk is the active view, calls `openLibrary()`. With a document active, `L` is still the lamp.
4. **Shortcuts reference** (`ShortcutsModal.tsx`):
   - A *Library* group (`shortcuts.group.library`) with `shortcuts.library.open`, `pin`, `select`, `extend`, `selectAll`, `tabs` and `menu`.
   - In the search group: `palette.searchEverything` with `Ctrl/⌘ + Shift + F`, `shortcuts.search.scopes` (Tab) and `shortcuts.search.escalate` (`Ctrl/⌘ + F` twice).

**Files.** You own: `src/utils/shortcuts.ts`, `src/store/useReaderShortcuts.ts`, `src/components/layout/ShortcutsModal.tsx`, the `L` handler block in `WelcomeScreen.tsx`, your tests.

**Acceptance**
- Every existing shortcut test passes unedited. The new chord works in the reader, on the desk and in the Library, and not inside an open dialog.
- `L` opens the Library from the desk, and toggles the lamp with a document open. Escalation carries the query.
- Entry JS grows by ≤ 512 B.

**Tests.** `tests/phase23Shortcuts.test.tsx`.

**Evidence.** `shortcuts--paper--{en,zh}.png` (the reference with the new group).

---

## WP11 · Close-out and cross-check

**Goal.** Release v0.14.0 and check the whole phase against the brief before the lead's review.

**Depends on.** Everything. Wave 5. Runs on `phase23-library` itself.

**Steps**

1. **Release.** Version `0.14.0` in `package.json` and `package-lock.json`. `whatsNew.title` and `whatsNew.body` set to the *(WP11)* values in `copy/strings.md`. Remove the `it.skipIf` skips from `tests/phase23Guards.test.ts`.
2. **Cross-check walk.** For each ruling R1–R32 and each acceptance line of WP0–WP10, check it in the running app (three themes, both languages, 1440 and 760 wide) and write one line each in your notes: *holds* / *fixed in <commit>* / *open*. A fix inside another order's lane goes in your notes with that order's number.
3. **Plan §8 checklist.** Criteria 1–12, each with how you verified it.
4. **Budgets.** Entry JS and CSS against the WP0 baseline, every new chunk, and `CORE_ASSETS`.
5. **Style guide v1.7** (`design/STYLE_GUIDE.md`):
   - The Library card (anatomy, the one clay mark, ghost state) and collection tabs (drop rule).
   - Palette scopes (chips, widths, preview).
   - The pin lozenge versus ribbons and pushpins.
   - Crosshatch's home (unavailable files only).
   - §13.5 terms: 书架 for Library, 分组 for collection.
6. **Kit.** Mark `design/phase23/README.md` *implemented in v0.14.0* at the top. Leave the rest as it is.
7. **Resolution.** `resolutions/23-phase23-resolution.md`, in Chinese, in the shape of Phase 22's. It includes the Phase 21 disposition update (R4: `anim-shelf-arrange` superseded; `hero-library-shelf` and `crosshatch` now in use).

**Files.** `package.json`, `package-lock.json`, the `whatsNew.*` values in both i18n files, `tests/phase23Guards.test.ts` (skips only), `design/STYLE_GUIDE.md`, `design/phase23/README.md` (status line), `resolutions/23-phase23-resolution.md`, fixes recorded as above.

**Acceptance.** Brief §6 holds in full. Your notes list every finding, even the ones you fixed.

**Evidence.** `whats-new--paper--{en,zh}.png`, and `notes.md` with the cross-check table, the plan §8 checklist and the budget table.
