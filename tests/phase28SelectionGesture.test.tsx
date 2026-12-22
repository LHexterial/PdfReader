// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import * as pageText from '../src/core/pdf/pageText';
import * as layouts from '../src/core/pdf/paragraphCache';
import { registerTextLayer } from '../src/components/viewer/textSelectionManager';
import { runCommand } from '../src/core/commands/catalogue';
import { SelectionUnitLabel } from '../src/components/translation/SelectionUnitLabel';
import type { SelectionPayload } from '../src/types';

const text = 'First line. Second part.';
const rect = { x: 0, y: 0, width: 1, height: 1 };
const model = { pageNumber: 1, paragraphs: [{ index: 0, text, rect, tokens: [],
  sentences: [{ start: 0, end: 11 }, { start: 12, end: 24 }] }] };
const layout = { paragraphs: [], visualLines: [{ text, rect, baseline: 1, fontHeight: 1, noise: false, mathLike: false }] };
const ctx = { documentId: 'doc', locale: 'en' };
const selection = () => window.getSelection()!;
let unregister: () => void;
let layer: HTMLElement;
let run: HTMLElement;
const click = (detail: number) => fireEvent.mouseDown(run, { button: 0, detail, clientX: 160, clientY: 10 });

beforeEach(() => {
  vi.spyOn(pageText, 'peekPageText').mockReturnValue(model);
  vi.spyOn(pageText, 'loadPageText').mockResolvedValue(model);
  vi.spyOn(layouts, 'peekPageLayout').mockReturnValue(layout);
  vi.spyOn(layouts, 'loadPageLayout').mockResolvedValue(layout);
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => [new DOMRect(150, 0, 40, 20)] });
  layer = document.createElement('div');
  layer.className = 'textLayer';
  run = layer.appendChild(document.createElement('span'));
  run.textContent = text;
  run.getBoundingClientRect = layer.getBoundingClientRect = () => new DOMRect(0, 0, 240, 20);
  document.body.append(layer);
  const end = layer.appendChild(document.createElement('div'));
  unregister = registerTextLayer(layer, end, {
    doc: { numPages: 2 } as PDFDocumentProxy, docInstance: 1, page: 1, documentId: 'doc', paneId: 'pane',
  });
});
afterEach(() => {
  Reflect.deleteProperty(Range.prototype, 'getClientRects');
  unregister();
  selection().removeAllRanges();
  layer.remove();
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('leaves clicks 1 and 2 alone and selects a sentence then a paragraph for 3, 4 and 5', () => {
  expect(click(1)).toBe(true);
  expect(click(2)).toBe(true);
  expect(pageText.peekPageText).not.toHaveBeenCalled();
  // The second click only fetches the page, so a first triple click already finds it.
  expect(pageText.loadPageText).toHaveBeenCalledOnce();
  expect(click(3)).toBe(false);
  expect(selection().toString()).toBe('Second part.');
  render(<SelectionUnitLabel selection={{ pageNumber: 1 } as SelectionPayload} />);
  expect(screen.getByText('Sentence')).toBeVisible();
  for (const n of [4, 5]) {
    expect(click(n)).toBe(false);
    expect(selection().toString()).toBe(text);
  }
});

it('does not consume cold, unmappable, coarse or panning clicks', () => {
  vi.mocked(pageText.peekPageText).mockReturnValueOnce(undefined);
  expect(click(3)).toBe(true);
  expect(pageText.loadPageText).toHaveBeenCalledOnce();
  run.textContent = 'Second';
  expect(click(3)).toBe(true);
  run.textContent = text;
  layer.classList.add('reader-scroll');
  layer.dataset.pan = 'grab';
  expect(click(3)).toBe(true);
  delete layer.dataset.pan;
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  expect(click(3)).toBe(true);
  expect(selection().isCollapsed).toBe(true);
});

it('shrinks back to the clicked sentence and word without moving to the paragraph start', async () => {
  click(3);
  for (const [name, expected] of [['grow_selection', text], ['shrink_selection', 'Second part.'],
    ['shrink_selection', 'Second'], ['grow_selection', 'Second part.']]) {
    await runCommand(name, undefined, ctx);
    expect(selection().toString()).toBe(expected);
  }
});

it('resolves offsets, points and whitespace-normalized quotes, scoped by document', async () => {
  expect(await runCommand('sentence_at', { page: 1, offset: 13 }, ctx)).toMatchObject({ start: 12, end: 24 });
  expect(await runCommand('paragraph_at', { page: 1, point: { x: .8, y: .5 } }, ctx)).toMatchObject({ start: 0, end: 24 });
  expect(await runCommand('span_for_quote', { page: 1, quote: 'line.\n Second' }, ctx)).toEqual([
    { x: .25, y: 0, width: .5, height: 1 },
  ]);
  expect(await runCommand('sentence_at', { page: 1, offset: 2 }, { ...ctx, documentId: 'other' })).toBeUndefined();
});

it('grows a native caret or word and rejects a command from the other pane', async () => {
  const range = document.createRange();
  range.setStart(run.firstChild!, 14);
  range.collapse(true);
  selection().addRange(range);
  await runCommand('grow_selection', undefined, { ...ctx, paneId: 'other' });
  expect(selection().isCollapsed).toBe(true);
  await runCommand('grow_selection', undefined, ctx);
  expect(selection().toString()).toBe('Second part.');
  const word = document.createRange();
  word.setStart(run.firstChild!, 12);
  word.setEnd(run.firstChild!, 18);
  selection().removeAllRanges();
  selection().addRange(word);
  await runCommand('grow_selection', undefined, ctx);
  expect(selection().toString()).toBe('Second part.');
});

it('leaves touch-generated mouse events alone on a hybrid device', () => {
  fireEvent.pointerDown(run, { pointerType: 'touch' });
  expect(click(3)).toBe(true);
  fireEvent.pointerDown(run, { pointerType: 'mouse' });
  expect(click(3)).toBe(false);
});

it('does not overwrite a new selection while waiting for a page', async () => {
  click(3);
  const pending = runCommand('grow_selection', undefined, ctx);
  selection().removeAllRanges();
  await pending;
  expect(selection().rangeCount).toBe(0);
});

it('rejects aborted, out-of-range and missing quotes without fabricating rectangles', async () => {
  const args = { page: 1, quote: 'Second part.' };
  expect(await runCommand('span_for_quote', args, ctx)).toEqual([{ x: .5, y: 0, width: .5, height: 1 }]);
  expect(await runCommand('span_for_quote', args, { ...ctx, signal: AbortSignal.abort() })).toBeUndefined();
  expect(await runCommand('span_for_quote', { ...args, page: 0 }, ctx)).toBeUndefined();
  expect(await runCommand('span_for_quote', { ...args, quote: 'Second part?' }, ctx)).toBeUndefined();
});
