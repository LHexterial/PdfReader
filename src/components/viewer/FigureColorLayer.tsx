import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import { loadPageDrawings, loadPageLayout } from '../../core/pdf/paragraphCache';
import { figureColorRegions } from '../../core/pdf/pageFigures';
import type { KeepFigureColors, NormalizedRect } from '../../types';

/**
 * Phase 15 · on night paper, copies the page's photos (and, if asked, charts) out of the inverted page canvas onto
 * an unfiltered canvas above it, so they keep their colors. Pixels are copied after each paint; the page itself is
 * never drawn again.
 */

/** Tells the layer that the page canvas has new pixels. */
export type PaintSignal = EventTarget;
export const PAINT_EVENT = 'paint';

/** Corner radius and edge width in CSS pixels. */
const RADIUS = 2;
const EDGE = 1;

export function regionPixels(rect: NormalizedRect, rotation: number, width: number, height: number) {
  const { x, y, width: w, height: h } = denormalizeRect(rect, rotation);
  // Whole pixels that cover the region; the epsilon keeps float noise (1200.0000000000002) from adding a row.
  const left = Math.max(0, Math.floor(x * width + 1e-6));
  const top = Math.max(0, Math.floor(y * height + 1e-6));
  const right = Math.min(width, Math.ceil((x + w) * width - 1e-6));
  const bottom = Math.min(height, Math.ceil((y + h) * height - 1e-6));
  return { left, top, width: right - left, height: bottom - top };
}

/** Copies the regions from `source` onto `target`, sized like the source. Returns how many regions were drawn. */
export function copyFigureRegions(source: HTMLCanvasElement, target: HTMLCanvasElement, regions: readonly NormalizedRect[],
  rotation: number, edge?: string) {
  const { width, height } = source;
  if (target.width !== width) target.width = width;
  if (target.height !== height) target.height = height;
  const context = target.getContext('2d');
  if (!context) return 0;
  context.clearRect(0, 0, width, height);
  if (!width || !height) return 0;
  const density = width / (source.clientWidth || width);
  let drawn = 0;
  for (const rect of regions) {
    const box = regionPixels(rect, rotation, width, height);
    if (box.width < 2 || box.height < 2) continue;
    context.save();
    context.beginPath();
    if (typeof context.roundRect === 'function') context.roundRect(box.left, box.top, box.width, box.height, RADIUS * density);
    else context.rect(box.left, box.top, box.width, box.height);
    context.clip();
    context.drawImage(source, box.left, box.top, box.width, box.height, box.left, box.top, box.width, box.height);
    if (edge) {
      context.strokeStyle = edge;
      context.lineWidth = EDGE * density * 2;
      context.stroke();
    }
    context.restore();
    drawn++;
  }
  return drawn;
}

export const FigureColorLayer = memo(function FigureColorLayer({ doc, docInstance, number, rotation, mode, signal, source }: {
  doc: PDFDocumentProxy;
  docInstance: number;
  number: number;
  /** Page rotation plus view rotation. */
  rotation: number;
  mode: Exclude<KeepFigureColors, 'off'>;
  signal: PaintSignal;
  /** The canvas currently on show. */
  source: () => HTMLCanvasElement | undefined;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [loaded, setLoaded] = useState<{
    doc: PDFDocumentProxy; docInstance: number; number: number; mode: KeepFigureColors; regions: NormalizedRect[];
  }>();
  const regions = loaded?.doc === doc && loaded.docInstance === docInstance && loaded.number === number && loaded.mode === mode
    ? loaded.regions : undefined;

  useEffect(() => {
    let live = true;
    const charts = mode === 'images-and-charts';
    void Promise.all([
      loadPageDrawings(doc, docInstance, number, { idle: true }),
      charts ? loadPageLayout(doc, docInstance, number, { idle: true }).catch(() => undefined) : undefined,
    ]).then(([drawings, layout]) => {
      if (live) setLoaded({ doc, docInstance, number, mode, regions: figureColorRegions(drawings, layout?.paragraphs, charts) });
    }, () => undefined);
    return () => {
      live = false;
    };
  }, [doc, docInstance, number, mode]);

  useLayoutEffect(() => {
    const target = canvas.current!;
    return () => {
      target.width = 0;
      target.height = 0;
    };
  }, []);

  useLayoutEffect(() => {
    const target = canvas.current!;
    const draw = () => {
      const from = source();
      if (!from || !regions?.length) {
        target.width = 0;
        target.height = 0;
        return;
      }
      const edge = getComputedStyle(target).getPropertyValue('--figure-edge').trim() || undefined;
      copyFigureRegions(from, target, regions, rotation, edge);
    };
    draw();
    signal.addEventListener(PAINT_EVENT, draw);
    return () => signal.removeEventListener(PAINT_EVENT, draw);
  }, [regions, rotation, signal, source]);

  return <canvas ref={canvas} className="pdf-figure-colors" aria-hidden="true" hidden={!regions?.length} />;
});
