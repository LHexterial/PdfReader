import { expect, it, vi } from 'vitest';
import { figureRegion } from '../src/core/pdf/pageFigures';
import { PeekBitmapCache, renderPeek } from '../src/core/pdf/peekRender';
import { paperLayout } from './fixtures/paperLayout';

it('chooses only adjacent drawings in the caption column and correct direction', () => {
  const paragraphs = paperLayout[1].paragraphs;
  const top = paragraphs.find(p => p.text.startsWith('Figure 1:'))!.rect.y;
  const box = { x: .09, y: top - .15, width: .37, height: .13 };
  const drawings = { images: [box, { ...box, x: .56 }], forms: [], shapes: [] };
  expect(figureRegion(drawings, paragraphs, { kind: 'figure', top })).toEqual(box);
  expect(figureRegion(drawings, paragraphs, { kind: 'algorithm', top })).toEqual(box);
  expect(figureRegion(drawings, paragraphs, { kind: 'table', top })).toBeUndefined();
  drawings.images.shift();
  expect(figureRegion(drawings, paragraphs, { kind: 'figure', top })).toBeUndefined();
  drawings.images.push({ ...box, y: top + .04 });
  expect(figureRegion(drawings, paragraphs, { kind: 'table', top })?.y).toBe(top + .04);
});

it('crops a cached bitmap horizontally', async () => {
  const drawImage = vi.fn();
  const canvas = { getContext: () => ({ fillRect() {}, drawImage }) } as unknown as HTMLCanvasElement;
  vi.stubGlobal('document', { createElement: () => canvas });
  try {
    const cache = new PeekBitmapCache();
    cache.set('1:1:200:false', 1, { canvas, width: 200, height: 300 });
    const doc = { getPage: async () => ({ getViewport: () => ({ width: 200, height: 300 }) }) };
    await renderPeek(doc as never, { pageNumber: 1, top: .1, height: .2, left: .25, width: .4 },
      200, new AbortController().signal, { docInstance: 1, cache });
    expect(drawImage).toHaveBeenCalledWith(canvas, 50, 30, 80, 60, 0, 0, 80, 60);
  } finally { vi.unstubAllGlobals(); }
});
