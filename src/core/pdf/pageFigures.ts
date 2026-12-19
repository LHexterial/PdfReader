import type { FigureRegion } from '../phase24Contracts';
import type { PDFPageProxy } from 'pdfjs-dist';
import type { NormalizedRect } from '../../types';
import { renderedAnnotationMode } from './render';

/** Operator codes from PDF.js, kept local so extraction needs no runtime import from the renderer. */
export const FIGURE_PROBE_OPS = {
  setGState: 9, save: 10, restore: 11, transform: 12,
  stroke: 20, closeStroke: 21, fill: 22, eoFill: 23,
  fillStroke: 24, eoFillStroke: 25, closeFillStroke: 26, closeEOFillStroke: 27,
  endPath: 28, clip: 29, eoClip: 30,
  setStrokeColorN: 53, setFillColorN: 55, setStrokeRGBColor: 58, setFillRGBColor: 59, shadingFill: 62,
  paintFormXObjectBegin: 74, paintFormXObjectEnd: 75, beginGroup: 76, endGroup: 77,
  beginAnnotation: 80, endAnnotation: 81,
  paintImageMaskXObject: 83, paintImageMaskXObjectGroup: 84,
  paintImageXObject: 85, paintInlineImageXObject: 86, paintInlineImageXObjectGroup: 87,
  paintImageXObjectRepeat: 88, paintImageMaskXObjectRepeat: 89,
  constructPath: 91, setStrokeTransparent: 92, setFillTransparent: 93,
} as const;

export interface FormDrawing { rect: NormalizedRect; paintCount: number }
export interface ShapeDrawing { rect: NormalizedRect; weight: number }
export interface PageFigureDrawings {
  images: NormalizedRect[];
  forms: FormDrawing[];
  shapes: ShapeDrawing[];
}

type RenderParameters = Parameters<PDFPageProxy['render']>[0];
type OperatorList = Parameters<NonNullable<RenderParameters['operationsFilter']>>[1];
type Viewport = Pick<RenderParameters['viewport'], 'width' | 'height' | 'transform'>;
type Box = [left: number, top: number, right: number, bottom: number];

interface GraphicsState {
  ctm: ArrayLike<number>;
  clip: Box;
  fillWhite: boolean;
  strokeTransparent: boolean;
  fillAlpha: number;
  strokeAlpha: number;
}

const OPS = FIGURE_PROBE_OPS;
const EMPTY_CLIP: Box = [Infinity, Infinity, -Infinity, -Infinity];
const UNIT_BOX: Box = [0, 0, 1, 1];
const BACKGROUND_AREA = 0.8;
const MERGE_GAP = 0.015;
const GRID_START = 320;
const GRID_SIZE = 32;

const emptyDrawings = (): PageFigureDrawings => ({ images: [], forms: [], shapes: [] });
const area = (rect: NormalizedRect) => rect.width * rect.height;
const boxArea = (box: Box) => (box[2] - box[0]) * (box[3] - box[1]);
const finiteBox = (box: ArrayLike<number> | null | undefined): box is ArrayLike<number> => box?.length === 4
  && Number.isFinite(box[0]) && Number.isFinite(box[1]) && Number.isFinite(box[2]) && Number.isFinite(box[3]);

function multiply(a: ArrayLike<number>, b: ArrayLike<number>) {
  return [
    a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

function transformedClip(box: ArrayLike<number>, ctm: ArrayLike<number>, clip: Box): Box | undefined {
  const x0 = box[0], y0 = box[1], x1 = box[2], y1 = box[3];
  const ax0 = ctm[0] * x0, ax1 = ctm[0] * x1;
  const cy0 = ctm[2] * y0, cy1 = ctm[2] * y1;
  const bx0 = ctm[1] * x0, bx1 = ctm[1] * x1;
  const dy0 = ctm[3] * y0, dy1 = ctm[3] * y1;
  const left = Math.max(clip[0], Math.min(ax0, ax1) + Math.min(cy0, cy1) + ctm[4]);
  const top = Math.max(clip[1], Math.min(bx0, bx1) + Math.min(dy0, dy1) + ctm[5]);
  const right = Math.min(clip[2], Math.max(ax0, ax1) + Math.max(cy0, cy1) + ctm[4]);
  const bottom = Math.min(clip[3], Math.max(bx0, bx1) + Math.max(dy0, dy1) + ctm[5]);
  // A stroked horizontal or vertical path can have a zero-width or zero-height minMax.
  if (left <= right && top <= bottom) return [left, top, right, bottom];
}

function positiveBox(box: Box | undefined): box is Box {
  return !!box && box[0] < box[2] && box[1] < box[3];
}

function expandBox(target: Box, box: Box) {
  target[0] = Math.min(target[0], box[0]);
  target[1] = Math.min(target[1], box[1]);
  target[2] = Math.max(target[2], box[2]);
  target[3] = Math.max(target[3], box[3]);
}

interface PaintBounds { box: Box; weight: number }

function drawingBuckets(width: number, height: number) {
  const entries: PaintBounds[] = [];
  let grid: Array<PaintBounds | undefined> | undefined;
  const cellX = GRID_SIZE / (2 * width);
  const cellY = GRID_SIZE / (2 * height);
  return {
    entries,
    add(box: Box) {
      // Keep ordinary pages exact. Dense pages add at most one bucket per cell beyond the first 320 paints.
      if (entries.length >= GRID_START) {
        grid ??= new Array<PaintBounds | undefined>(GRID_SIZE ** 2);
        const x = Math.min(GRID_SIZE - 1, Math.floor((box[0] + box[2]) * cellX));
        const y = Math.min(GRID_SIZE - 1, Math.floor((box[1] + box[3]) * cellY));
        const index = y * GRID_SIZE + x;
        const entry = grid[index];
        if (entry) {
          expandBox(entry.box, box);
          entry.weight++;
          return;
        }
        const bucket = { box: [...box] as Box, weight: 1 };
        grid[index] = bucket;
        entries.push(bucket);
      } else entries.push({ box: [...box], weight: 1 });
    },
  };
}

function nearWhite(color: unknown) {
  if (typeof color !== 'string') return false;
  if (color[0] === '#' && color.length === 7) {
    const rgb = Number.parseInt(color.slice(1), 16);
    return (rgb >> 16) >= 250 && ((rgb >> 8) & 255) >= 250 && (rgb & 255) >= 250;
  }
  if (color.toLowerCase() === '#fff') return true;
  const rgb = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(color);
  return !!rgb && +rgb[1] >= 250 && +rgb[2] >= 250 && +rgb[3] >= 250;
}

/** Walks the display operator list in unrotated viewport space using only its geometric operands. */
export function extractPageDrawingsFromOperatorList(
  { fnArray, argsArray }: { fnArray: readonly number[]; argsArray: Readonly<OperatorList['argsArray']> },
  { width, height, transform }: Viewport,
): PageFigureDrawings {
  if (!(width > 0 && height > 0) || transform?.length !== 6) return emptyDrawings();
  let state: GraphicsState = {
    ctm: [...transform], clip: [0, 0, width, height],
    fillWhite: false, strokeTransparent: false, fillAlpha: 1, strokeAlpha: 1,
  };
  const stack: GraphicsState[] = [];
  const groupIsSmaskStack: boolean[] = [];
  const formStack: Array<{ box?: Box; paintCount: number }> = [];
  let annotationDepth = 0;
  let smaskDepth = 0;
  let pendingClip = false;
  const forms: FormDrawing[] = [];
  const shapes = drawingBuckets(width, height);
  const images = drawingBuckets(width, height);
  const backgroundArea = width * height * BACKGROUND_AREA;
  const normalize = ([x0, y0, x1, y1]: Box): NormalizedRect => ({
    x: x0 / width, y: y0 / height, width: (x1 - x0) / width, height: (y1 - y0) / height,
  });
  const save = () => { stack.push({ ...state }); };
  const restore = () => {
    state = stack.pop() ?? state;
    pendingClip = false;
  };
  const clipTo = (bbox: ArrayLike<number>, ctm = state.ctm) => {
    const box = transformedClip(bbox, ctm, state.clip);
    state.clip = positiveBox(box) ? box : EMPTY_CLIP;
  };
  const recordFormPaint = (box: Box, count: number) => {
    const form = formStack.at(-1);
    if (!form) return;
    if (form.box) expandBox(form.box, box);
    else form.box = [...box];
    form.paintCount += count;
  };
  const recordShape = (box: Box) => {
    if (boxArea(box) >= backgroundArea) return;
    shapes.add(box);
    recordFormPaint(box, 1);
  };
  const recordImage = (ctm = state.ctm) => {
    const box = transformedClip(UNIT_BOX, ctm, state.clip);
    if (!positiveBox(box)) return;
    images.add(box);
    recordFormPaint(box, 1);
  };
  const fillVisible = () => !state.fillWhite && state.fillAlpha > 0.01;
  const strokeVisible = () => !state.strokeTransparent && state.strokeAlpha > 0.01;

  for (let i = 0; i < fnArray.length; i++) {
    const op = fnArray[i];
    if (op === OPS.beginAnnotation) {
      annotationDepth++;
      continue;
    }
    if (op === OPS.endAnnotation) {
      annotationDepth = Math.max(0, annotationDepth - 1);
      continue;
    }
    if (annotationDepth) continue;

    const args = argsArray[i];
    if (op === OPS.beginGroup) {
      const group = args?.[0];
      const isSmask = Boolean(group?.smask);
      groupIsSmaskStack.push(isSmask);
      save();
      if (isSmask) smaskDepth++;
      else if (!smaskDepth && finiteBox(group?.bbox)) {
        clipTo(group.bbox, group.matrix ? multiply(state.ctm, group.matrix) : state.ctm);
      }
      continue;
    }
    if (op === OPS.endGroup) {
      if (groupIsSmaskStack.pop()) smaskDepth--;
      restore();
      continue;
    }
    if (smaskDepth) continue;

    switch (op) {
      case OPS.save:
        save();
        break;
      case OPS.restore:
        restore();
        break;
      case OPS.transform:
        if (args?.length === 6) state.ctm = multiply(state.ctm, args);
        break;
      case OPS.paintFormXObjectBegin:
        save();
        if (args?.[0]) state.ctm = multiply(state.ctm, args[0]);
        if (finiteBox(args?.[1])) clipTo(args[1]);
        formStack.push({ paintCount: 0 });
        break;
      case OPS.paintFormXObjectEnd: {
        const form = formStack.pop();
        restore();
        if (form?.box) {
          forms.push({ rect: normalize(form.box), paintCount: form.paintCount });
          recordFormPaint(form.box, form.paintCount);
        }
        break;
      }
      case OPS.setFillRGBColor:
        state.fillWhite = nearWhite(args?.[0]);
        break;
      case OPS.setFillColorN:
        state.fillWhite = false;
        break;
      case OPS.setFillTransparent:
        state.fillWhite = true;
        break;
      case OPS.setStrokeColorN:
      case OPS.setStrokeRGBColor:
        state.strokeTransparent = false;
        break;
      case OPS.setStrokeTransparent:
        state.strokeTransparent = true;
        break;
      case OPS.setGState:
        for (const [key, value] of args?.[0] ?? []) {
          if (key === 'ca') state.fillAlpha = value;
          else if (key === 'CA') state.strokeAlpha = value;
        }
        break;
      case OPS.clip:
      case OPS.eoClip:
        pendingClip = true;
        break;
      case OPS.constructPath: {
        const wasClip = pendingClip;
        pendingClip = false;
        const paint = args?.[0];
        const bounds = args?.[2];
        if (!finiteBox(bounds)) break;
        const box = transformedClip(bounds, state.ctm, state.clip);
        if (wasClip) state.clip = positiveBox(box) ? box : EMPTY_CLIP;
        if (!box || paint < OPS.stroke || paint > OPS.closeEOFillStroke) break;
        const hasStroke = paint <= OPS.closeStroke || paint >= OPS.fillStroke;
        const hasFill = paint >= OPS.fill;
        if ((hasStroke && strokeVisible()) || (hasFill && fillVisible() && positiveBox(box))) recordShape(box);
        break;
      }
      case OPS.shadingFill:
        if (state.fillAlpha > 0.01 && positiveBox(state.clip)) recordShape(state.clip);
        break;
      case OPS.paintImageMaskXObject:
        if (fillVisible()) recordImage();
        break;
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
        recordImage();
        break;
      case OPS.paintImageXObjectRepeat:
      case OPS.paintImageMaskXObjectRepeat: {
        const mask = op === OPS.paintImageMaskXObjectRepeat;
        if (!args || (mask && !fillVisible())) break;
        // PDF.js includes two skew terms in the mask repeat variant.
        const scaleX = args[1];
        const skewX = mask ? args[2] : 0;
        const skewY = mask ? args[3] : 0;
        const scaleY = args[mask ? 4 : 2];
        const positions = args[mask ? 5 : 3];
        if (!positions) break;
        for (let j = 0; j + 1 < positions.length; j += 2) {
          recordImage(multiply(state.ctm, [scaleX, skewX, skewY, scaleY, positions[j], positions[j + 1]]));
        }
        break;
      }
      case OPS.paintImageMaskXObjectGroup:
      case OPS.paintInlineImageXObjectGroup: {
        const mask = op === OPS.paintImageMaskXObjectGroup;
        if (mask && !fillVisible()) break;
        for (const entry of args?.[mask ? 0 : 1] ?? []) {
          if (entry?.transform?.length === 6) recordImage(multiply(state.ctm, entry.transform));
        }
        break;
      }
    }
  }

  return {
    images: images.entries.map(({ box }) => normalize(box)),
    forms,
    shapes: shapes.entries.map(({ box, weight }) => ({ rect: normalize(box), weight })),
  };
}

const pageDrawingsCache = new WeakMap<PDFPageProxy, PageFigureDrawings>();

/**
 * Reuses the display render's cached operator list and skips every page operator on a 1×1 scratch surface.
 * Passing `canvasContext` (when available) bypasses the renderer worker so probes never contend with page paints.
 */
export async function extractPageDrawings(page: PDFPageProxy): Promise<PageFigureDrawings> {
  const cached = pageDrawingsCache.get(page);
  if (cached) return cached;
  try {
    if (typeof document === 'undefined' || typeof page.render !== 'function') return emptyDrawings();
    const viewport = page.getViewport({ scale: 1, rotation: 0 });
    if (!(viewport.width > 0 && viewport.height > 0) || viewport.transform?.length !== 6) return emptyDrawings();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    let canvasContext: CanvasRenderingContext2D | null = null;
    try {
      canvasContext = canvas.getContext('2d');
    } catch { /* Headless environments without Canvas2D fall back to `canvas`. */ }
    let captured: OperatorList | undefined;
    const task = page.render({
      canvas,
      ...(canvasContext ? { canvasContext } : {}),
      viewport,
      annotationMode: renderedAnnotationMode(page),
      operationsFilter: (_index, operatorList) => {
        captured = operatorList;
        return false;
      },
    });
    await task.promise;
    const drawings = captured ? extractPageDrawingsFromOperatorList(captured, viewport) : emptyDrawings();
    if (captured) pageDrawingsCache.set(page, drawings);
    return drawings;
  } catch {
    return emptyDrawings();
  }
}

export function isCaptionParagraph(text: string): boolean {
  if (/^\s*(?:[图圖表]|算法)\s*(?:[\d０-９]+|[〇零一二三四五六七八九十百千两]+)/u.test(text)) return true;
  const prefix = /^\s*(?:fig(?:ure)?|table|tab|tbl|chart|diagram|scheme|algorithm|listing)(?:\.\s*|\s+)/i.exec(text);
  if (!prefix) return false;
  return /^(?:\d+[a-zA-Z]?|[IVXLCDM]+|[A-Z]\.?\d+)(?=$|[\s.:;)–—-])/u.test(text.slice(prefix[0].length));
}

function near(a: NormalizedRect, b: NormalizedRect, gap: number) {
  return a.x <= b.x + b.width + gap && b.x <= a.x + a.width + gap
    && a.y <= b.y + b.height + gap && b.y <= a.y + a.height + gap;
}

function union(a: NormalizedRect, b: NormalizedRect): NormalizedRect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}

function mergeNearby<T extends { rect: NormalizedRect }>(items: readonly T[], gap: number, merge: (a: T, b: T) => T) {
  const merged: T[] = [];
  for (let item of items) {
    for (let i = 0; i < merged.length;) {
      if (near(item.rect, merged[i].rect, gap)) {
        item = merge(item, merged[i]);
        merged[i] = merged[merged.length - 1];
        merged.pop();
        i = 0;
      } else i++;
    }
    merged.push(item);
  }
  return merged;
}

const edgeBand = (rect: NormalizedRect, height: number) =>
  rect.height < height && (rect.y + rect.height <= 0.09 || rect.y >= 0.91);
const thin = (rect: NormalizedRect) => rect.width < 0.008 || rect.height < 0.008;
const fullPageFrame = (rect: NormalizedRect) => rect.width >= 0.92 && rect.height >= 0.78;
const mergeRects = (rects: NormalizedRect[]) => mergeNearby(
  rects.map((rect) => ({ rect })), MERGE_GAP, (a, b) => ({ rect: union(a.rect, b.rect) }),
).map(({ rect }) => rect);

export function detectPageFigures(
  drawings: PageFigureDrawings,
  paragraphs: readonly { text: string; rect: NormalizedRect }[] = [],
): NormalizedRect[] {
  const captions = paragraphs.filter(({ text }) => isCaptionParagraph(text));
  const adjacentCaption = (rect: NormalizedRect) => captions.some(({ rect: caption }) => {
    const gap = Math.max(rect.y - (caption.y + caption.height), caption.y - (rect.y + rect.height));
    const overlap = Math.min(caption.x + caption.width, rect.x + rect.width) - Math.max(caption.x, rect.x);
    return gap >= 0 && gap <= 0.06 && overlap >= 0.25 * Math.min(caption.width, rect.width);
  });
  const largeOnTextlessPage = (rect: NormalizedRect) => !paragraphs.length && area(rect) >= 0.55;

  const images = mergeRects(drawings.images.filter((rect) => area(rect) < BACKGROUND_AREA
    && (rect.width >= 0.04 || rect.height >= 0.04)));
  const shapes = drawings.shapes
    .filter(({ rect }) => area(rect) < BACKGROUND_AREA && !edgeBand(rect, 0.03))
    .map(({ rect, weight }) => ({ rect, weight, hasBody: !thin(rect) }));
  const clusters = mergeNearby(shapes, 0.018, (a, b) => ({
    rect: union(a.rect, b.rect), weight: a.weight + b.weight,
    hasBody: a.hasBody || b.hasBody,
  }));
  const vectors = clusters.filter(({ rect, weight, hasBody }) => {
    if (area(rect) >= BACKGROUND_AREA || fullPageFrame(rect) || edgeBand(rect, 0.05)) return false;
    if (!hasBody && thin(rect)) return false;
    if (adjacentCaption(rect)) return rect.width >= 0.06 && rect.height >= 0.04 && weight >= 2;
    return rect.width >= 0.12 && rect.height >= 0.07 && weight >= 4 && !largeOnTextlessPage(rect);
  }).map(({ rect }) => rect);
  const forms = drawings.forms.filter(({ rect, paintCount }) => {
    if (area(rect) >= BACKGROUND_AREA || fullPageFrame(rect) || edgeBand(rect, 0.05)) return false;
    if (adjacentCaption(rect)) return rect.width >= 0.06 && rect.height >= 0.04 && paintCount >= 1;
    return rect.width >= 0.10 && rect.height >= 0.06 && paintCount >= 3 && !largeOnTextlessPage(rect);
  }).map(({ rect }) => rect);

  return mergeRects([...images, ...forms, ...vectors])
    .filter((rect) => area(rect) < BACKGROUND_AREA)
    .sort((a, b) => a.y - b.y || a.x - b.x);
}

/**
 * Phase 15 · regions that keep their colors on night paper: raster images by default, plus charts (vector
 * figures and forms, as detectPageFigures finds them) when asked. Background images, header logos and tiny
 * glyph images are left to the night filter.
 */
export function figureColorRegions(
  drawings: PageFigureDrawings,
  paragraphs: readonly { text: string; rect: NormalizedRect }[] = [],
  includeCharts = false,
): NormalizedRect[] {
  const images = mergeRects(drawings.images.filter((rect) => area(rect) < BACKGROUND_AREA
    && rect.width >= 0.04 && rect.height >= 0.03 && !edgeBand(rect, 0.06)));
  if (!includeCharts) return images.filter((rect) => area(rect) < BACKGROUND_AREA);
  const charts = detectPageFigures({ ...drawings, images: [] }, paragraphs);
  return mergeRects([...images, ...charts])
    .filter((rect) => area(rect) < BACKGROUND_AREA && !edgeBand(rect, 0.06) && !thin(rect));
}

/** Only called for a visible tile, after the caller has loaded its drawings. */
export const figureRegion: FigureRegion = (drawings, paragraphs, entry) => {
  const caption = paragraphs.filter(p => isCaptionParagraph(p.text))
    .sort((a, b) => Math.abs(a.rect.y - entry.top) - Math.abs(b.rect.y - entry.top))[0]?.rect;
  if (!caption || Math.abs(caption.y - entry.top) > caption.height) return;
  let best: NormalizedRect | undefined;
  let nearest = Infinity;
  for (const rect of detectPageFigures(drawings, paragraphs)) {
    const gap = entry.kind === 'table' ? rect.y - (caption.y + caption.height) : entry.top - (rect.y + rect.height);
    const overlap = Math.min(caption.x + caption.width, rect.x + rect.width) - Math.max(caption.x, rect.x);
    if (gap >= 0 && gap <= 0.06 && gap < nearest && overlap >= 0.25 * Math.min(caption.width, rect.width)) {
      best = rect;
      nearest = gap;
    }
  }
  return best;
};
