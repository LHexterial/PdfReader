import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { CitationRecord, DetectedCitation, MarginNotesMode, NormalizedRect, PageTextModel, TextParagraph } from '../types';
import type { LayoutLine, PageTextLayout } from './pdf/extractParagraphs';
import type { PageFigureDrawings } from './pdf/pageFigures';
import type { FigureEntry, IndexLine } from './pdf/referenceIndex';

export type SubscribeReferenceProgress = (docInstance: number, listener: (done: number, total: number) => void) => () => void;

// src/core/pdf/citationLedger.ts
export interface CitationOccurrence { pageNumber: number; top: number; snippet: string; viaLink: boolean; ordinalOnLine?: number }
export interface CitationLedger { readonly citedBy: ReadonlyMap<string /* referenceKey */, readonly CitationOccurrence[]> }
export type GetCitationLedger = (doc: PDFDocumentProxy, docInstance: number) => Promise<CitationLedger>;
export type CitingRect = (model: PageTextModel, lines: readonly Pick<LayoutLine, 'text' | 'rect'>[],
  occurrence: CitationOccurrence, label: string) => NormalizedRect | undefined;   // bounding rect of the citing sentence

// src/core/pdf/pageFigures.ts (additive)
export type FigureRegion = (drawings: PageFigureDrawings, paragraphs: readonly { text: string; rect: NormalizedRect }[],
  entry: Pick<FigureEntry, 'kind' | 'top'>) => NormalizedRect | undefined;

// src/components/viewer/viewerLayout.ts (WP3)
export type MarginGutter = (input: { paneWidth: number; contentWidth: number; rowWidth: number; marginMap: boolean }) => number;
export type MarginMode = (gutter: number, preference: MarginNotesMode) => { mode: 'notes' | 'ticks' | 'none'; width: number };
export type NotesReserve = (marginMap: boolean) => number;

// src/core/annotations/marginLayout.ts (WP3) — plan §3.4, with R4 and R6
export interface MarginInput { id: string; anchorY: number; height: number; createdAt: number }
export interface MarginPlacement { id: string; y: number; displaced: boolean; stackedInto?: string; stackCount?: number }
export interface MarginLayoutOptions {
  gap: number;                 // 8
  maxDisplacement: number;     // 240
  pageHeight: number;          // px
  bottomReserve: number;       // 48 (R4)
  focusId?: string;
  expanded?: ReadonlySet<string>;   // stack heads the reader expanded
}
export type LayoutMarginNotes = (items: readonly MarginInput[], opts: MarginLayoutOptions) => MarginPlacement[];

// src/core/pdf/citationMeta.ts (WP5)
export interface FirstPages { lines: readonly IndexLine[][]; info: Record<string, unknown>; xmp?: { get(name: string): unknown } }
export type DetectCitation = (pages: FirstPages, fileName: string) => DetectedCitation;
export type CitationKey = (record: Pick<CitationRecord, 'authors' | 'year' | 'title'>) => string;
export type ToBibTeX = (record: Omit<CitationRecord, 'edited' | 'updatedAt'>) => string;
export type ToRis = (record: Omit<CitationRecord, 'edited' | 'updatedAt'>) => string;
export type LoadFirstPages = (doc: PDFDocumentProxy, signal?: AbortSignal) => Promise<FirstPages>;

// src/core/text/spanRects.ts (WP6)
export type SpanRects = (paragraph: Pick<TextParagraph, 'text' | 'rect'>, start: number, end: number,
  lines: readonly Pick<LayoutLine, 'text' | 'rect'>[]) => NormalizedRect[];

// src/core/pdf/skimPlan.ts (WP6)
export type SkimKind = 'heading' | 'first' | 'caption' | 'abstract' | 'figure';
export interface SkimBlock { id: string; kind: SkimKind; pageNumber: number; rects: NormalizedRect[]; paragraph?: number; order: number }
export type PlanSkim = (input: { model: PageTextModel; layout: PageTextLayout; headingsTop: readonly number[];
  figures: readonly NormalizedRect[]; abstract?: { pageNumber: number; paragraphs: readonly number[] } }) => SkimBlock[];
export type SkimOrder = (blocks: readonly SkimBlock[], layout: PageTextLayout) => SkimBlock[];   // reading order across columns

// src/core/pdf/abstract.ts (WP6)
export interface ExtractedAbstract { text: string; pageNumber: number; paragraphs: number[] }
export type ExtractAbstract = (pages: readonly PageTextModel[], headings: readonly { pageNumber: number; top: number; title: string }[]) => ExtractedAbstract | undefined;
