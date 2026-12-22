// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GlossLayer } from '../src/components/viewer/GlossLayer';
import { getDatabase } from '../src/core/storage/db';
import { getGlossExposureSnapshot, resetGlossExposureForTests } from '../src/store/glossExposure';
import { useVocabActions, VocabProvider } from '../src/store/useVocabStore';
import type { VocabEntry } from '../src/types';

import type { PDFDocumentProxy } from 'pdfjs-dist';
import * as cache from '../src/core/pdf/paragraphCache';
import { PdfPage } from '../src/components/viewer/PdfPage';
import pageRenderCache from '../src/core/pdf/pageRenderCache';
import { ReaderContext } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import { initialState } from '../src/store/readerState';
import { announceKnown, registerTermPeekHandler, setDocumentTerms, setKnownSource, setTierSource,
  subscribeSavedGlossSeen } from '../src/store/wordMarkSources';
import { setMotionPreference } from '../src/utils/motion';

const entries: VocabEntry[] = [
  {
    id: 'v-entropy', word: 'Entropy', normalized: 'entropy', summaryZh: '熵；系统中无序程度的量度',
    documentId: 'doc-1', pageNumber: 2, createdAt: 1, updatedAt: 1,
    rects: [
      { x: 0.125, y: 0.25, width: 0.1875, height: 0.03125 },
      { x: 0.0625, y: 0.3125, width: 0.125, height: 0.03125 },
    ],
  },
  {
    id: 'v-inertia', word: 'inertia', normalized: 'inertia', summaryZh: '惯性',
    documentId: 'doc-1', pageNumber: 2, createdAt: 2, updatedAt: 2,
    rects: [{ x: 0.625, y: 0.75, width: 0.125, height: 0.0625 }],
  },
];

beforeEach(async () => {
  localStorage.setItem('lexipdf-inline-gloss', 'true');
  resetGlossExposureForTests({
    entropy: { count: 6, lastCountedDay: '2026-01-01' },
    inertia: { count: 12, lastCountedDay: '2026-01-01' },
  });
  const db = await getDatabase();
  await db.clear('vocab');
  for (const entry of entries) await db.put('vocab', entry, entry.id);
});

afterEach(() => {
  cleanup();
  resetGlossExposureForTests();
  localStorage.removeItem('lexipdf-inline-gloss');
});

describe.each([false, true])('v0.12 saved spots with fading=%s', (fading) => {
  it.each([0, 90, 180, 270])('pins markup at %i°', async (rotation) => {
    let actions!: ReturnType<typeof useVocabActions>;
    function Probe() {
      actions = useVocabActions();
      return null;
    }

    const { container } = render(<VocabProvider>
      <Probe />
      <GlossLayer documentId="doc-1" pageNumber={2} rotation={rotation} fading={fading} />
    </VocabProvider>);
    await waitFor(() => expect(actions.getSnapshot().ready).toBe(true));
    act(() => actions.focus('v-entropy'));
    expect(container.innerHTML).toMatchSnapshot();
  });
});

vi.mock('pdfjs-dist', () => ({
  TextLayer: class {
    constructor(private options: { container: HTMLElement }) {}
    async render() {
      this.options.container.innerHTML = '<span>Entropy </span><span>drives </span><span>FFT.</span>';
    }
    cancel() {}
  },
}));

describe('ready page marks', () => {
  const tier = { level: 'cet4' as const, above: (word: string) => word === 'drive', meaning: () => '推动' };
  const terms = [{ id: 't', tokens: ['FFT'], term: 'FFT', caseSensitive: true }];
  const draw = vi.fn(() => ({ promise: Promise.resolve(), cancel() {} }));
  const doc = { numPages: 1, getPage: async () => ({
    rotate: 0, render: draw, streamTextContent: () => new ReadableStream(), getAnnotations: async () => [],
    getViewport: () => ({ width: 400, height: 600, scale: 1, rotation: 0, userUnit: 1 }),
  }) } as unknown as PDFDocumentProxy;
  const event = { lemma: 'drive', documentId: 'paper', pageNumber: 1, rects: entries[1].rects };
  let actions: ReturnType<typeof useVocabActions>;
  function Probe() {
    actions = useVocabActions();
    return null;
  }
  function tree(describeGlosses = true, fading = false) {
    const state = initialState();
    const value = { state: { ...state, preferences: { ...state.preferences, locale: 'en', vocabulary: { describeGlosses } } } };
    return <ReaderContext.Provider value={value as unknown as ReaderStoreValue}><VocabProvider>
      <Probe />
      <PdfPage doc={doc} docInstance={1} documentId="paper" number={1} geometry={{ width: 400, height: 600, rotation: 0 }}
        scale={1} rotation={0} dpr={1} isVisible active paneScrollKey="page" fadingGloss={fading}
        getRenderPriority={() => 0} t={key => key} activeMatch={null} onMatchReady={() => {}} />
    </VocabProvider></ReaderContext.Provider>;
  }
  beforeEach(() => {
    draw.mockClear();
    resetGlossExposureForTests({});
    vi.spyOn(cache, 'readerIdle').mockResolvedValue();
    vi.spyOn(cache, 'loadPageLayout').mockResolvedValue({ paragraphs: [
      { pageNumber: 1, index: 0, text: 'Entropy drives FFT.', rect: entries[0].rects![0] },
    ] });
    vi.stubGlobal('createImageBitmap', async () => ({ close() {} }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage() {} } as unknown as CanvasRenderingContext2D);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 600));
    Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => [new DOMRect(40, 60, 80, 30)] });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Reflect.deleteProperty(Range.prototype, 'getClientRects');
    cache.clearParagraphCache();
    pageRenderCache.clearAll();
    setMotionPreference('system');
    setTierSource(undefined);
    setDocumentTerms('paper', []);
    setKnownSource(new Set());
    registerTermPeekHandler();
  });

  it('does no work with G off and changes sources without re-extraction or canvas draws', async () => {
    localStorage.setItem('lexipdf-inline-gloss', 'false');
    const view = render(tree());
    await waitFor(() => expect(draw).toHaveBeenCalledOnce());
    expect(cache.loadPageLayout).not.toHaveBeenCalled();
    expect(document.querySelector('.gloss-layer')).toBeNull();
    act(() => actions.setInlineGloss(true));
    await waitFor(() => expect(document.querySelector('.gloss-chip')).toBeTruthy());
    act(() => setTierSource(tier));
    await waitFor(() => expect(document.querySelector('.gloss-suggest')?.textContent).toBe('推动'));
    act(() => setDocumentTerms('paper', terms));
    await waitFor(() => expect(document.querySelector('[data-terms="on"] .term-mark[data-term-id="t"]')).toBeTruthy());
    expect(document.querySelector('.word-mark[data-kind="suggest"]')?.getAttribute('data-state')).toBe('entering');
    const [saved, suggestion] = document.querySelectorAll('.textLayer span');
    expect(saved.getAttribute('aria-description')).toBe('gloss: ' + entries[0].summaryZh);
    expect(suggestion.getAttribute('aria-description')).toBe('suggested gloss: 推动');
    view.rerender(tree(false));
    expect(document.querySelector('[aria-description]')).toBeNull();
    act(() => actions.setInlineGloss(false));
    expect(document.querySelector('.term-mark')).toBeNull();
    expect(cache.loadPageLayout).toHaveBeenCalledOnce();
    expect(draw).toHaveBeenCalledOnce();
  });

  it('opens the term at 350 ms and finishes the known sequence on animationend', async () => {
    const handler = { open: vi.fn(), close: vi.fn() };
    registerTermPeekHandler(handler);
    setTierSource(tier);
    setDocumentTerms('paper', terms);
    render(tree());
    const term = await waitFor(() => {
      const el = document.querySelector('.term-mark');
      expect(el).toBeTruthy();
      return el!;
    });
    vi.useFakeTimers();
    fireEvent.pointerEnter(term);
    vi.advanceTimersByTime(349);
    expect(handler.open).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(handler.open).toHaveBeenCalledWith('t', 'paper', expect.any(DOMRect), 'pointer');
    fireEvent.pointerLeave(term);
    expect(handler.close).toHaveBeenCalledOnce();
    act(() => announceKnown(event));
    expect(document.querySelector('.word-mark[data-state="known"]')).toBeTruthy();
    const tick = document.querySelector('.known-tick')!;
    fireEvent.animationEnd(tick.querySelector('path')!);
    expect(document.querySelector('.known-tick')).toBeTruthy();
    fireEvent.animationEnd(tick);
    expect(document.querySelector('.known-tick,.gloss-suggest,.word-mark')).toBeNull();
  });

  it('keeps the exit across a source update and allows the suggestion again after undo', async () => {
    setTierSource(tier);
    render(tree());
    await waitFor(() => expect(document.querySelector('.gloss-suggest')).toBeTruthy());
    await act(async () => {
      announceKnown(event);
      setKnownSource(new Set(['drive', 'entropy']));
    });
    expect(document.querySelector('[data-gloss-hidden]')).toBeTruthy();
    fireEvent.animationEnd(document.querySelector('.word-mark[data-state="known"]')!);
    expect(document.querySelector('.known-tick,.gloss-suggest')).toBeNull();
    await act(async () => setKnownSource(new Set()));
    expect(document.querySelector('.gloss-suggest')).toBeTruthy();
    expect(cache.loadPageLayout).toHaveBeenCalledOnce();
  });

  it('removes known suggestions immediately under reduced motion', async () => {
    setMotionPreference('reduced');
    setTierSource(tier);
    render(tree());
    await waitFor(() => expect(document.querySelector('.gloss-suggest')).toBeTruthy());
    act(() => announceKnown(event));
    expect(document.querySelector('.known-tick,.gloss-suggest,.word-mark')).toBeNull();
  });

  it.each([false, true])('emits a sentence after a continuous dwell with fading=%s', async fading => {
    let report!: (ratio: number) => void;
    vi.stubGlobal('IntersectionObserver', class {
      constructor(private callback: (records: unknown[]) => void) {}
      observe(target: Element) { report = ratio => this.callback([{ target, isIntersecting: true, intersectionRatio: ratio }]); }
      disconnect() {}
    });
    const seen = vi.fn();
    const unsubscribe = subscribeSavedGlossSeen(seen);
    try {
      render(tree(true, fading));
      await waitFor(() => expect(report).toBeDefined());
      vi.useFakeTimers();
      report(1);
      vi.advanceTimersByTime(1499);
      report(.5);
      vi.advanceTimersByTime(1);
      expect(seen).not.toHaveBeenCalled();
      report(1);
      act(() => vi.advanceTimersByTime(1500));
      expect(seen).toHaveBeenCalledWith({ documentId: 'paper', pageNumber: 1, normalized: 'entropy',
        sentence: 'Entropy drives FFT.', wordStart: 0, wordLength: 7, rects: [{ x: .1, y: .1, width: .2, height: .05 }] });
      expect(getGlossExposureSnapshot().entropy?.count ?? 0).toBe(fading ? 1 : 0);
    } finally { unsubscribe(); }
  });
});
