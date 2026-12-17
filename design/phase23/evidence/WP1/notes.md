# WP1 · Contracts, storage and the search tokenizer

Added the Phase 23 contracts, v5 index storage and library metadata to the reader.
Implemented field-level sync, backup, first finishes, tokenization and idle runtime stubs.
The build passed before review. After review, all 65 tests in the nine requested files passed.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| §3.2 takes lemma candidate zero | Selected the first candidate different from the normalized term | The owner specified this correction. The lemmatizer returns the input first, including for `smoothed`. |
| WP1 uses an All tab | Used the authorized literal `All` in the unmounted stub | `vocab.filterAll` is absent on this branch. |
| Three green runs | Ran three full suites before review and a targeted verification after review | The architect approved updating nine legacy cases across five files under §5.3 and requested a nine-file rerun. |
| Commit in the linked worktree | Created commits on the same branch name in a temporary Git repository from the identical base, with types first | The sandbox mounted the linked worktree's Git index and HEAD read-only. Escalation failed. The original files contain the edits. |

## Open questions

Resolved under §5.3. The architect approved changes to `tests/phase10SyncMerge.test.ts`, `tests/phase3Storage.test.ts`, `tests/phaseCPerfAndStorage.test.ts`, `tests/translationStorage.test.ts` and `tests/storage.test.ts` for DB v5 and R15. The architect also approved checking the matching open document for `finishedAt` when recents and tabs lack metadata.

## Contracts

### 3.2 The seams (contracts frozen by WP1)

Parallel work is possible because engines and surfaces meet only through these contracts. WP1 builds them first, and everyone codes against them. Changing a contract after WP1 merges needs the owner's agreement, recorded under **Open questions**.

**Document and library types.**

```ts
// src/types/pdf.ts — PdfDocumentMeta (additive)
pinned?: boolean;
pinnedAt?: number;              // set on pin and on unpin; merge key (R14)
collections?: string[];         // collection ids, ≤ 12, no duplicates
collectionsUpdatedAt?: number;  // merge key for the whole array (R14)
keepCached?: boolean;           // device-local; never in snapshots or backups
finishedAt?: number;            // first finish (R8); earlier wins
addedAt?: number;               // first save of this id (R15); earlier wins
// ReaderPreferences (additive)
library?: LibraryPreferences;
indexFullText?: boolean;        // D2; absent = true

// src/types/library.ts
export type LibrarySort = 'recent' | 'progress' | 'time' | 'name' | 'due' | 'added';
export type LibraryFilter = 'in-progress' | 'finished' | 'not-here';
export interface LibraryPreferences { sort: LibrarySort; view: 'list' | 'grid' }   // default { sort: 'recent', view: 'list' }
export interface LibraryCollection {
  id: string;                   // 'c_' + 10 base36 chars
  name: string;                 // trimmed, 1–40 characters, unique case-insensitively among live collections
  order: number;
  createdAt: number;
  updatedAt: number;
  removedAt?: number;           // soft delete (R13); kept 90 days, then dropped by the merge
}
export interface ReadingLogEntry { startedAt: number; activeSeconds: number; pages: number }
export interface LibraryCardModel {
  meta: PdfDocumentMeta;
  cached: boolean;              // a blob is on this device
  progress: number;             // 0–1, from lastPage / numPages
  finished: boolean;            // R8
  secondsOnDevice: number;      // sum of ReadingSession.activeSeconds for this id
  lastReadAt: number;           // lastOpenedAt
  addedAt: number;              // addedAt ?? lastOpenedAt
  notes: number;                // annotations of this document
  words: number;                // vocab entries whose primary context is in this document
  due: number;                  // of those, due now
  collections: string[];        // live ids only (removed ids dropped)
}
```

**Search types.**

```ts
// src/types/search.ts
export const TEXT_INDEX_ALGORITHM = 1;
export type SearchField = 'name' | 'heading' | 'note' | 'quote' | 'word' | 'context' | 'term' | 'bookmark' | 'text';
export interface SearchToken { term: string; start: number; end: number; lemma?: string; han?: boolean }
export type CatalogueKind = 'note' | 'highlight' | 'word' | 'context' | 'term' | 'bookmark' | 'heading' | 'document';
export interface CatalogueRecord {
  id: string;                   // `${kind}:${source id}[:${n}]`, stable across rebuilds
  kind: CatalogueKind;
  documentId?: string;          // absent for desk-wide terms and words without a document
  page?: number;
  rect?: [number, number, number, number];   // page-relative 0–1, for the landing marker
  fields: Partial<Record<SearchField, string>>;
  colour?: string;              // highlight colour token name, for the row dot
  updatedAt: number;
}
export type DeskScope = 'commands' | 'everything' | 'document' | 'notes' | 'words' | 'full-text';
export interface DeskQuery { text: string; scope: DeskScope; activeDocumentId?: string; limitPerGroup?: number }
export interface DeskResult {
  key: string;
  kind: CatalogueKind | 'text' | 'match';    // 'match' = This document scope
  documentId?: string;
  documentName?: string;
  page?: number;
  rect?: [number, number, number, number];
  snippet: string;              // plain text, ≤ 160 characters
  marks: [number, number][];    // ranges in snippet to wrap in <mark>
  secondary?: string;           // a note's comment or a word's meaning
  colour?: string;
  cached: boolean;
  score: number;
}
export interface DeskGroup { id: 'notes' | 'words' | 'terms' | 'bookmarks' | 'headings' | 'documents' | 'full-text' | 'document'; total: number; results: DeskResult[] }
export interface FullTextHit { documentId: string; page: number; score: number; snippet: string; marks: [number, number][] }
export interface IndexProgress { done: number; total: number; running: boolean; enabled: boolean; partial: string[]; bytes: number }
export interface TextIndexRecord {      // exactly plan §3.3, plus `partial`
  documentId: string; algorithm: number; pdfHash: string; pages: number; builtAt: number;
  postings: Uint8Array; vocabulary: string[]; pageLengths: Uint16Array; texts: Blob;
  partial?: { indexedPages: number };
}
export interface CatalogueEngine {
  ready(): Promise<void>;                                            // builds on first call, in idle slices
  search(text: string, kinds: readonly CatalogueKind[], limit: number, signal?: AbortSignal): Promise<DeskResult[]>;
  byDocument(text: string, signal?: AbortSignal): Promise<Map<string, DeskResult>>;   // best hit per document (Library search)
  release(): void;                                                   // schedules the 5-minute release (plan §3.4)
}
export interface FullTextEngine {
  search(text: string, limit: number, signal?: AbortSignal): Promise<{ hits: FullTextHit[]; total: number; documents: number }>;
  pageText(documentId: string, page: number): Promise<string | undefined>;   // for the preview (R20)
  progress(): IndexProgress;
  subscribe(listener: () => void): () => void;
}
```

**The search tokenizer.** `searchTokens(text: string, field: SearchField): SearchToken[]` (WP1, R18). Latin words are NFKC-normalised and lower-cased, with `lemma` from `getLemmaCandidates()[0]` when it differs. Han runs become overlapping bigrams (a single character when the run is one character), with `han: true`. Digit runs are one token. Pinyin initials are added only for `name` and `heading`, using `pinyinInitial` from `src/utils/fuzzyMatch.ts` (the palette's helper). Its output for the fixture in `tests/phase23Tokenize.test.ts` is frozen at the end of this phase (plan §7).

**Entry seams** (both are tiny and live in the entry chunk):

```ts
// src/store/libraryView.ts
export function openLibrary(options?: { collection?: string; query?: string }): void;
export function closeLibrary(): void;
export function useLibraryRoute(): { open: boolean; collection?: string; query?: string; nonce: number };

// src/store/deskSearchView.ts
export function openDeskSearch(options: { scope: Exclude<DeskScope, 'commands'>; query?: string }): void;
export function registerPaletteOpener(open: () => void): () => void;      // App.tsx registers openCommandPalette
export function takeDeskSearchRequest(): { scope: DeskScope; query: string } | undefined;   // CommandPalette reads it once on open
```

**Storage accessors** (WP1, `db.ts`):

```ts
export const textIndexStorage: {
  get(documentId: string): Promise<TextIndexRecord | undefined>;
  put(record: TextIndexRecord): Promise<void>;          // rejects past the per-record and total caps (plan §3.3)
  delete(documentId: string): Promise<void>;
  clear(): Promise<void>;                               // Remove index
  sizes(): Promise<{ count: number; bytes: number; partial: string[] }>;
  ids(): Promise<string[]>;
};
export const collectionsStorage: { get(): Promise<Record<string, LibraryCollection>>; put(map: Record<string, LibraryCollection>): Promise<void> };
export function onKeptEvicted(listener: (ids: string[]) => void): () => void;   // R16
```

**Reader store.** `patchDocumentMeta(documentId, patch)` (Phase 22) accepts `pinned`, `pinnedAt`, `collections`, `collectionsUpdatedAt`, `keepCached` and `finishedAt` too. It updates open documents, the recents list and IndexedDB through the existing queued write path. Library actions (WP4) call only this.

**Backup field** (WP1 #1)

`data.collections?: LibraryCollection[]`

**Merge helpers** (WP1 #8)

```ts
export function mergeLibraryMeta(winner: PdfDocumentMeta, a: PdfDocumentMeta, b: PdfDocumentMeta): PdfDocumentMeta;
export function mergeCollections(a: readonly LibraryCollection[], b: readonly LibraryCollection[], now: number): LibraryCollection[];
```

**Runtime and component stubs** (WP1 #13)

    ```ts
    IndexerRuntime(): null
    CacheNotices(): null
    CollectionTabs(props: { collections: LibraryCollection[]; counts: Record<string, number>; current: string;
      onSelect(id: string): void; onDropCards(collectionId: string, documentIds: string[]): void }): JSX.Element  // stub: the All tab only, using IndexTabs
    CollectionsPopover(props: { documentIds: string[]; anchor: HTMLElement; onClose(): void }): null
    LibraryCardDrop(props: { meta: PdfDocumentMeta; onReattached(meta: PdfDocumentMeta): void }): null
    ```

## Sizes

Measured the base at `9a35897` and the completed work with the same installed dependencies.

| Asset | Before (B) | After (B) | Change (B) |
| --- | ---: | ---: | ---: |
| Entry JS | 223,460 | 224,104 | +644 |
| Entry CSS | 128,904 | 128,904 | 0 |

| New lazy chunk | Raw (B) | gzip (B) |
| --- | ---: | ---: |
| DeskRuntime | 208 | 161 |
| mergeLibrary | 856 | 520 |

CORE_ASSETS unchanged in membership and order, all 48 entries compared with content hashes normalized. Neither lazy chunk nor the search tokenizer appears in `dist/index.html` or `dist/sw.js`. The tokenizer has no production caller yet. Gzip measured with Node zlib.

## Performance

Not applicable. WP1 supplies the contracts and idle host. The indexer and catalogue have no implementation in this work order.

## Layout shift

| Interaction | CLS total |
| --- | --- |
| None | Not applicable. Both idle children return null. No visible surface changed. |

## Tests

After the architect-approved updates to the five legacy files, `npx tsc --noEmit` passed and Vitest passed 65/65 tests across all nine requested files with `--configLoader runner --no-cache`. The run covered the five files listed under Open questions and the four Phase 23 files below.

Six legacy cases now check `DB_VERSION` (5), including both migration inputs in `phase3Storage`. The schema check includes `textIndex`. Three blob budget cases compare complete records with `toStrictEqual` and require `addedAt: expect.any(Number)` under R15.

Before review, `npm run build` passed. Each of three full runs passed 1,774 of 1,783 tests across 140 files. The nine failures were the legacy cases above. The full suite was not rerun after review.

Contrast checks passed 69/69, 221/221 and 45/45 pairs. The spacing audit reported 38 optical values and zero unmarked declarations. The source additions contain no hex colours, Sparkles, sound or speech APIs, or HTML injection. No new visible controls required a hit audit.

**`tests/phase23Db.test.ts`**

- upgrades all eight populated v4 stores and retains their indexes
- counts UTF-16 bytes and partial ids, caps replacements and serializes concurrent writes
- evicts unkept first and reports only committed kept evictions, isolating listeners
- sets addedAt once and preserves omitted library fields on re-save
- keeps a full kept cache intact on an unkept save and rolls back a failed kept replacement

**`tests/phase23LibraryMerge.test.ts`**

- merges independent clocks and first dates in both directions without leaking local flags
- resolves renames and removals before expiring tombstones strictly past 90 days
- round trips live and deleted collections in %s mode
- does not revive a stale backup when the local deletion expires during restore

**`tests/phase23Tokenize.test.ts`**

- freezes %s in %s

**`tests/phase23Contracts.test.ts`**

- rejects invalid library fields and limits unique memberships
- accepts valid library preferences and drops invalid values
- trims names, rejects malformed collections and limits only live records
- queues the first saved finish, preserves it on rereading and removes nullable fields
- refreshes the library route on repeated opens and clears stale options
- delivers a desk request once and unregisters the correct opener
- resets the %s hint through first steps
- retains library metadata when reopening a PDF and patches the live tab

The frozen fixture includes ten complete token arrays, covering Latin lemmas, NFKC, digit boundaries, Han runs, supplementary characters, mixed text and initials.

Added one case each to `tests/phase10SyncMerge.test.ts` for library clocks, tombstones and cache privacy, and `tests/phase5Backup.test.ts` for preference round trips and local cache protection.

## Temporary edits for evidence

None. The worktree's shared dependency directory is read-only. Used Vite's runner config loader for the direct build and a temporary copy with writable dependencies for the standard build and tests, including the PWA test's nested Vite build. Compared the source and test directories byte for byte. No temporary files were committed.

## Evidence index

None. WP1 requires notes only.
