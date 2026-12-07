export type ReadingTheme = 'light' | 'sepia' | 'dark';
export type DarkPaperMode = 'invert' | 'dim' | 'white';
export type ViewMode = 'single' | 'double';
export type FitMode = 'manual' | 'fit-width' | 'fit-page';
export type Rotation = 0 | 90 | 180 | 270;
export type UiLocaleSetting = 'auto' | 'zh-CN' | 'en';
export type ResolvedLocale = 'zh-CN' | 'en';
export type MotionPreference = 'system' | 'reduced' | 'full';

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
}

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
}

export interface BookmarkRecord {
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
}

export interface ReaderPreferences {
  theme: ReadingTheme;
  viewMode: ViewMode;
  doublePageCover?: boolean;
  fitMode: FitMode;
  scale: number;
  zoomStepPercent?: number;
  rotation: Rotation;
  darkPdfInvert: boolean;
  darkPaperMode?: DarkPaperMode;
  leftSidebarOpen: boolean;
  rightInspectorOpen: boolean;
  leftSidebarWidth?: number;
  rightInspectorWidth?: number;
  locale?: UiLocaleSetting;
  ambience?: AmbiencePreferences;
}
