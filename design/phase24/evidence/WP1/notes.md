# WP1 · Contracts, storage and seams
Frozen types and engine signatures live in src/types and src/core/phase24Contracts.ts.
Citation edits and clears merge separately from reading progress. Both new preferences round-trip.
Five runtime stores are ready for WP2 shell wiring. This work order adds no visible UI.

## Deviations
| Brief or plan said | I did | Why |
| --- | --- | --- |
| Plan §3.2 adds fit modes and a citation source | Used notesRoom, edited fields and a tombstone | R1 preserves older preferences and R26 distinguishes edits from detection |
| Plan §3.2 puts regions and citing sentences in the index | Froze separate geometry and ledger signatures | R16–R18 defer costly work |
| Brief describes a contracts comment block | Exported function types in phase24Contracts.ts | WP1 specification 2 requires compile-time checks |

## Approvals
| Asked | Answered by | Answer |
| --- | --- | --- |
| Can DocumentMetaPatch include citation and can the two internal registrations use separate read and write callbacks? | Integration lead | Yes. Keep registration details separate from the frozen block. |

## Open questions
None

## Contracts

### 3.2 The seams (contracts frozen by WP1)

Parallel work is possible because engines and surfaces meet only through these contracts. WP1 builds them first, and everyone codes against them. Changing a contract after WP1 merges needs the owner's agreement, recorded under **Approvals**.

**Types.**

```ts
// src/types/pdf.ts (additive)
export type MarginNotesMode = 'auto' | 'ticks' | 'off';
// PaperReadingPreferences
marginNotes?: MarginNotesMode;              // R8; absent = 'auto'
// ReaderPreferences
notesRoom?: boolean;                         // R1; absent = false
// PdfDocumentMeta
citation?: CitationRecord | CitationTombstone;   // R26

// src/types/citation.ts
export type CitationType = 'article' | 'inproceedings' | 'misc' | 'thesis' | 'book';
export type CitationField = 'type' | 'title' | 'authors' | 'year' | 'venue' | 'volume' | 'pages' | 'doi' | 'arxiv' | 'url' | 'key';
export interface CitationRecord {
  type: CitationType;
  title: string;
  authors: string[];          // "Given Family" each, in order
  year?: number;              // 1800–2200
  venue?: string; volume?: string; pages?: string; doi?: string; arxiv?: string; url?: string;
  key: string;                // [a-z0-9_:-]{1,64}
  edited: CitationField[];    // fields the reader changed (no "detected" tag)
  updatedAt: number;          // merge key
}
export interface CitationTombstone { cleared: true; updatedAt: number }
export interface DetectedCitation {
  record: Omit<CitationRecord, 'edited' | 'updatedAt'>;
  found: CitationField[];     // fields detection actually filled ("detected" tags)
}
export function isCitationRecord(value: CitationRecord | CitationTombstone | undefined): value is CitationRecord;
```

**Index, ledger and peek** (signatures frozen by WP1 as types; the bodies are WP4's).

```ts
// src/core/pdf/referenceIndex.ts (additive)
export interface ReferenceEntry { /* existing */ caption?: string; text?: string }
export interface FigureEntry {
  key: string;                // referenceKey(kind, label)
  kind: 'figure' | 'table' | 'algorithm';
  label: string;              // normalized, as ReferenceEntry.label
  caption: string;            // ReferenceEntry.caption ?? ''
  pageNumber: number;
  top: number;                // caption line top, normalized, unrotated
}
export interface ReferenceIndex { /* existing */ readonly figures: readonly FigureEntry[] }
export function subscribeReferenceProgress(docInstance: number, listener: (done: number, total: number) => void): () => void;

// src/core/pdf/citationLedger.ts
export interface CitationOccurrence { pageNumber: number; top: number; snippet: string; viaLink: boolean }
export interface CitationLedger { readonly citedBy: ReadonlyMap<string /* referenceKey */, readonly CitationOccurrence[]> }
export function getCitationLedger(doc: PDFDocumentProxy, docInstance: number): Promise<CitationLedger>;
export function citingRect(model: PageTextModel, lines: readonly Pick<LayoutLine, 'text' | 'rect'>[],
  occurrence: CitationOccurrence, label: string): NormalizedRect | undefined;   // bounding rect of the citing sentence

// src/core/pdf/pageFigures.ts (additive)
export function figureRegion(drawings: PageFigureDrawings, paragraphs: readonly { text: string; rect: NormalizedRect }[],
  entry: Pick<FigureEntry, 'kind' | 'top'>): NormalizedRect | undefined;

// src/core/pdf/peekRender.ts (additive)
export interface PeekCrop { pageNumber: number; top: number; height: number; left?: number; width?: number }

// src/store/usePeekStore.ts (additive)
// PeekSubject kind 'internal': referenceKey?: string
// PinnedPeek: follow?: boolean      // R25; undefined = true for figure / table / algorithm labels
export function setPinnedFollow(id: string, follow: boolean): void;
```

**Pure engines** (signatures frozen by WP1 in a `contracts.ts` comment block; WP3, WP5 and WP6 implement them).

```ts
// src/components/viewer/viewerLayout.ts (WP3)
export function marginGutter(input: { paneWidth: number; contentWidth: number; rowWidth: number; marginMap: boolean }): number;
export function marginMode(gutter: number, preference: MarginNotesMode): { mode: 'notes' | 'ticks' | 'none'; width: number };
export function notesReserve(marginMap: boolean): number;

// src/core/annotations/marginLayout.ts (WP3) — plan §3.4, with R4 and R6
export interface MarginInput { id: string; anchorY: number; height: number; createdAt: number }
export interface MarginPlacement { id: string; y: number; displaced: boolean; stackedInto?: string; stackCount?: number }
export function layoutMarginNotes(items: readonly MarginInput[], opts: {
  gap: number;                 // 8
  maxDisplacement: number;     // 240
  pageHeight: number;          // px
  bottomReserve: number;       // 48 (R4)
  focusId?: string;
  expanded?: ReadonlySet<string>;   // stack heads the reader expanded
}): MarginPlacement[];

// src/core/pdf/citationMeta.ts (WP5)
export interface FirstPages { lines: readonly IndexLine[][]; info: Record<string, unknown>; xmp?: { get(name: string): unknown } }
export function detectCitation(pages: FirstPages, fileName: string): DetectedCitation;
export function citationKey(record: Pick<CitationRecord, 'authors' | 'year' | 'title'>): string;
export function toBibTeX(record: Omit<CitationRecord, 'edited' | 'updatedAt'>): string;
export function toRis(record: Omit<CitationRecord, 'edited' | 'updatedAt'>): string;
export function loadFirstPages(doc: PDFDocumentProxy, signal?: AbortSignal): Promise<FirstPages>;

// src/core/text/spanRects.ts (WP6)
export function spanRects(paragraph: Pick<TextParagraph, 'text' | 'rect'>, start: number, end: number,
  lines: readonly Pick<LayoutLine, 'text' | 'rect'>[]): NormalizedRect[];

// src/core/pdf/skimPlan.ts (WP6)
export type SkimKind = 'heading' | 'first' | 'caption' | 'abstract' | 'figure';
export interface SkimBlock { id: string; kind: SkimKind; pageNumber: number; rects: NormalizedRect[]; paragraph?: number; order: number }
export function planSkim(input: { model: PageTextModel; layout: PageTextLayout; headingsTop: readonly number[];
  figures: readonly NormalizedRect[]; abstract?: { pageNumber: number; paragraphs: readonly number[] } }): SkimBlock[];
export function skimOrder(blocks: readonly SkimBlock[], layout: PageTextLayout): SkimBlock[];   // reading order across columns

// src/core/pdf/abstract.ts (WP6)
export interface ExtractedAbstract { text: string; pageNumber: number; paragraphs: number[] }
export function extractAbstract(pages: readonly PageTextModel[], headings: readonly { pageNumber: number; top: number; title: string }[]): ExtractedAbstract | undefined;
```

**Entry seams** (tiny external stores in the entry chunk, `useSyncExternalStore`):

```ts
// src/store/marginNotesView.ts
export function toggleMarginNotes(): void;                                  // R8: off ↔ last non-off mode
export function registerMarginNavigator(paneId: string, nav: { step(direction: 1 | -1): boolean }): () => void;
export function navigateMarginNotes(direction: 1 | -1): boolean;           // active pane; false if nothing to move to
export function registerSelectionNote(run: () => boolean): () => void;     // R9: the open selection popover registers
export function runSelectionNote(): boolean;                                // N with a popover open
export function requestMarginEditor(annotationId: string): void;           // open the editor for a just-created note
export function useMarginEditorRequest(): { id: string; nonce: number } | undefined;
export function takeMarginEditorRequest(nonce: number): void;

// src/store/skimView.ts
export function startSkim(paneId: string): void;
export function endSkim(): void;
export function toggleSkim(paneId: string | undefined): void;              // undefined → the active pane
export function useSkimming(paneId?: string): boolean;                      // no argument → any pane
export function getSkim(): { paneId: string; startedAt: number } | null;

// src/store/pagesView.ts
export type PagesViewMode = 'pages' | 'figures';
export type FigureFilter = 'all' | 'figure' | 'table' | 'algorithm';
export function usePagesView(documentId: string): { mode: PagesViewMode; filter: FigureFilter };
export function setPagesView(documentId: string, patch: Partial<{ mode: PagesViewMode; filter: FigureFilter }>): void;
export function openFigures(options?: { filter?: FigureFilter }): void;    // opens the left sidebar on Pages › Figures

// src/store/citeView.ts
export function openCite(documentId: string): void;
export function closeCite(): void;
export function useCiteRequest(): { documentId: string; nonce: number } | undefined;

// src/store/lampLit.ts
export function publishLit(paneId: string, lit: { page: number; top: number; bottom: number } | null): void;
export function useLit(paneId: string): { page: number; top: number; bottom: number } | null;
```

**Stub props** (WP2 creates them, and the owners in §3.1 replace the bodies without changing the props):

```ts
MarginNotesLayer(props: { documentId: string; pageNumber: number; rotation: number; paneId: string;
  side: 'left' | 'right'; mode: 'notes' | 'ticks'; width: number; pageWidth: number; pageHeight: number;
  active: boolean /* visible ±1 */ }): JSX.Element | null
SkimLayer(props: { opened: OpenDocument; pageNumber: number; rotation: number; paneId: string; active: boolean }): JSX.Element | null
SkimChip(): JSX.Element | null
LedgerRow(props: { opened: OpenDocument; subject: Extract<PeekSubject, { kind: 'internal' }>; windowId: string;
  pinnedId?: string; onPin(): void }): JSX.Element | null
FollowTick(props: { opened: OpenDocument; pinned: PinnedPeek }): JSX.Element | null
FiguresPanel(props: { opened: OpenDocument; goToPage(page: number, rect?: NormalizedRect): void }): JSX.Element
PaperOverview(props: { opened: OpenDocument }): JSX.Element               // stub: today's details body, moved
CiteDialog(props: { documentId: string; onClose(): void }): JSX.Element | null
```

## Sizes
WP0 baseline to WP1, bytes measured from dist/index.html and assets with the Phase 23 locale exclusions.

| Measure | Before | After | Growth |
| --- | ---: | ---: | ---: |
| First-load JS | 755,183 | 756,466 | 1,283 |
| Entry JS | 223,729 | 223,778 | 49 |
| Entry CSS | 132,025 | 132,025 | 0 |

No new bundled chunks. CORE_ASSETS unchanged, yes. The guard is 759,296 B in commit 009b85e. WP2 will bring the runtime stores into the bundle as it connects them.

## Performance
Not applicable

## Layout shift
None. No UI interaction added.

## Tests

tests/phase24Storage.test.ts

- rejects invalid citations without rejecting the document
- merges independently of order including equal timestamps
- round trips through reload, merge and replace with both preferences
- v0.14 retains every legacy preference

tests/phase24Seams.test.ts

- restores the cleared comment through the toast action and reload
- distinguishes reference keys and updates pinned follow
- restores ticks with storage blocked = %s
- restores previous navigation and selection handlers on unregister
- toggles skim on the active reader and ends on shell notification of pane change
- opens filtered figures for one document
- distinguishes repeated cite and editor requests, ignoring stale takes
- publishes stable pane-local lamp coordinates and clears them

tests/phase10SyncMerge.test.ts

- syncs margin settings and the latest citation edit or clear independent of progress

tests/phase5Backup.test.ts

- keeps a newer citation clear from a backup with older reading progress

The two older suites gained cases for citation and preference merging. phase6Pwa.test.ts changed only for §4.3. The copied v0.14 fixture includes the nested paper sanitizer and checks the complete preference object. The sync test applies the remote preferences to IndexedDB and reads them back. The Undo test invokes the toast action and reloads the annotation. WP1 tests the endSkim call that WP2 will wire to active pane changes.

npx tsc --noEmit and npm run build passed. Four targeted files passed 28 tests. Run 1 passed. Run 2 failed in phase19SettingsAndThemes.test.tsx line 111 when an English dependent control lacked aria-disabled. The test was left unchanged. Added a storage assertion for sync reload before starting a new sequence.

Three consecutive full runs green, yes. Unflagged npx vitest run passed runs 3, 4 and 5 in 13.49, 13.61 and 13.75 seconds respectively. Each passed 165 files and 2,096 tests with 27 planned guard skips for later work orders.

## Temporary edits for evidence
None

## Evidence index
None. WP1 requires no screenshots.

## Internal registration details for WP2
- marginNotesView.registerPreferenceWriter(read: () => ReaderPreferences, write: (patch: Partial<ReaderPreferences>) => void) returns cleanup. Settings should call toggleMarginNotes() to switch from an active mode to Off so the last mode is remembered.
- pagesView.registerSidebarWriter(documentId: () => string | undefined, write: (patch: { leftSidebarOpen: true; leftTab: 'thumbnails' }) => void) returns cleanup.
- DocumentMetaPatch includes citation. Use the R26 tombstone for resets.
