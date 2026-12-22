# WP1 · Contracts and storage (in progress)

The first increment covers work-order steps 1–2 and the paper links and Library parts of step 3.
The layouts, sync, backup, window session, commands, UI slots and dev seeding still need implementation.
No new controls are mounted.
TypeScript, production build and 3,258 tests across 224 files passed.

## Storage

Version 6 adds paperLinks keyed by documentId. Each write checks for a live document in the write
transaction so a delayed extraction cannot recreate a removed document's links. The cap counts serialized
UTF-8 including escaping and commas. The first 400 references fitting in 48 KiB are kept. An oversized
identity alone fails without replacing the previous value. Only highlight annotations count towards spine
flags. All kinds still contribute to notes.

The existing version and store inventory assertions now expect v6 and paperLinks. phase29Storage exercises
migration of nine populated stores, retention across eviction, removal, delayed writes, both caps, shelf
preferences and colour counts. The card model test includes uncached documents.

First-load JS is 764,670 B (+166 B against WP0, leaving 346 B of the growth budget). Entry JS and CSS are
unchanged at 229,232 B and 130,576 B. Library JS is 15.95 kB gzip (+0.03 kB).
The guard changed separately in 82ecc29 as specified by step 2.

## Contracts at 7225990

ReadingSessionLike selects the document ID and optional byDay map from the existing ReadingSession.
Layout leaves use the viewport anchor from R16.

```ts
import type { AnnotationColor, ReadingSession } from '../types';
import type { LibraryCardModel, LibrarySort } from '../types/library';

// ── Paper identity and references (device-local, derived) ───────────────────────────────
export interface PaperIdentity {
  title?: string;               // display
  titleNorm?: string;           // normalize.title(): lowercase, NFKD, ASCII-folded, punctuation → space, collapsed
  doi?: string;                 // lowercase, without "https://doi.org/"
  arxiv?: string;               // base id without version: "1706.03762", "hep-th/9901001"
  year?: number;
  firstAuthor?: string;         // family name, normalized
  source: 'citation' | 'detected' | 'name';   // stored record (edited) > detection > file name
}
export interface ReferenceEntry29 {
  label?: string;               // "12", "Vaswani et al., 2017"
  page: number;                 // one-based
  top: number;                  // normalized, unrotated
  norm: string;                 // normalize.entry(text), ≤ 400 chars
  doi?: string; arxiv?: string; year?: number;
}
export interface PaperLinksRecord {
  documentId: string;
  algorithm: number;            // LINKS_ALGORITHM; a change triggers a rebuild
  identity: PaperIdentity;
  refs: ReferenceEntry29[];     // ≤ 400 entries; ≤ 48 KB serialized
  builtAt: number;
}
export const LINKS_ALGORITHM = 1;

export type Confidence = 'exact' | 'title';
export interface Connection { from: string; to: string; refIndex: number; label?: string; page: number; top: number; confidence: Confidence }
export interface ConnectionGraph {
  cites: ReadonlyMap<string, readonly Connection[]>;     // from → its connections
  citedBy: ReadonlyMap<string, readonly Connection[]>;   // to → connections pointing at it
  builtAt: number;
}
export type MatchConnections = (records: readonly PaperLinksRecord[]) => ConnectionGraph;

// ── Desk layouts (synced) ────────────────────────────────────────────────────────────────
export type LayoutNode =
  | { kind: 'leaf'; documentId: string; anchor: LeafAnchor; fitMode: 'manual' | 'fit-width' | 'fit-page';
      scale?: number; viewMode: 'single' | 'double'; rotation: 0 | 90 | 180 | 270;
      placeholders?: { slot: 1 | 2 | 3; page: number; y: number }[] }
  | { kind: 'split'; direction: 'vertical' | 'horizontal'; ratio: number; first: LayoutNode; second: LayoutNode };
export interface DeskLayout {
  id: string;                   // 'd_' + 10 base36
  name: string;                 // trimmed, 1–40, unique case-insensitively among live layouts
  order: number;
  tree: LayoutNode;             // ≤ 4 leaves (MAX_WINDOWS), ratios within [0.18, 0.82]
  activeLeaf: number;           // index in depth-first leaf order
  panels: { sidebar: 'open' | 'rail' | 'hidden'; sidebarTab?: string; inspector: boolean; inspectorTab?: string };
  positions: boolean;           // false = open each document at its own last position instead
  createdAt: number; updatedAt: number; removedAt?: number;   // soft delete: full for 90 days, then a compacted mark to 400 days (brief R12b)
}
export const MAX_DESK_LAYOUTS = 24;

// ── Collections ──────────────────────────────────────────────────────────────────────────
// Shelf marks: where a shelf sits in the current sort. Pure, so tests and a future tool can call it.
export type ShelfMark = { kind: 'pinned' | 'letters' | 'time' | 'progress'; from: string; to?: string };

export type ReadingSessionLike = Pick<ReadingSession, 'documentId' | 'byDay'>;

// ── Calendar ─────────────────────────────────────────────────────────────────────────────
export interface CalendarDay { date: string; seconds: number; pages: number; documents: string[]; step: 0 | 1 | 2 | 3 | 4 }
export interface CalendarMonth { year: number; month: number; weekStart: 0 | 1 | 6; weeks: (CalendarDay | null)[][]; totalSeconds: number; documents: number }
export type BuildCalendarMonth = (sessions: readonly ReadingSessionLike[], year: number, month: number, weekStart: 0 | 1 | 6) => CalendarMonth;
// step: 0 none · 1 under 15 min · 2 under 45 · 3 under 90 · 4 from 90

// ── Layout leaves (R16): position as a viewport anchor ───────────────────────────────────
// In the plan's LayoutNode leaf, `page` and `y` become `anchor`:
export interface LeafAnchor { page: number; y: number; x?: number }
//   { kind: 'leaf'; documentId; anchor: LeafAnchor; fitMode; scale?; viewMode; rotation; placeholders? }
export type ValidateLayoutNode = (raw: unknown, maxLeaves?: number) => LayoutNode | undefined;   // ratios clamped to [0.18, 0.82]
export interface CompactLayoutMark { id: string; removedAt: number }             // R12b, after 90 days
export interface DeskLayoutsSync { layouts: DeskLayout[]; marks: CompactLayoutMark[] }   // the synced shape of data.deskLayouts
export type MergeDeskLayouts = (a: DeskLayoutsSync, b: DeskLayoutsSync, now: number) => DeskLayoutsSync;
export const LAYOUT_MARK_FULL_DAYS = 90, LAYOUT_MARK_COMPACT_DAYS = 400, LAYOUT_MARK_COMPACT_MAX = 200, LAYOUT_SANITY_CEILING = 96;

// ── Tab session (R15), extending Phase 28's TabSessionV2 ─────────────────────────────────
export interface TabSessionWindows { tree: LayoutNode; activeLeaf: number }
//   TabSessionV2 & { windows?: TabSessionWindows }

// ── Open beside (R9) ─────────────────────────────────────────────────────────────────────
export interface OpenBesideOptions { location?: string; replaceHint?: (paneTitle: string) => void }
export type OpenBeside = (documentId: string, options?: OpenBesideOptions) => Promise<{ paneId: string; replaced?: string }>;

// ── Links worker protocol (R5) ───────────────────────────────────────────────────────────
export type LinksRequest =
  | { kind: 'extract'; documentId: string; identity: PaperIdentity; lines: { page: number; text: string; top: number; left: number; height: number }[] }
  | { kind: 'match'; records: PaperLinksRecord[] };
export type LinksResponse =
  | { kind: 'extracted'; record: PaperLinksRecord }
  | { kind: 'matched'; graph: { cites: [string, Connection[]][]; citedBy: [string, Connection[]][]; builtAt: number } };
export interface ConnectionsView { cites: readonly Connection[]; citedBy: readonly Connection[]; ready: boolean }
export type UseConnections = (documentId: string | undefined) => ConnectionsView;

// ── Shelf (R1, R3, R4) ───────────────────────────────────────────────────────────────────
export type PaperStock = 'ivory' | 'cream' | 'buff' | 'stone';
export type CardColors = Partial<Record<AnnotationColor, number>>;            // on LibraryCardModel as `colors`
export type StockOf = (documentId: string) => PaperStock;
export type ShelfMarks = (cards: readonly LibraryCardModel[], sort: LibrarySort, rowStarts: readonly number[], locale: string, now: number) => (ShelfMark | null)[];
//   LibraryPreferences gains `shelf?: boolean` (types/library.ts)

// ── Calendar (R18, R19) ──────────────────────────────────────────────────────────────────
export type WeekStartFor = (locale: string) => 0 | 1 | 6;
```
