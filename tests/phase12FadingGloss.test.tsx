// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { Profiler } from 'react';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GlossLayer, LONG_PRESS_MS, LONG_PRESS_SLOP_PX, PEEK_LINGER_MS } from '../src/components/viewer/GlossLayer';
import { getDatabase } from '../src/core/storage/db';
import {
  GLOSS_EXPOSURE_DWELL_MS, GLOSS_HIDDEN_AT, GLOSS_PEEK_OPACITY, glossOpacity, localDay,
} from '../src/core/vocab/glossExposure';
import type { GlossExposureMap } from '../src/core/vocab/glossExposure';
import { getGlossExposureSnapshot, noteGlossLookup, resetGlossExposureForTests } from '../src/store/glossExposure';
import { useVocabActions, VocabProvider } from '../src/store/useVocabStore';
import type { VocabEntry } from '../src/types';

/** A controllable IntersectionObserver: tests decide when chips enter or leave the viewport. */
class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = [];
  readonly observed = new Set<Element>();
  constructor(private readonly callback: IntersectionObserverCallback) {
    FakeIntersectionObserver.instances.push(this);
  }
  observe(element: Element) { this.observed.add(element); }
  unobserve(element: Element) { this.observed.delete(element); }
  disconnect() { this.observed.clear(); }
  takeRecords() { return []; }
  fire(ratio: number) {
    const records = [...this.observed].map((target) => ({
      target, isIntersecting: ratio > 0, intersectionRatio: ratio,
    }) as unknown as IntersectionObserverEntry);
    if (records.length) this.callback(records, this as unknown as IntersectionObserver);
  }
}

/** Every live observer reports its chips at `ratio` of their area in view. */
function view(ratio: number) {
  act(() => {
    for (const observer of FakeIntersectionObserver.instances) observer.fire(ratio);
  });
}

const PAGE = { width: 600, height: 800 };
// The word sits at (60–180, 80–120) in page pixels.
const WORD = { x: 0.1, y: 0.1, width: 0.2, height: 0.05 };
const onWord = { clientX: 120, clientY: 100 };
const offWord = { clientX: 400, clientY: 600 };

const entry: VocabEntry = {
  id: 'v-entropy', word: 'entropy', normalized: 'entropy', summaryZh: '熵；无序程度', documentId: 'doc-1',
  pageNumber: 1, rects: [WORD], createdAt: 1, updatedAt: 1,
};

const chip = () => document.querySelector<HTMLElement>('.gloss-chip');
const opacity = () => chip()!.style.getPropertyValue('--gloss-opacity');
const today = () => localDay();

async function renderGloss(fading: boolean, exposure: GlossExposureMap = {}) {
  resetGlossExposureForTests(exposure);
  const result = render(<VocabProvider>
    <div className="pdf-page" data-testid="page"><GlossLayer documentId="doc-1" pageNumber={1} rotation={0} fading={fading} /></div>
  </VocabProvider>);
  await waitFor(() => expect(chip()).toBeInTheDocument());
  return result.getByTestId('page');
}

beforeEach(async () => {
  FakeIntersectionObserver.instances = [];
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
  localStorage.clear();
  localStorage.setItem('lexipdf-inline-gloss', 'true');
  const db = await getDatabase();
  await db.clear('vocab');
  await db.put('vocab', entry, entry.id);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('pdf-page') ? new DOMRect(0, 0, PAGE.width, PAGE.height) : new DOMRect();
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  resetGlossExposureForTests();
});

describe('fading glosses in the page', () => {
  it('updates added, edited, and focused vocabulary only on the affected page', async () => {
    const second = { ...entry, id: 'v-inertia', word: 'inertia', normalized: 'inertia', summaryZh: '惯性', pageNumber: 2 };
    await (await getDatabase()).put('vocab', second, second.id);
    let actions!: ReturnType<typeof useVocabActions>;
    function Probe() {
      actions = useVocabActions();
      return null;
    }
    const renderSecond = vi.fn();
    const { getByTestId } = render(<VocabProvider>
      <Probe />
      <div data-testid="first"><GlossLayer documentId="doc-1" pageNumber={1} rotation={0} /></div>
      <div data-testid="second"><Profiler id="page-2" onRender={renderSecond}>
        <GlossLayer documentId="doc-1" pageNumber={2} rotation={0} />
      </Profiler></div>
    </VocabProvider>);
    const first = getByTestId('first');
    const secondPage = getByTestId('second');
    // Settle hydration and its passive effects before measuring updates caused by vocabulary edits.
    await act(async () => { await actions.load(); });
    expect(secondPage).toHaveTextContent('惯性');
    expect(renderSecond).toHaveBeenCalled();
    renderSecond.mockClear();

    await act(async () => {
      await actions.save({ documentId: 'doc-1', pageNumber: 1, word: 'energy', summaryZh: '能量', rects: [WORD] });
    });
    expect(first).toHaveTextContent('能量');
    const saved = actions.getSnapshot().entries.find(({ word }) => word === 'energy')!;
    await act(async () => { await actions.update(saved, { summaryZh: '能量和功' }); });
    expect(first).toHaveTextContent('能量和功');
    act(() => actions.focus(saved.id));
    const pulse = first.querySelector('.overlay-pulse');
    expect(pulse).toBeInTheDocument();
    act(() => actions.focus(saved.id));
    expect(pulse).not.toBeInTheDocument();
    expect(first.querySelector('.overlay-pulse')).toBeInTheDocument();
    expect(secondPage.querySelector('.overlay-pulse')).toBeNull();
    expect(renderSecond).not.toHaveBeenCalled();
  });

  it('leaves glosses at full strength and untracked while fading is off', async () => {
    await renderGloss(false, { entropy: { count: 8, lastCountedDay: '2026-01-01' } });
    expect(chip()).toHaveTextContent('熵；无序程度');
    expect(opacity()).toBe('');
    expect(chip()).not.toHaveAttribute('data-gloss-word');
    expect(FakeIntersectionObserver.instances.flatMap((observer) => [...observer.observed])).toHaveLength(0);
  });

  it('counts an exposure only after the chip stays fully in view for the dwell time, once a day', async () => {
    await renderGloss(true);
    expect(opacity()).toBe('1');
    expect(chip()).toHaveAttribute('data-gloss-word', 'entropy');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    // Scrolled past before the dwell completes: nothing counts. Partly in view: nothing starts.
    view(1);
    act(() => { vi.advanceTimersByTime(GLOSS_EXPOSURE_DWELL_MS - 100); });
    view(0);
    act(() => { vi.advanceTimersByTime(500); });
    view(0.5);
    act(() => { vi.advanceTimersByTime(GLOSS_EXPOSURE_DWELL_MS + 100); });
    expect(getGlossExposureSnapshot()).toEqual({});

    view(1);
    act(() => { vi.advanceTimersByTime(GLOSS_EXPOSURE_DWELL_MS); });
    expect(getGlossExposureSnapshot().entropy).toEqual({ count: 1, lastCountedDay: today() });
    expect(Number(opacity())).toBeCloseTo(glossOpacity({ count: 1, lastCountedDay: today() }));
    expect(Number(opacity())).toBeLessThan(1);

    // Seeing it again the same day changes nothing.
    view(0);
    view(1);
    act(() => { vi.advanceTimersByTime(GLOSS_EXPOSURE_DWELL_MS * 2); });
    expect(getGlossExposureSnapshot().entropy.count).toBe(1);
  });

  it('hides the gloss at 12 exposures and stops tracking it', async () => {
    await renderGloss(true, { entropy: { count: GLOSS_HIDDEN_AT, lastCountedDay: '2026-01-01' } });
    expect(opacity()).toBe('0');
    expect(chip()).toHaveAttribute('data-gloss-hidden', 'true');
    expect(chip()).toHaveAttribute('aria-hidden', 'true');
    expect(chip()).not.toHaveAttribute('data-gloss-word');
  });

  it('peeks a hidden gloss under a resting mouse, and a click on the word keeps the peek', async () => {
    const page = await renderGloss(true, { entropy: { count: GLOSS_HIDDEN_AT, lastCountedDay: '2026-01-01' } });
    fireEvent.pointerMove(page, { pointerType: 'mouse', ...offWord });
    expect(opacity()).toBe('0');
    fireEvent.pointerMove(page, { pointerType: 'mouse', ...onWord });
    expect(opacity()).toBe(String(GLOSS_PEEK_OPACITY));
    expect(chip()).not.toHaveAttribute('aria-hidden');

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fireEvent.pointerDown(page, { pointerType: 'mouse', button: 0, ...onWord });
    fireEvent.pointerUp(page, { pointerType: 'mouse', button: 0, ...onWord });
    act(() => { vi.advanceTimersByTime(PEEK_LINGER_MS + LONG_PRESS_MS + 100); });
    expect(opacity()).toBe(String(GLOSS_PEEK_OPACITY));

    fireEvent.pointerMove(page, { pointerType: 'mouse', ...offWord });
    expect(opacity()).toBe('0');
    fireEvent.pointerMove(page, { pointerType: 'mouse', ...onWord });
    fireEvent.pointerLeave(page, { pointerType: 'mouse' });
    expect(opacity()).toBe('0');
  });

  it('peeks after a touch long press, lingers briefly, and treats a finger that moves as a scroll', async () => {
    const page = await renderGloss(true, { entropy: { count: GLOSS_HIDDEN_AT, lastCountedDay: '2026-01-01' } });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    fireEvent.pointerDown(page, { pointerType: 'touch', pointerId: 1, ...onWord });
    act(() => { vi.advanceTimersByTime(LONG_PRESS_MS - 50); });
    expect(opacity()).toBe('0');
    act(() => { vi.advanceTimersByTime(50); });
    expect(opacity()).toBe(String(GLOSS_PEEK_OPACITY));
    fireEvent.pointerUp(page, { pointerType: 'touch', pointerId: 1, ...onWord });
    act(() => { vi.advanceTimersByTime(PEEK_LINGER_MS - 50); });
    expect(opacity()).toBe(String(GLOSS_PEEK_OPACITY));
    act(() => { vi.advanceTimersByTime(50); });
    expect(opacity()).toBe('0');

    // A small wobble is still a press.
    fireEvent.pointerDown(page, { pointerType: 'touch', pointerId: 2, ...onWord });
    fireEvent.pointerMove(page, { pointerType: 'touch', pointerId: 2, clientX: onWord.clientX + 3, clientY: onWord.clientY + 3 });
    act(() => { vi.advanceTimersByTime(LONG_PRESS_MS); });
    expect(opacity()).toBe(String(GLOSS_PEEK_OPACITY));
    fireEvent.pointerUp(page, { pointerType: 'touch', pointerId: 2, ...onWord });
    act(() => { vi.advanceTimersByTime(PEEK_LINGER_MS); });

    // A finger that travels past the slop is scrolling the page: no peek, even when it stops over the word.
    fireEvent.pointerDown(page, { pointerType: 'touch', pointerId: 3, ...onWord });
    act(() => { vi.advanceTimersByTime(100); });
    fireEvent.pointerMove(page, {
      pointerType: 'touch', pointerId: 3, clientX: onWord.clientX, clientY: onWord.clientY + LONG_PRESS_SLOP_PX + 12,
    });
    act(() => { vi.advanceTimersByTime(LONG_PRESS_MS * 2); });
    expect(opacity()).toBe('0');
  });

  it('restores a faded gloss on lookup without fading it again from the same day’s sightings', async () => {
    await renderGloss(true, { entropy: { count: 6, lastCountedDay: '2026-01-01' } });
    expect(Number(opacity())).toBeCloseTo(glossOpacity({ count: 6, lastCountedDay: 'x' }));

    act(() => noteGlossLookup('Entropy'));
    expect(opacity()).toBe('1');
    expect(getGlossExposureSnapshot().entropy).toEqual({ count: 0, lastCountedDay: today() });

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    view(0);
    view(1);
    act(() => { vi.advanceTimersByTime(GLOSS_EXPOSURE_DWELL_MS * 2); });
    expect(getGlossExposureSnapshot().entropy.count).toBe(0);
    expect(opacity()).toBe('1');
  });
});
