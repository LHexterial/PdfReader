import type {
  AnnotationColor, AnnotationRecord, BookmarkRecord, NormalizedRect, OutlineItem, PageTextModel,
} from '../types';
import type { PageTextLayout } from './pdf/extractParagraphs';
import type { ReferenceIndex } from './pdf/referenceIndex';

/*
 * Phase 28 seams, frozen by WP1 (brief §3.2, with plan §3.2 where the brief keeps it). Later work orders annotate
 * their exports with these types (`export const unitAt: UnitAt = …`), so a signature can't drift silently.
 */

// ── Tooltips (R1) ────────────────────────────────────────────────────────────────────────
export type TipPlacement = 'auto' | 'top' | 'bottom' | 'left' | 'right';
/** Keys use the platformShortcut() hint syntax ("Ctrl + \\"). */
export interface TipSpec {
  label: string; keys?: string; detail?: string; placement?: TipPlacement;
  /** A comment. Its first two lines show, as wrapped in the tip. */
  preview?: string;
  /** What to say when more than one line of `preview` stays hidden. */
  previewMore?: (hiddenLines: number) => string;
  /** Phase 29 W5 · the label is a document's title, set in serif. The anchor's own name already says the rest. */
  title?: boolean;
}
/** data-tip, data-tip-keys, data-tip-detail, data-tip-placement on any element. */
export type ReadTipSpec = (element: Element) => TipSpec | undefined;
/** For surfaces that compute their tip on the fly (the highlight comment preview, W1 extra). */
export interface TooltipHost {
  show(anchor: Element | DOMRect, spec: TipSpec, options?: { immediate?: boolean }): void;
  hide(): void;
  readonly warm: boolean;                          // inside the 600 ms warm window
}

// ── Commands (R11) ───────────────────────────────────────────────────────────────────────
export type CommandEffect = 'read' | 'navigate' | 'session' | 'write';
export interface CommandDescriptor {
  name: string;                                    // snake_case, e.g. 'drop_placeholder'
  labelKey: string;                                // i18n key
  icon?: string;                                   // icon export name
  shortcut?: string;                               // platformShortcut() hint syntax
  effect: CommandEffect;
  palette: boolean;                                // listed in the command palette
  load: () => Promise<{ run: (args: unknown, ctx: CommandContext) => Promise<unknown> }>;
}
export interface CommandContext { documentId?: string; paneId?: string; locale: string; signal?: AbortSignal }
export class CommandError extends Error {
  constructor(readonly code: 'no-document' | 'not-found' | 'invalid' | 'aborted', message?: string) { super(message ?? code); }
}

// ── Selection units (R6–R8) ──────────────────────────────────────────────────────────────
export type SelectionUnit = 'word' | 'sentence' | 'paragraph';
export interface UnitSpan { paragraph: number; start: number; end: number; rects: NormalizedRect[] }
export type UnitAt = (model: PageTextModel, layout: PageTextLayout | undefined, point: { x: number; y: number },
  unit: Exclude<SelectionUnit, 'word'>) => UnitSpan | undefined;
export type RangeForUnit = (layer: HTMLElement, span: UnitSpan, model: PageTextModel) => Range | undefined;

// ── Locations (plan §3.2) ────────────────────────────────────────────────────────────────
export type LocationKind = 'page' | 'label' | 'relative' | 'percent' | 'end' | 'section' | 'heading'
  | 'figure' | 'table' | 'equation' | 'placeholder' | 'bookmark';
export interface LocationCandidate {
  kind: LocationKind;
  page: number;                 // one-based physical page
  top?: number;                 // normalized, when known (section, figure)
  label: string;                // what the row shows: "p. xii", "§3.2 Results", "Figure 3"
  detail?: string;              // second column: "p. 14", chapter title
  score: number;                // 0–1, higher first
}
export type PageQuery =
  | { kind: 'number'; value: number }          // "12", "p12", "p. 12", "第 12 页"
  | { kind: 'label'; value: string }           // "xii", "A-3"
  | { kind: 'relative'; delta: number }        // "+5", "-3"
  | { kind: 'percent'; value: number }         // "60%"
  | { kind: 'end' }                            // "end", "$", "末页"
  | { kind: 'object'; object: 'figure' | 'table' | 'equation'; label: string }  // "fig 3", "图 3", "eq. (5)"
  | { kind: 'section'; number: string }        // "3.2", "§3.2"
  | { kind: 'text'; text: string };            // anything else: heading search
export type ParsePageQuery = (input: string) => PageQuery[];  // most specific first, at most 3 readings
/** What the resolver reads about the open document. Not in the brief or the plan: added by WP1 (see its notes). */
export interface LocationContext {
  numPages: number;
  currentPage: number;                                       // one-based
  labels?: readonly string[];                                // one per page (pageLabels.ts); undefined without /PageLabels
  outline: readonly OutlineItem[];                           // the PDF's outline, or the inferred one
  bookmarks: readonly Pick<BookmarkRecord, 'title' | 'pageNumber'>[];
  placeholders: readonly Placeholder[];
  /** The Phase 24 reference index (figure, table and equation captions), built on first use. */
  references: () => Promise<Pick<ReferenceIndex, 'entries'>>;
  locale: string;
}
export type ResolveLocation = (query: string, ctx: LocationContext, signal?: AbortSignal) => Promise<LocationCandidate[]>;

// ── Colour meanings (R17) ────────────────────────────────────────────────────────────────
export type ColorMeanings = Partial<Record<AnnotationColor, string>>;   // trimmed, 1–24 chars, no newlines, unique
export interface ColorMeaningsRecord { meanings: ColorMeanings; updatedAt: number }
export type SanitizeColorMeanings = (raw: unknown) => ColorMeaningsRecord | undefined;
export type MergeColorMeanings = (a?: ColorMeaningsRecord, b?: ColorMeaningsRecord) => ColorMeaningsRecord | undefined;

// ── Annotation pass and the shared mask (R15) ────────────────────────────────────────────
export interface MaskHole { id: string; pageNumber: number; rects: NormalizedRect[]; order: number; color?: AnnotationColor }
export interface PassStop extends MaskHole { annotationId: string; color: AnnotationColor; comment?: string }
/** Plan §3.2, returning `PassStop[]` in reading order. */
export type PlanAnnotationPass = (input: {
  annotations: readonly { id: string; pageNumber: number; rects: NormalizedRect[]; color: AnnotationColor; kind: string; comment?: string }[];
  colors?: readonly AnnotationColor[];   // filter; undefined = all
  /** WP9 · with the columns' top and bottom, marks in a full-width title or footer keep their place. */
  columnsOf: (page: number) => readonly { left: number; right: number; top?: number; bottom?: number }[] | undefined;
}) => PassStop[];

// ── Placeholders (R22) ───────────────────────────────────────────────────────────────────
export interface Placeholder { id: string; documentId: string; slot: 1 | 2 | 3; page: number; y: number; createdAt: number }
export const MAX_PLACEHOLDERS = 3;
export interface TabSessionV2 {                    // lexipdf:session-tabs
  documentIds: string[]; activeDocumentId: string | null; deskOpen: boolean;
  placeholders?: Record<string, Placeholder[]>;    // by documentId
  windows?: import('./phase29Contracts').TabSessionWindows;
}

// ── Lookup history (R19, R20; plan §3.2) ─────────────────────────────────────────────────
export type LookupSource = 'dictionary' | 'online' | 'ai';
export interface LookupRecord {
  id: string;                    // 'l_' + 10 base36
  term: string;                  // normalizeVocabWord(surface) or the cleaned short phrase
  surface: string;               // as selected, NFKC, ≤ 64 chars
  documentId: string;
  documentName: string;          // for display when the document is gone
  page: number;
  rect?: NormalizedRect;
  sentence?: string;             // ≤ 240 chars
  source: LookupSource;
  count: number;                 // lookups of this term, all documents, bumped on repeat
  firstAt: number;
  lastAt: number;
}
export const LOOKUP_HISTORY_CAP = 500;
export const LOOKUP_HISTORY_DAYS = 180;
export type ShouldRecordLookup = (cleanedText: string) => boolean;   // ≤ 4 words, or one Han term ≤ 8 chars

// ── Ink ghosts (W10) ─────────────────────────────────────────────────────────────────────
export interface LeavingAnnotation { record: AnnotationRecord; at: number }          // kept 320 ms, memory only
export interface RecolouredAnnotation { id: string; previous: AnnotationColor; at: number }   // kept 320 ms

// ── Drag out (W9) ────────────────────────────────────────────────────────────────────────
export const QUOTE_MIME = 'application/x-lexipdf-quote';
export interface QuotePayload { documentId: string; page: number; rects: NormalizedRect[]; quote: string; annotationId?: string }

// ── Scrub preview (R13) ──────────────────────────────────────────────────────────────────
export const SCRUB_RENDER_PRIORITY = 110;
export interface ScrubPreview { request(page: number, band: { top: number; height: number }): Promise<ImageBitmap | undefined>; clear(): void }
