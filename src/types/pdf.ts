export type ReadingTheme = 'light' | 'sepia' | 'dark';
export type DarkPaperMode = 'invert' | 'dim' | 'white';
export type ViewMode = 'single' | 'double';
export type FitMode = 'manual' | 'fit-width' | 'fit-page';
export type Rotation = 0 | 90 | 180 | 270;
export type UiLocaleSetting = 'auto' | 'zh-CN' | 'en';
export type ResolvedLocale = 'zh-CN' | 'en';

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
}
