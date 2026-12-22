import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { DestinationTarget } from './outline';
import pageRenderCache from './pageRenderCache';
import { MAX_CANVAS_PIXELS } from './render';
import pdfRenderScheduler from './renderScheduler';
import type { PdfRenderScheduler } from './renderScheduler';
import { normalizeRotation } from './zoom';

/** A horizontal band of a page, in normalized page height (0 = top). Full page width by default. */
export interface PeekCrop {
  left?: number;
  width?: number;
  pageNumber: number;
  top: number;
  height: number;
}

/** How far above the destination the preview window starts, so the target line is not glued to the card's edge. */
export const PEEK_LEAD = 0.08;
/** Room kept under a figure caption when the preview ends at it (about two caption lines). */
export const CAPTION_TAIL = 0.04;
/** A same-page target in the bottom quarter is treated as a footnote and shown as a strip. */
export const FOOTNOTE_ZONE = 0.75;
/** Letter paper, for when the page's own proportions are unknown. */
const DEFAULT_PAGE_RATIO = 11 / 8.5;
/** Previews may use an eighth of the canvas pixel limit, so they never compete with visible pages. */
export const PEEK_MAX_PIXELS = MAX_CANVAS_PIXELS / 8;
/** Lower than any visible or nearby page (their priorities are 0–10). */
export const PEEK_RENDER_PRIORITY = 100;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function isFootnoteTarget(target: DestinationTarget, sourcePage: number | undefined) {
  return sourcePage === target.pageNumber && target.top !== undefined && target.top >= FOOTNOTE_ZONE;
}

/**
 * The page band a peek card shows. `aspect` is the card's width / height and `pageRatio` the page's height / width.
 * With a known `top` the band starts PEEK_LEAD above it, pulled back inside the page near either edge; without one
 * it shows the top of the page. A same-page footnote target shows only the strip from the note to the page bottom.
 */
export function peekCrop(
  target: DestinationTarget, aspect: number,
  options: { pageRatio?: number; sourcePage?: number; captionBelow?: boolean } = {},
): PeekCrop {
  const pageRatio = options.pageRatio && Number.isFinite(options.pageRatio) && options.pageRatio > 0
    ? options.pageRatio : DEFAULT_PAGE_RATIO;
  const { pageNumber, top } = target;
  if (top !== undefined && !options.captionBelow && isFootnoteTarget(target, options.sourcePage)) {
    const start = clamp(top - 0.015, 0, 1);
    return { pageNumber, top: start, height: Math.max(0.02, 1 - start) };
  }
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1.5;
  const height = clamp(1 / (safeAspect * pageRatio), 0.02, 1);
  if (top === undefined) return { pageNumber, top: 0, height };
  // Figure captions sit under the figure, so the window ends just below the caption and shows the figure above it.
  const start = options.captionBelow ? top + CAPTION_TAIL - height : top - PEEK_LEAD;
  return { pageNumber, top: clamp(start, 0, 1 - height), height };
}

/** Spec name for peekCrop, with the card's aspect ratio as the second argument. */
export function peekCropFor(
  target: DestinationTarget, aspect: number, options?: { pageRatio?: number; sourcePage?: number; captionBelow?: boolean },
) {
  return peekCrop(target, aspect, options);
}

/**
 * Maps a target on the unrotated page into the page as displayed with its own /Rotate (the peek ignores the
 * view rotation). Quarter turns swap the axes, so the vertical position comes from the target's `left`.
 */
export function displayTarget(target: DestinationTarget, pageRotate: number): DestinationTarget {
  const { pageNumber, top, left } = target;
  switch (normalizeRotation(pageRotate)) {
    case 90: return left === undefined ? { pageNumber } : { pageNumber, top: left, ...(top !== undefined && { left: 1 - top }) };
    case 180: return {
      pageNumber, ...(top !== undefined && { top: 1 - top }), ...(left !== undefined && { left: 1 - left }),
    };
    case 270: return left === undefined ? { pageNumber } : { pageNumber, top: 1 - left, ...(top !== undefined && { left: top }) };
    default: return target;
  }
}

interface PeekPage {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

interface PeekEntry extends PeekPage {
  docInstance: number;
  bytes: number;
}

/**
 * A small LRU of whole-page preview renders, kept apart from PageRenderCache so previews can never evict the
 * bitmaps of pages the reader is looking at.
 */
export class PeekBitmapCache {
  private readonly entries = new Map<string, PeekEntry>();
  private bytes = 0;

  constructor(readonly maxEntries = 8, readonly maxBytes = 48 * 1024 * 1024) {}

  get size() { return this.entries.size; }

  get(key: string): PeekPage | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry;
  }

  set(key: string, docInstance: number, page: PeekPage) {
    const existing = this.entries.get(key);
    if (existing) this.remove(key, existing, existing.canvas !== page.canvas);
    const bytes = page.width * page.height * 4;
    if (bytes > this.maxBytes || this.maxEntries < 1) return;
    this.entries.set(key, { ...page, docInstance, bytes });
    this.bytes += bytes;
    for (const [id, entry] of this.entries) {
      if (this.entries.size <= this.maxEntries && this.bytes <= this.maxBytes) break;
      this.remove(id, entry);
    }
  }

  clearDocument(docInstance: number) {
    for (const [id, entry] of this.entries) if (entry.docInstance === docInstance) this.remove(id, entry);
  }

  clear() {
    for (const [id, entry] of this.entries) this.remove(id, entry);
  }

  private remove(id: string, entry: PeekEntry, release = true) {
    this.entries.delete(id);
    this.bytes -= entry.bytes;
    if (release) entry.canvas.width = entry.canvas.height = 0;
  }
}

export const peekBitmapCache = new PeekBitmapCache();
pageRenderCache.onDocumentCleared((docInstance) => {
  if (docInstance === undefined) peekBitmapCache.clear();
  else peekBitmapCache.clearDocument(docInstance);
});

export interface PeekRenderOptions {
  docInstance: number;
  dpr?: number;
  suppressMarkupAnnotations?: boolean;
  /** View rotation on top of the page's own /Rotate. Peeks show pages upright; scrub previews match the pane. */
  rotation?: number;
  /** Scheduler priority; lower runs first. */
  priority?: number;
  maxPixels?: number;
  cache?: PeekBitmapCache;
  scheduler?: Pick<PdfRenderScheduler, 'schedule'>;
}

function abortError() {
  const error = new Error('Peek render cancelled');
  error.name = 'AbortException';
  return error;
}

function draw(target: HTMLCanvasElement, source: CanvasImageSource, sx: number, sy: number, sw: number, sh: number) {
  try {
    const context = target.getContext('2d', { alpha: false });
    if (!context) return;
    // Page bitmaps are several times larger than a preview, and one big step leaves broken letters: Firefox has no better
    // filter to ask for, and WebKit's isn't enough. So the bitmap is halved until one last step remains.
    context.imageSmoothingQuality = 'high';
    while (sw > target.width * 2 && sh > target.height * 2) {
      const half = document.createElement('canvas');
      half.width = Math.ceil(sw / 2);
      half.height = Math.ceil(sh / 2);
      half.getContext('2d', { alpha: false })?.drawImage(source, sx, sy, sw, sh, 0, 0, half.width, half.height);
      [source, sx, sy, sw, sh] = [half, 0, 0, half.width, half.height];
    }
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, target.width, target.height);
    context.drawImage(source, sx, sy, sw, sh, 0, 0, target.width, target.height);
  } catch {
    // An unreadable source leaves the paper-coloured card in place.
  }
}

/**
 * The whole target page at `cssWidth` (× dpr, within `maxPixels`), shown upright with its own /Rotate.
 * A cached page bitmap at any scale is reused first; otherwise the page renders once at the lowest scheduler
 * priority. Either way the result is kept only in the peek LRU.
 */
export async function renderPeekPage(
  doc: PDFDocumentProxy, pageNumber: number, cssWidth: number, signal: AbortSignal, options: PeekRenderOptions,
): Promise<PeekPage> {
  if (!(cssWidth > 0)) throw new Error('Peek width must be positive');
  const {
    docInstance, suppressMarkupAnnotations = false, rotation = 0, priority = PEEK_RENDER_PRIORITY, maxPixels = PEEK_MAX_PIXELS,
  } = options;
  const cache = options.cache ?? peekBitmapCache;
  const dpr = Math.max(1, Math.min(options.dpr ?? (typeof devicePixelRatio === 'number' ? devicePixelRatio : 1), 3));
  if (signal.aborted) throw abortError();
  const page = await doc.getPage(pageNumber);
  if (signal.aborted) throw abortError();
  const pageRotation = normalizeRotation(page.rotate + rotation);
  const base = page.getViewport({ scale: 1, rotation: pageRotation });
  if (!(base.width > 0 && base.height > 0)) throw new Error('Peek page has no size');
  const density = Math.min(dpr, Math.sqrt(maxPixels / (cssWidth * cssWidth * (base.height / base.width))));
  const width = Math.max(1, Math.round(cssWidth * density));
  const height = Math.max(1, Math.round(width * base.height / base.width));
  const key = `${docInstance}:${pageNumber}:${width}:${suppressMarkupAnnotations}${rotation ? `:${rotation}` : ''}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const visible = pageRenderCache.peekBitmap(docInstance, pageNumber, rotation);
  if (visible && visible.width >= width * 0.75 && visible.suppressMarkupAnnotations === suppressMarkupAnnotations) {
    draw(canvas, visible.bitmap, 0, 0, visible.width, visible.height);
    const result = { canvas, width, height };
    cache.set(key, docInstance, result);
    return result;
  }

  const scheduler = options.scheduler ?? pdfRenderScheduler;
  const job = scheduler.schedule({
    getPriority: () => priority,
    async run(jobSignal) {
      const viewport = page.getViewport({ scale: width / base.width, rotation: pageRotation });
      canvas.getContext('2d', { alpha: false });
      const task = page.render({
        canvas, viewport, background: '#ffffff',
        transform: [width / viewport.width, 0, 0, height / viewport.height, 0, 0],
        // PDF.js AnnotationMode.ENABLE_FORMS hides markup annotations, matching the page itself.
        ...(suppressMarkupAnnotations ? { annotationMode: 2 } : {}),
      });
      const cancel = () => task.cancel();
      jobSignal.addEventListener('abort', cancel, { once: true });
      try {
        await task.promise;
      } finally {
        jobSignal.removeEventListener('abort', cancel);
      }
    },
  });
  const onAbort = () => job.cancel();
  signal.addEventListener('abort', onAbort, { once: true });
  try {
    await job.promise;
  } catch (error) {
    canvas.width = canvas.height = 0;
    throw error;
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
  if (signal.aborted) {
    canvas.width = canvas.height = 0;
    throw abortError();
  }
  const result = { canvas, width, height };
  cache.set(key, docInstance, result);
  return result;
}

/** The cropped band of the target page as its own canvas, `cssWidth` CSS pixels wide. */
export async function renderPeek(
  doc: PDFDocumentProxy, crop: PeekCrop, cssWidth: number, signal: AbortSignal, options: PeekRenderOptions,
): Promise<HTMLCanvasElement> {
  const source = await renderPeekPage(doc, crop.pageNumber, cssWidth, signal, options);
  const sy = Math.round(crop.top * source.height);
  const sh = Math.max(1, Math.min(source.height - sy, Math.round(crop.height * source.height)));
  const canvas = document.createElement('canvas');
  const sx = Math.round((crop.left ?? 0) * source.width);
  canvas.width = Math.max(1, Math.min(source.width - sx, Math.round((crop.width ?? 1) * source.width)));
  canvas.height = sh;
  draw(canvas, source.canvas, sx, sy, canvas.width, sh);
  return canvas;
}
