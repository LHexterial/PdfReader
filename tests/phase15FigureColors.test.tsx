// @vitest-environment jsdom

import { act, cleanup, render, waitFor } from '@testing-library/react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { figureColorRegions } from '../src/core/pdf/pageFigures';
import type { PageFigureDrawings } from '../src/core/pdf/pageFigures';

const drawings = vi.hoisted(() => ({ value: undefined as unknown }));
vi.mock('../src/core/pdf/paragraphCache', () => ({
  loadPageDrawings: vi.fn(async () => drawings.value),
  loadPageLayout: vi.fn(async () => ({ paragraphs: [] })),
}));

const { loadPageLayout } = await import('../src/core/pdf/paragraphCache');
const { FigureColorLayer, PAINT_EVENT, copyFigureRegions, regionPixels } = await import('../src/components/viewer/FigureColorLayer');

const rect = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

function figures(partial: Partial<PageFigureDrawings>): PageFigureDrawings {
  return { images: [], forms: [], shapes: [], ...partial };
}

/** A canvas whose 2D context records drawImage calls. */
function fakeCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

let draws: unknown[][];

beforeEach(() => {
  draws = [];
  const context = {
    clearRect: vi.fn(), save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), rect: vi.fn(), roundRect: vi.fn(),
    clip: vi.fn(), stroke: vi.fn(), drawImage: (...args: unknown[]) => draws.push(args),
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context as never);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Phase 15 figure colors on night paper', () => {
  it('keeps photos, not backgrounds, header logos or glyph images', () => {
    const regions = figureColorRegions(figures({
      images: [
        rect(0.1, 0.3, 0.35, 0.2), rect(0.455, 0.3, 0.35, 0.2), // two halves of one figure, merged
        rect(0, 0, 1, 1), // a page background
        rect(0.1, 0.01, 0.1, 0.03), // a header logo
        rect(0.5, 0.6, 0.01, 0.01), // a glyph drawn as an image
      ],
    }));
    expect(regions).toHaveLength(1);
    expect(regions[0].x).toBeCloseTo(0.1);
    expect(regions[0].x + regions[0].width).toBeCloseTo(0.805);
  });

  it('adds vector charts only when asked', () => {
    const chart = figures({ shapes: Array.from({ length: 6 }, (_, index) => ({ rect: rect(0.2 + index * 0.02, 0.5, 0.02, 0.15), weight: 1 })) });
    expect(figureColorRegions(chart)).toEqual([]);
    expect(figureColorRegions(chart, [], true)).toHaveLength(1);
  });

  it('maps regions to canvas pixels for each rotation', () => {
    expect(regionPixels(rect(0.1, 0.2, 0.3, 0.4), 0, 1000, 2000)).toEqual({ left: 100, top: 400, width: 300, height: 800 });
    // Rotated a quarter turn clockwise, the region's top edge becomes its right edge.
    expect(regionPixels(rect(0.1, 0.2, 0.3, 0.4), 90, 2000, 1000)).toEqual({ left: 800, top: 100, width: 800, height: 300 });
  });

  it('copies only the regions, sized like the page canvas', () => {
    const source = fakeCanvas(800, 1000);
    const target = fakeCanvas(0, 0);
    expect(copyFigureRegions(source, target, [rect(0.1, 0.1, 0.5, 0.2), rect(0.1, 0.5, 0.0001, 0.2)], 0)).toBe(1);
    expect(target.width).toBe(800);
    expect(target.height).toBe(1000);
    expect(draws).toEqual([[source, 80, 100, 400, 200, 80, 100, 400, 200]]);
  });

  it('copies again after each paint without drawing the page', async () => {
    drawings.value = figures({ images: [rect(0.2, 0.3, 0.4, 0.3)] });
    const source = fakeCanvas(600, 800);
    const signal = new EventTarget();
    const view = render(<FigureColorLayer doc={{} as PDFDocumentProxy} docInstance={1} number={3} rotation={0}
      mode="images" signal={signal} source={() => source} />);
    const layer = view.container.querySelector('canvas')!;
    await waitFor(() => {
      expect(layer).not.toHaveAttribute('hidden');
      expect(draws).toHaveLength(1);
    });
    act(() => { signal.dispatchEvent(new Event(PAINT_EVENT)); });
    expect(draws).toHaveLength(2);
    expect(layer.width).toBe(600);
  });

  it('stays hidden on pages without photos', async () => {
    drawings.value = figures({});
    const view = render(<FigureColorLayer doc={{} as PDFDocumentProxy} docInstance={1} number={1} rotation={0}
      mode="images" signal={new EventTarget()} source={() => fakeCanvas(10, 10)} />);
    await act(async () => { await Promise.resolve(); });
    expect(view.container.querySelector('canvas')).toHaveAttribute('hidden');
    expect(draws).toHaveLength(0);
  });
});

it.each([false, true])('leaves merged raster scan strips and edge-band decorations inverted (charts %s)', (charts) => {
  const strips = figures({
    images: Array.from({ length: 5 }, (_, index) => rect(0, index / 5, 1, 0.2)),
  });
  expect(figureColorRegions(strips, [], charts)).toEqual([]);
  const logos = figures({ images: [rect(0.1, 0.01, 0.2, 0.03), rect(0.1, 0.3, 0.1, 0.004)] });
  expect(figureColorRegions(logos, [], charts)).toEqual([]);
});

it('draws photos even if reading caption layout fails, drops stale regions and frees the canvas', async () => {
  vi.mocked(loadPageLayout).mockRejectedValueOnce(new Error('Text unavailable'));
  drawings.value = figures({ images: [rect(0.2, 0.3, 0.4, 0.3)] });
  const doc = {} as PDFDocumentProxy;
  const source = fakeCanvas(600, 800);
  const props = { doc, docInstance: 1, rotation: 0, mode: 'images-and-charts' as const, signal: new EventTarget(), source: () => source };
  const view = render(<FigureColorLayer {...props} number={1} />);
  const canvas = view.container.querySelector('canvas')!;
  await waitFor(() => expect(draws).toHaveLength(1));
  drawings.value = figures({});
  view.rerender(<FigureColorLayer {...props} number={2} />);
  expect(canvas).toHaveAttribute('hidden');
  act(() => { props.signal.dispatchEvent(new Event(PAINT_EVENT)); });
  expect(draws).toHaveLength(1);
  drawings.value = figures({ images: [rect(0.2, 0.3, 0.4, 0.3)] });
  view.rerender(<FigureColorLayer {...props} number={3} />);
  await waitFor(() => expect(canvas.width).toBe(600));
  view.unmount();
  expect([canvas.width, canvas.height]).toEqual([0, 0]);
});
