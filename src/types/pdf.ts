export type ReadingTheme = 'light' | 'sepia' | 'dark';
export type ViewMode = 'single' | 'double';
export type FitMode = 'manual' | 'fit-width' | 'fit-page';
export type Rotation = 0 | 90 | 180 | 270;

export interface OutlineItem {
  id: string;
  title: string;
  pageNumber: number | null;
  items: OutlineItem[];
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
}

export interface ReaderPreferences {
  theme: ReadingTheme;
  viewMode: ViewMode;
  fitMode: FitMode;
  scale: number;
  rotation: Rotation;
  darkPdfInvert: boolean;
  leftSidebarOpen: boolean;
  rightInspectorOpen: boolean;
}
