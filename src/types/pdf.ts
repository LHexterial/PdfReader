import type { CitationRecord, CitationTombstone } from './citation';
import type { LibraryPreferences } from './library';
import type { DocumentGlossary, GlossaryTerm } from './glossary';
import type { ReadingLevel, VocabularyPreferences } from './vocab';
export type ReadingTheme = 'light' | 'sepia' | 'dark';
export type DarkPaperMode = 'invert' | 'dim' | 'white';
export type ViewMode = 'single' | 'double';
export type FitMode = 'manual' | 'fit-width' | 'fit-page';
export type Rotation = 0 | 90 | 180 | 270;
export type UiLocaleSetting = 'auto' | 'zh-CN' | 'en';
export type ResolvedLocale = 'zh-CN' | 'en';
export type MotionPreference = 'system' | 'reduced' | 'full';
export type LampMode = 'off' | 'follow-scroll' | 'follow-pointer';
export type WarmthSchedule = 'off' | 'evening' | 'always';
export type RulerTint = 'neutral' | 'accent' | 'amber';

export interface LampPreferences {
  mode: LampMode;
  /** Shade opacity outside the lit paragraph, 0.25–0.7. */
  dim: number;
}

export interface RulerPreferences {
  enabled: boolean;
  lines: 1 | 2 | 3;
  tint: RulerTint;
}

export interface WarmthPreferences {
  schedule: WarmthSchedule;
  /** 0–1. */
  strength: number;
  /** Minutes after local midnight when the evening ramp is centred (default 19:00). */
  startMinutes: number;
  /** Minutes after local midnight when the morning ramp is centred (default 07:00). */
  endMinutes: number;
}

/** Device-independent reading ambience settings, stored with the reader preferences. */
export interface AmbiencePreferences {
  /** 'system' follows prefers-reduced-motion; 'reduced' turns off movement-based animation. */
  motion: MotionPreference;
  /** Ink strokes, bookmark ribbons, chapter cards and other decorative feedback. */
  delights: boolean;
  /** Keep the screen awake while the reader is visible. */
  keepAwake: boolean;
  /** Deepest outline level that shows a chapter card (0 turns cards off). */
  chapterCardDepth: 0 | 1 | 2;
  /** Section ticks and the time-left estimate on the reading progress bar. */
  sectionProgress: boolean;
  /** Phase 12 focus and atmosphere settings. Older snapshots omit them; resolveAmbience fills the defaults. */
  lamp?: LampPreferences;
  ruler?: RulerPreferences;
  warmth?: WarmthPreferences;
  paperTexture?: boolean;
  fadingGloss?: boolean;
  /** What focus mode switches on when it starts, restored when it ends. */
  focusPreset?: { lamp: boolean };
  /** Phase 13: the annotation / bookmark / search marker rail on the reading pane's right edge. */
  marginMap?: boolean;
  /** Phase 13: in-place previews of link targets, and of figure / table / citation references found in the text. */
  peek?: PeekPreferences;
  /** Phase 14: end-of-session card and the 20-20-20 eye-rest reminder. */
  rhythm?: RhythmPreferences;
  /** Phase 14: tapping the left / right edge turns a screen or a page. */
  tapZones?: TapZoneMode;
  /** Phase 14: a vertical swipe along the right edge dims the page. */
  edgeDimmer?: boolean;
  /** Phase 14: light vibration on supported touch devices. */
  haptics?: boolean;
  /** Phase 14: volume keys turn pages (read by the Android shell only). */
  volumeKeys?: TapZoneMode;
  /** Phase 15: aids for reading papers (inferred outline, clean copy, column paging). */
  paper?: PaperReadingPreferences;
}

export type QuoteFormat = 'plain' | 'markdown';

export type MarginNotesMode = 'auto' | 'ticks' | 'off';

export interface PaperReadingPreferences {
  marginNotes?: MarginNotesMode;
  /** Build an outline from the page layout when a PDF has no bookmarks. */
  inferOutline: boolean;
  /** Join hard line breaks and broken words when copying PDF text. */
  cleanCopy: boolean;
  /** Format of "Copy as quote". */
  quoteFormat: QuoteFormat;
  /** Write each colour's meaning into exported PDFs as the annotation's /Subj. */
  meaningsInPdf?: boolean;
  /** While zoomed to a column, paging follows the reading order from column to column. */
  columnPaging: boolean;
}

export type TapZoneMode = 'off' | 'screen' | 'page';
export type EyeRestInterval = 0 | 20 | 30 | 45;

export interface RhythmPreferences {
  /** Show a quiet summary when a session of five minutes or more ends. */
  endCard: boolean;
  /** Minutes of continuous reading before the eye-rest reminder; 0 turns it off. */
  eyeRest: EyeRestInterval;
}

export interface PeekPreferences {
  enabled: boolean;
  textReferences: boolean;
}

export type ResolvedAmbience = Required<AmbiencePreferences>;

/** A precise reading position: page plus the normalized page offset at the viewport's 38% reading line. */
export interface ReadingAnchor {
  page: number;
  y: number;
}

export interface OutlineItem {
  id: string;
  title: string;
  pageNumber: number | null;
  items: OutlineItem[];
  /** Normalized vertical position on the unrotated page (0 = top); when set, jumps go to the line, not just the page. */
  top?: number;
  /** 'inferred' when read from the page layout (Phase 15). Missing means a bookmark from the PDF itself. */
  source?: 'pdf' | 'inferred';
}

/** The reader's changes to an inferred outline, kept across re-detection. */
export interface OutlineEdits {
  renamed?: Record<string, string>;
  /** Per-heading edit times, independent of reading progress. */
  renamedAt?: Record<string, number>;
  removed?: string[];
}

/** Phase 15 · headings read from the layout of a PDF without bookmarks, stored with the document. */
export interface InferredOutline {
  /** INFER_OUTLINE_ALGORITHM at detection; a different value means detect again. */
  algorithm: number;
  items: OutlineItem[];
  edits?: OutlineEdits;
  /** The reader turned the inferred outline off for this document. */
  hidden?: boolean;
  /** When the reader last changed visibility. Missing on legacy records. */
  hiddenAt?: number;
}

export interface BookmarkRecord {
  assistantAdded?: boolean;
  id: string;
  documentId: string;
  /** One-based page index. */
  pageNumber: number;
  title: string;
  createdAt: number;
  updatedAt: number;
}

export interface SearchMatch {
  id: string;
  pageNumber: number;
  matchIndex: number;
  snippet: string;
  query: string;
}

export interface PdfDocumentMeta {
  citation?: CitationRecord | CitationTombstone;
  pinned?: boolean;
  pinnedAt?: number;              // set on pin and on unpin; merge key (R14)
  collections?: string[];         // collection ids, ≤ 12, no duplicates
  collectionsUpdatedAt?: number;  // merge key for the whole array (R14)
  keepCached?: boolean;           // device-local; never in snapshots or backups
  finishedAt?: number;            // first finish (R8); earlier wins
  addedAt?: number;               // first save of this id (R15); earlier wins
  glossary?: DocumentGlossary;
  level?: ReadingLevel;
  id: string;
  name: string;
  size: number;
  numPages: number;
  lastPage: number;
  lastOpenedAt: number;
  scale?: number;
  /** Signatures/NM IDs of native PDF annotations taken over by LexiPDF. */
  importedPdfAnnotIds?: string[];
  /** Suppress PDF.js canvas rendering of native markup annotations to prevent ghosting. */
  pdfAnnotationsSuppressed?: boolean;
  /** Exact position within `lastPage`'s neighbourhood, used to resume reading precisely. */
  lastAnchor?: ReadingAnchor;
  /** Phase 15 · inferred outline for a PDF without bookmarks. */
  inferredOutline?: InferredOutline;
}

/** Phase 15 · which figures keep their colors on night paper. */
export type KeepFigureColors = 'off' | 'images' | 'images-and-charts';
export type BufferBarMode = 'always' | 'auto' | 'never';

export interface ToolbarPreferences {
  items: string[];
  version: 1;
}

export interface ReaderPreferences {
  notesRoom?: boolean;
  library?: LibraryPreferences;
  indexFullText?: boolean;        // D2; absent = true
  vocabulary?: VocabularyPreferences;
  glossary?: GlossaryTerm[];
  theme: ReadingTheme;
  viewMode: ViewMode;
  doublePageCover?: boolean;
  fitMode: FitMode;
  scale: number;
  zoomStepPercent?: number;
  rotation: Rotation;
  darkPdfInvert: boolean;
  darkPaperMode?: DarkPaperMode;
  /** Phase 15 · on night paper, keep photos (and optionally charts) in color. Default 'images'. */
  keepFigureColors?: KeepFigureColors;
  /** Phase 15 · fit width / page to the text block instead of the whole sheet. Default false. */
  trimMargins?: boolean;
  leftSidebarOpen: boolean;
  rightInspectorOpen: boolean;
  leftSidebarWidth?: number;
  rightInspectorWidth?: number;
  bufferBar?: BufferBarMode;
  toolbar?: ToolbarPreferences;
  locale?: UiLocaleSetting;
  ambience?: AmbiencePreferences;
}
