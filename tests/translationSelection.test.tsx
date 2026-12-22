// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SelectionPopover } from '../src/components/translation/SelectionPopover';
import { TranslatePanel } from '../src/components/translation/TranslatePanel';
import { SettingsHost } from '../src/components/layout/SettingsHost';
import { translationStorage } from '../src/core/storage/db';
import { defaultTranslationSettings } from '../src/core/translation/settings';
import { TranslationProvider, useTranslationActions } from '../src/store/useTranslationStore';
import { decorateMatches, findMatches, indexText } from '../src/core/pdf/search';
import { positionPopover } from '../src/utils/positioning';
import { normalizeSelectionRect, readPdfSelection } from '../src/utils/selection';

const rect = (x: number, y: number, width: number, height: number) => new DOMRect(x, y, width, height);

afterEach(() => {
  window.getSelection()?.removeAllRanges();
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('viewport positioning', () => {
  const card = { width: 348, height: 160 };
  const viewport = { width: 500, height: 700 };

  it('centers horizontally and prefers the specified gap above the selection', () => {
    expect(positionPopover(rect(220, 300, 60, 20), card, viewport))
      .toMatchObject({ left: 76, top: 130, placement: 'above' });
  });

  it('flips below near the top and clamps against either horizontal edge', () => {
    expect(positionPopover(rect(0, 45, 20, 15), card, viewport))
      .toMatchObject({ left: 8, top: 70, placement: 'below' });
    expect(positionPopover(rect(490, 300, 10, 20), card, viewport).left).toBe(144);
  });

  it('bounds an oversized card within a small, offset visual viewport', () => {
    expect(positionPopover(rect(1000, -100, 20, 15), card, { left: 100, top: 70, width: 175, height: 100 }))
      .toMatchObject({ left: 108, top: 78, maxWidth: 159, maxHeight: 84 });
  });
});

describe('PDF DOM selection', () => {
  function fixture() {
    const renderTree = render(<main className="reader-scroll">
      <div className="pdf-page" data-page-number="3">
        <div className="textLayer" data-main-rotation="90">
          <span>Earlier context differs. An algo-</span><br /><span>rithm uses context.</span>
        </div>
      </div>
      <p>Outside the PDF.</p>
    </main>);
    const layer = renderTree.container.querySelector<HTMLElement>('.textLayer')!;
    vi.spyOn(layer.parentElement!, 'getBoundingClientRect').mockReturnValue(rect(100, 10, 400, 500));
    return layer;
  }

  function setBrowserSelection(start: Node, from: number, end: Node, to: number, rects: DOMRect[]) {
    const range = document.createRange();
    range.setStart(start, from);
    range.setEnd(end, to);
    Object.assign(range, { getClientRects: () => rects });
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    return selection;
  }

  it('cleans selected lines and captures the enclosing PDF sentence and normalized geometry', () => {
    const layer = fixture();
    const start = layer.children[0].firstChild!;
    const end = layer.children[2].firstChild!;
    const line1 = rect(200, 60, 40, 25);
    const line2 = rect(250, 60, 40, 25);
    setBrowserSelection(start, start.textContent!.indexOf('algo'), end, 5, [line1, line2, line2, rect(0, 0, 0, 0)]);
    expect(readPdfSelection()).toMatchObject({
      text: 'algo-\nrithm', cleanedText: 'algorithm', isSingleWord: true, pageNumber: 3,
      contextSentence: 'An algorithm uses context.', anchorRect: { left: 200, top: 60, width: 90, height: 25 },
      normalizedRects: [
        normalizeSelectionRect(line1, rect(100, 10, 400, 500), 90),
        normalizeSelectionRect(line2, rect(100, 10, 400, 500), 90),
      ],
    });
  });

  it.each([0, 90, 180, 270])('keeps one annotation per text fragment across a search hit at %i°', rotation => {
    const layer = fixture();
    layer.dataset.mainRotation = String(rotation);
    const [first, second] = layer.querySelectorAll('span');
    const str = 'While the linear transformations are the same';
    first.textContent = str;
    second.textContent = 'from layer to layer.';
    const hits = findMatches(indexText([{ str }]), 3, 'linear transformations');
    decorateMatches([first], [str], hits, hits[0].id);
    expect(first.querySelector('mark.active')).toHaveTextContent('linear transformations');

    // Chromium reports both the inline box and the taller text box for fully selected spans.
    const sideways = rotation % 180 !== 0;
    const box = (x: number, y: number, w: number, h: number) =>
      sideways ? rect(100 + y, x, h, w) : rect(x, y, w, h);
    const before = box(120, 60, 50, 28);
    const hit = box(170, 60, 100, 28);
    const after = box(270, 60, 55, 28);
    const next = box(170, 87, 100, 28);
    const boxes = [before, hit, box(170, 62, 100, 25), after, box(170, 89, 100, 25), next];
    setBrowserSelection(first.firstChild!, 0, second.firstChild!, second.textContent.length, boxes);
    expect(readPdfSelection()).toMatchObject({
      cleanedText: str + ' from layer to layer.',
      copyText: str + ' from layer to layer.',
      normalizedRects: [before, hit, after, next].map(r => normalizeSelectionRect(r, rect(100, 10, 400, 500), rotation)),
    });
  });

  it.each(['th', 'the'])('respects a partial or complete word inside a search highlight (%s)', ending => {
    const first = fixture().querySelector('span')!;
    const str = 'While the linear transformations are the same';
    first.textContent = str;
    const hits = findMatches(indexText([{ str }]), 3, 'the same');
    decorateMatches([first], [str], hits, hits[0].id);
    const end = first.querySelector('mark')!.firstChild!;
    setBrowserSelection(first.firstChild!, 0, end, ending.length, [rect(120, 60, 220, 28)]);
    const expected = 'While the linear transformations are ' + ending;
    expect(readPdfSelection()).toMatchObject({ text: expected, cleanedText: expected, copyText: expected });
  });

  it('rejects collapsed selections and ranges extending outside the PDF text layer', () => {
    const layer = fixture();
    const start = layer.children[0].firstChild!;
    const end = document.querySelector('p')!.firstChild!;
    expect(readPdfSelection(setBrowserSelection(start, 0, start, 0, []))).toBeUndefined();
    expect(readPdfSelection(setBrowserSelection(start, 0, end, 3, [rect(200, 60, 40, 25)]))).toBeUndefined();
  });

  it.each([
    [0, [.25, .2, .5, .4]],
    [90, [.2, .25, .4, .5]],
    [180, [.25, .4, .5, .4]],
    [270, [.4, .25, .4, .5]],
  ])('uses canonical page coordinates at %s°', (rotation, expected) => {
    const actual = normalizeSelectionRect(rect(30, 60, 50, 80), rect(5, 20, 100, 200), rotation);
    [actual.x, actual.y, actual.width, actual.height].forEach((value, i) => expect(value).toBeCloseTo(expected[i]));
  });

  it('clamps rectangles that extend beyond the page', () => {
    expect(normalizeSelectionRect(rect(-10, -10, 220, 220), rect(0, 0, 100, 100), 180))
      .toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  it('opens and dismisses the selection popover while keeping the unrelated viewer tree stable', async () => {
    await translationStorage.writeSettings({ ...defaultTranslationSettings, enableOnlineFallback: false });
    const requests = vi.fn();
    vi.stubGlobal('fetch', requests);
    const renderViewer = vi.fn();
    const pinned = vi.fn();
    function Viewer() {
      renderViewer();
      return <main className="reader-scroll"><div className="pdf-page" data-page-number="1">
        <div className="textLayer"><span>The architecture is robust.</span></div>
      </div></main>;
    }
    function SettingsButton() {
      const store = useTranslationActions();
      return <button type="button" onClick={store.openSettings}>Open settings</button>;
    }
    const result = render(<TranslationProvider>
      <Viewer /><TranslatePanel /><SettingsButton /><SettingsHost category={null} onCategory={() => {}} />
      <SelectionPopover documentId={1} layout="initial" onPin={pinned} />
    </TranslationProvider>);
    const layer = result.container.querySelector('.textLayer')!;
    const page = result.container.querySelector('.pdf-page')!;
    const reader = page.closest('.reader-scroll')!;
    reader.scrollTop = 50;
    const text = layer.querySelector('span')!.firstChild!;
    vi.spyOn(page, 'getBoundingClientRect').mockReturnValue(rect(100, 10, 400, 500));
    const select = () => {
      fireEvent.pointerDown(text.parentElement!);
      const selection = setBrowserSelection(text, 4, text, 16, [rect(200, 60, 60, 20)]);
      const readRects = vi.spyOn(selection.getRangeAt(0), 'getClientRects');
      fireEvent.scroll(page.closest('.reader-scroll')!);
      fireEvent.pointerUp(text.parentElement!);
      fireEvent.scroll(page.closest('.reader-scroll')!);
      expect(readRects).not.toHaveBeenCalled();
    };
    select();
    const popover = await screen.findByRole('region', { name: 'Selected text translation' });
    const summary = await within(popover).findByText('架构；建筑学');
    expect(summary).toBeVisible();
    expect(document.querySelector('.translation-context mark')).toHaveTextContent('architecture');
    expect(fireEvent.mouseDown(within(popover).getByRole('button', { name: 'Play English pronunciation' }))).toBe(false);
    fireEvent.pointerDown(summary);
    expect(fireEvent.mouseDown(summary)).toBe(true);
    const summaryText = summary.firstChild!;
    const selectedTranslation = setBrowserSelection(summaryText, 0, summaryText, 2, []);
    fireEvent.pointerUp(summary);
    fireEvent(document, new Event('selectionchange'));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 180)); });
    expect(selectedTranslation.toString()).toBe('架构');
    for (const scrollTop of [51, 81]) {
      reader.scrollTop = scrollTop;
      fireEvent.scroll(reader);
      expect(popover).toBeVisible();
    }
    reader.scrollTop = 82;
    fireEvent.scroll(reader);
    expect(popover).not.toBeInTheDocument();

    select();
    const reopened = await screen.findByRole('region', { name: 'Selected text translation' });
    fireEvent.pointerDown(await within(reopened).findByText('Definitions'));
    expect(reopened).toBeVisible();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(reopened).not.toBeInTheDocument();
    select();
    const pinnedPopover = await screen.findByRole('region', { name: 'Selected text translation' });
    fireEvent.click(within(pinnedPopover).getByRole('button', { name: 'Pin translation to inspector' }));
    expect(pinned).toHaveBeenCalledTimes(1);
    expect(pinnedPopover).not.toBeInTheDocument();
    const input = screen.getByRole('textbox', { name: 'Look up or translate' });
    fireEvent.change(input, { target: { value: 'heuristics' } });
    fireEvent.submit(input.closest('form')!);
    await screen.findByText('← heuristic');
    fireEvent.click(screen.getByRole('button', { name: /architecture/ }));
    await waitFor(() => expect(document.querySelector('.translation-context mark')).toHaveTextContent('architecture'));
    expect(renderViewer).toHaveBeenCalledTimes(1);
    expect(requests).not.toHaveBeenCalled();
  });

  it('opens settings and persists the auto-popup preference while leaving selection translation available', async () => {
    Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
      close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
    });
    await translationStorage.writeSettings({ ...defaultTranslationSettings, enableOnlineFallback: false });
    function Harness() {
      const store = useTranslationActions();
      return <>
        <button onClick={store.openSettings}>Open settings</button>
        <button onClick={() => store.select({
          text: 'ephemeral', cleanedText: 'ephemeral', isSingleWord: true, pageNumber: 1,
          contextSentence: 'The ephemeral signal vanished.', anchorRect: rect(20, 400, 80, 15), normalizedRects: [],
        })}>Simulate selection</button>
      </>;
    }
    render(<TranslationProvider><Harness /><TranslatePanel />
      <SelectionPopover documentId={1} layout="initial" onPin={() => {}} /><SettingsHost category={null} onCategory={() => {}} />
    </TranslationProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Open settings' }));
    const dialog = await screen.findByRole('dialog', { name: 'Translation settings' });
    const autoPopup = within(dialog).getByRole('checkbox', { name: /show popover/i });
    fireEvent.click(autoPopup);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save settings' }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(await translationStorage.readSettings()).toMatchObject({ autoPopupOnSelect: false });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Simulate selection' })));
    expect(await screen.findByRole('heading', { name: 'ephemeral' })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Selected text translation' })).not.toBeInTheDocument();
  });
});
