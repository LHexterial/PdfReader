// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { RollingDigits } from '../src/components/layout/RollingDigits';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { sha256 } from '../src/utils/sha256';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { abortActiveViewTransition, runViewTransition, setMotionPreference } from '../src/utils/motion';
import { DURATION, EASING } from '../src/utils/motionTokens';
import { preloadReaderWorkspace, settleReaderStorage } from './readerTestIsolation';
import { openSettings } from './shellHelpers';

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 1,
      getOutline: async () => null,
      getPage: async () => ({
        getViewport: () => ({ width: 612, height: 792, rotation: 0, viewBox: [0, 0, 612, 792] }),
        getTextContent: async () => ({ items: [] }),
        getAnnotations: async () => [],
      }),
    }),
    destroy: async () => undefined,
  }),
}));

vi.mock('../src/components/viewer/PdfViewer', () => ({
  PdfViewer: () => <main className="reader-scroll" data-active-window="true" aria-label="PDF pages">
    <div className="pdf-page" data-page-number={1} />
  </main>,
}));

async function cacheDocument(name: string) {
  const bytes = new TextEncoder().encode(name);
  const id = await sha256(bytes);
  await readerStorage.saveDocument({
    id, name, size: bytes.byteLength, numPages: 1, lastOpenedAt: Date.now(), lastPage: 1,
  }, bytes);
  return id;
}

const animate = vi.fn(function (this: HTMLElement, _frames: Keyframe[], _options: KeyframeAnimationOptions) {
  return { finished: Promise.resolve(), playState: 'finished', pending: false, cancel: vi.fn() };
});
const originalAnimate = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');

function mockOptionGeometry() {
  Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: animate });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(80);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(32);
  const index = (node: HTMLElement) => [...(node.parentElement?.children ?? [])].indexOf(node);
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
    return this.matches('.document-tab') ? index(this) * 80 : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    return this.matches('[role="tab"], [role="option"], .theme-options button') ? index(this) * 32 : 0;
  });
}

beforeEach(async () => {
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  localStorage.clear();
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
  await preloadReaderWorkspace();
});

afterEach(async () => {
  cleanup();
  abortActiveViewTransition();
  setMotionPreference('system');
  Reflect.deleteProperty(document, 'startViewTransition');
  if (originalAnimate) Object.defineProperty(HTMLElement.prototype, 'animate', originalAnimate);
  else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  animate.mockClear();
  vi.useRealTimers();
  await settleReaderStorage();
});

describe('Phase 17 motion', () => {
  it('rolls only changed digits and keeps exact text throughout the animation', () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<RollingDigits value="100%" />);
    rerender(<RollingDigits value="110%" />);
    expect(container.textContent).toBe('110%');
    expect(container.querySelector('.rolling-digits')).toHaveAttribute('data-direction', 'up');
    expect(container.querySelectorAll('.rolling-column')).toHaveLength(1);
    expect(container.querySelector('.rolling-ghost[data-prev="0"]')).toHaveAttribute('aria-hidden', 'true');

    rerender(<RollingDigits value="99%" />);
    expect(container.textContent).toBe('99%');
    expect(container.querySelector('.rolling-digits')).toHaveAttribute('data-direction', 'down');
    expect(container.querySelector('.rolling-leading [data-prev="1"]')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(DURATION[2]));
    expect(container.querySelector('[data-prev]')).toBeNull();
    expect(container.textContent).toBe('99%');

    act(() => setMotionPreference('reduced'));
    rerender(<RollingDigits value="100%" />);
    expect(container.textContent).toBe('100%');
    expect(container.querySelector('[data-direction]')).toBeNull();
  });

  it('moves one theme picker indicator and skips movement for the system preference', async () => {
    mockOptionGeometry();
    let systemReduced = false;
    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: systemReduced && media === '(prefers-reduced-motion: reduce)', media, addEventListener() {}, removeEventListener() {},
    }));
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reading theme' }));
    const indicators = document.querySelectorAll('.theme-options .sliding-indicator');
    expect(indicators).toHaveLength(1);
    const [indicator] = indicators;
    expect(indicator).toHaveAttribute('data-target', 'light');
    fireEvent.click(screen.getByRole('button', { name: 'Sepia' }));
    expect(indicator).toHaveAttribute('data-target', 'sepia');
    expect(animate.mock.contexts).toEqual([indicator]);
    expect(animate).toHaveBeenLastCalledWith(
      [{ transform: 'translate3d(0px, -32px, 0) scaleX(1) scaleY(1)' }, { transform: 'none' }],
      { duration: DURATION[2], easing: EASING.standard },
    );

    systemReduced = true;
    fireEvent.click(screen.getByRole('button', { name: 'Paper' }));
    expect(indicator).toHaveAttribute('data-target', 'light');
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it('slides the Settings category indicator and jumps immediately with reduced motion', async () => {
    mockOptionGeometry();
    render(<App />);
    const dialog = await openSettings();
    const indicator = dialog.querySelector('.sliding-indicator');
    expect(indicator).toHaveAttribute('data-target', 'general');
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Reading' }));
    expect(indicator).toHaveAttribute('data-target', 'reading');
    expect(animate.mock.contexts).toContain(indicator);

    act(() => setMotionPreference('reduced'));
    animate.mockClear();
    fireEvent.click(within(dialog).getByRole('tab', { name: 'General' }));
    expect(indicator).toHaveAttribute('data-target', 'general');
    expect(animate).not.toHaveBeenCalled();
  });

  it('marks the desk transition, cleans up after it finishes, and commits synchronously when reduced', async () => {
    let finish!: () => void;
    const finished = new Promise<void>((resolve) => { finish = resolve; });
    const start = vi.fn((commit: () => void) => {
      expect(document.documentElement).toHaveAttribute('data-view-transition', 'desk');
      commit();
      return { finished };
    });
    Object.defineProperty(document, 'startViewTransition', { configurable: true, value: start });
    const update = vi.fn();
    const cleanupTransition = vi.fn();
    runViewTransition(update, { kind: 'desk', onFinished: cleanupTransition });
    expect(update).toHaveBeenCalledWith(true);
    expect(document.documentElement).toHaveAttribute('data-view-transition', 'desk');
    finish();
    await waitFor(() => expect(document.documentElement).not.toHaveAttribute('data-view-transition'));
    expect(cleanupTransition).toHaveBeenCalledTimes(1);

    setMotionPreference('reduced');
    runViewTransition(update, { kind: 'desk' });
    expect(update).toHaveBeenLastCalledWith(false);
    expect(start).toHaveBeenCalledTimes(1);
    expect(document.documentElement).not.toHaveAttribute('data-view-transition');
  });

  it('names just the clicked cached stack and the active page on the way to the reader and back', async () => {
    // Only what can be seen travels, and jsdom lays nothing out.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 100));
    const id = await cacheDocument('First.pdf');
    await cacheDocument('Second.pdf');
    const hero = () => [...document.querySelectorAll<HTMLElement>('.recent-thumb, .pdf-page')]
      .filter((node) => node.style.getPropertyValue('view-transition-name') === 'lexipdf-doc-hero');
    const snapshots: string[][] = [];
    const describeHero = () => hero().map((node) => node.dataset.documentId ?? node.dataset.pageNumber!);
    const start = vi.fn((commit: () => void) => {
      snapshots.push(describeHero());
      commit();
      snapshots.push(describeHero());
      return { finished: Promise.resolve() };
    });
    Object.defineProperty(document, 'startViewTransition', { configurable: true, value: start });

    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /^Resume First\.pdf/ }));
    await screen.findByRole('main', { name: 'PDF pages' });
    await waitFor(() => expect(hero()).toHaveLength(0));
    expect(snapshots).toEqual([[id], ['1']]);

    fireEvent.click(screen.getByRole('button', { name: 'LexiPDF' }));
    await screen.findByRole('button', { name: /^Resume First\.pdf/ });
    await waitFor(() => expect(hero()).toHaveLength(0));
    expect(snapshots).toEqual([[id], ['1'], ['1'], [id]]);

    // Closing the last document takes the same way back.
    fireEvent.click(screen.getByRole('button', { name: /^Resume First\.pdf/ }));
    await screen.findByRole('main', { name: 'PDF pages' });
    await waitFor(() => expect(hero()).toHaveLength(0));
    snapshots.length = 0;
    fireEvent.click(screen.getByRole('button', { name: /^Close .*First\.pdf/ }));
    await waitFor(() => expect(snapshots).toEqual([['1'], [id]]));
    expect(screen.queryByRole('tab', { name: 'First.pdf' })).toBeNull();
  });

  it('moves the connected tab cap and settles a reordered buffer', async () => {
    await cacheDocument('First.pdf');
    await cacheDocument('Second.pdf');
    mockOptionGeometry();
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /^Resume First\.pdf/ }));
    await screen.findByRole('main', { name: 'PDF pages' });
    fireEvent.click(screen.getByRole('button', { name: 'LexiPDF' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Resume Second\.pdf/ }));
    await screen.findByRole('main', { name: 'PDF pages' });

    const strip = screen.getByRole('tablist', { name: 'Open documents' });
    const first = within(strip).getByRole('tab', { name: 'First.pdf' });
    const second = within(strip).getByRole('tab', { name: 'Second.pdf' });
    animate.mockClear();
    fireEvent.click(first);
    const firstTab = first.closest('.document-tab')!;
    const cap = firstTab.querySelector('.document-tab-cap');
    expect(animate.mock.contexts).toContain(cap);

    const dataTransfer = { effectAllowed: '', dropEffect: '', setData: vi.fn(), types: [] };
    fireEvent.dragStart(first, { dataTransfer });
    expect(firstTab).toHaveAttribute('data-dragging', 'true');
    fireEvent.dragOver(second, { dataTransfer });
    fireEvent.drop(second, { dataTransfer });
    expect(within(strip).getAllByRole('tab')).toEqual([second, first]);
    expect(firstTab).toHaveAttribute('data-dropped', 'true');
    expect(first).toHaveAttribute('aria-selected', 'true');
  });

  it('moves the palette cursor with the selected option when using the keyboard', async () => {
    mockOptionGeometry();
    render(<App />);
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    const palette = await screen.findByRole('dialog', { name: 'Command palette' });
    const input = within(palette).getByRole('combobox');
    const cursor = palette.querySelector('.palette-cursor');
    const selected = () => within(palette).getByRole('option', { selected: true }).id;
    const first = selected();
    expect(cursor).toHaveAttribute('data-target', first);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(selected()).not.toBe(first);
    expect(cursor).toHaveAttribute('data-target', selected());
    expect(animate.mock.contexts).toContain(cursor);
    expect(animate.mock.lastCall?.[1]).toEqual({ duration: DURATION[1], easing: EASING.standard });
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(cursor).toHaveAttribute('data-target', first);
  });

  it.each([
    { path: 'annotations', selector: '\\.paragraph-pulse', animation: 'paragraph-pulse', token: 'spin' },
    { path: 'app', selector: '\\.window-pane\\[data-split-enter\\]', animation: 'split-unfold', token: '3' },
  ])('uses compositor properties and both reduced-motion fallbacks for $animation', ({ path, selector, animation, token }) => {
    const css = readFileSync(resolve(__dirname, `../src/styles/${path}.css`), 'utf8');
    const rule = css.match(new RegExp(`^${selector}\\s*\\{([^}]*)\\}`, 'm'))?.[1];
    expect(rule).toMatch(new RegExp(`animation:\\s*${animation} var\\(--dur-${token}\\) var\\(--ease-`));
    const frames = css.match(new RegExp(`@keyframes ${animation}\\s*\\{((?:[^{}]|\\{[^{}]*\\})*)\\}`))?.[1] ?? '';
    const properties = [...frames.matchAll(/[{;]\s*([\w-]+)\s*:/g)].map(([, property]) => property);
    expect(properties).toContain('opacity');
    expect(properties.every((property) => ['transform', 'opacity', 'clip-path'].includes(property))).toBe(true);
    expect(css).toMatch(new RegExp(`html\\[data-motion="reduced"\\] ${selector}[^{]*\\{ animation:`));
    expect(css).toMatch(new RegExp(`@media \\(prefers-reduced-motion: reduce\\) \\{(?:[^{}]|\\{[^{}]*\\})*?html:not\\(\\[data-motion="full"\\]\\) ${selector}[^{]*\\{ animation:`));
  });
});
