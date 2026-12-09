import { memo, useMemo } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import { peekPageLayout } from '../../core/pdf/paragraphCache';
import type { NormalizedRect } from '../../types';
import { pageColumns } from './columnView';
import { rectStyle } from './overlayPosition';

/**
 * Phase 15 · faint text lines on blank paper until a page's first paint. Uses the page's real line positions when
 * its layout is already cached, otherwise a generic page shaped like its neighbour (one or two columns). Static on
 * purpose: no shimmer, so a page that is still drawing stays calm.
 */

interface SkeletonLine extends NormalizedRect {
  heading?: boolean;
}

const MAX_REAL_LINES = 90;

/** Line bars from cached layout lines: full line width, a third of the line height so they read as text. */
export function layoutSkeleton(lines: readonly { rect: NormalizedRect; noise: boolean }[], bodyHeight?: number) {
  const body = bodyHeight ?? medianHeight(lines.map(({ rect }) => rect.height));
  return lines.filter(({ noise }) => !noise).slice(0, MAX_REAL_LINES).map(({ rect }): SkeletonLine => {
    const heading = body > 0 && rect.height >= body * 1.3;
    const bar = Math.max(rect.height * (heading ? 0.5 : 0.36), 0.002);
    return { x: rect.x, width: rect.width, y: rect.y + (rect.height - bar) / 2, height: bar, heading };
  });
}

function medianHeight(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
}

const WIDTHS = [1, 0.97, 1, 0.94, 1, 0.99, 0.62];

/** A generic text page: a heading bar, then evenly pitched lines in one or two columns. */
export function genericSkeleton(columns: 1 | 2): SkeletonLine[] {
  const left = 0.12;
  const right = 0.88;
  const gap = 0.04;
  const width = columns === 2 ? (right - left - gap) / 2 : right - left;
  const lines: SkeletonLine[] = [{ x: left, y: 0.1, width: (right - left) * 0.6, height: 0.014, heading: true }];
  for (let column = 0; column < columns; column++) {
    const x = left + column * (width + gap);
    for (let row = 0, y = 0.15; y < 0.89; row++, y += 0.022) {
      lines.push({ x, y, width: width * WIDTHS[row % WIDTHS.length], height: 0.006 });
    }
  }
  return lines;
}

export const PageSkeleton = memo(function PageSkeleton({ doc, docInstance, number, rotation }: {
  doc: PDFDocumentProxy;
  docInstance: number;
  number: number;
  /** Page rotation plus view rotation. */
  rotation: number;
}) {
  const lines = useMemo(() => {
    const layout = peekPageLayout(doc, docInstance, number);
    if (layout?.visualLines?.length) return layoutSkeleton(layout.visualLines);
    const neighbour = peekPageLayout(doc, docInstance, number - 1) ?? peekPageLayout(doc, docInstance, number + 1);
    return genericSkeleton(pageColumns(neighbour) ? 2 : 1);
  }, [doc, docInstance, number]);
  return <div className="page-skeleton" aria-hidden="true">
    {lines.map((line, index) => <i key={index} data-heading={line.heading || undefined}
      style={rectStyle(denormalizeRect(line, rotation))} />)}
  </div>;
});
