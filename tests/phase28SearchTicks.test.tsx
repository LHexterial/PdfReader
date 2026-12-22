// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import type { ComponentProps } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MarginMap } from '../src/components/viewer/MarginMap';
import type { IndexedMatch } from '../src/core/pdf/search';
import { annotationStorage } from '../src/core/storage/db';
import { endPass, startPass } from '../src/store/passView';
import { registerPlaceholderPane } from '../src/store/placeholderPanes';
import { placeholdersView } from '../src/store/placeholdersView';
import type { OpenDocument } from '../src/store/readerState';
import { AnnotationProvider, useAnnotationActions } from '../src/store/useAnnotationStore';

const PAGES = 40;
const layout = (page: number) => ({
  tops: Array.from({ length: PAGES }, (_, index) => index * page),
  heights: Array.from({ length: PAGES }, () => page), total: PAGES * page,
});
const opened = {
  instance: 3, pdfDoc: {} as PDFDocumentProxy, rawBytes: new Uint8Array(), outline: [],
  docMeta: { id: 'ticks-doc', name: 'Ticks.pdf', size: 1, lastPage: 1, numPages: PAGES, lastOpenedAt: 1 },
  pages: Array.from({ length: PAGES }, () => ({ width: 600, height: 800, rotation: 0 })),
} as OpenDocument;
const hits = (pages: number[], start = 0) => pages.map((pageNumber, index) => ({
  id: `m${index}`, pageNumber, matchIndex: start, snippet: `hit ${pageNumber}`, query: 'hit', snippetStart: 0, snippetEnd: 3, ranges: [],
})) as unknown as IndexedMatch[];
const none: IndexedMatch[] = [];

let reduced = false;
beforeEach(() => {
  reduced = false;
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduced && query.includes('reduced-motion'), addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  cleanup();
  act(() => endPass());
  placeholdersView.clear('ticks-doc');
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function openMap(patch: Partial<ComponentProps<typeof MarginMap>> = {}) {
  let props: ComponentProps<typeof MarginMap> = {
    opened, offsets: layout(1000), railHeight: 800, topInset: 0, root: { current: document.createElement('div') },
    matches: none, rotation: 0, touch: false, paneScrollKey: 'pane', onNavigate: vi.fn(), ...patch,
  };
  const view = render(<MarginMap {...props} />);
  const all = (selector: string) => [...view.container.querySelectorAll<HTMLElement>(selector)];
  return {
    props, view, all,
    set(next: Partial<ComponentProps<typeof MarginMap>>) { view.rerender(<MarginMap {...(props = { ...props, ...next })} />); },
    ticks: () => all('.margin-mark[data-kind="search"]:not([data-leaving])'),
    settling: () => all('.margin-mark[data-settle]').map(tick => tick.style.getPropertyValue('--i')),
    leaving: () => all('.margin-mark[data-leaving]'),
    current: () => view.container.querySelector<HTMLElement>('.margin-current'),
  };
}

it('settles new ticks from top to bottom once, and not again on a zoom or resize', () => {
  const map = openMap();
  map.set({ matches: hits([4, 11, 30]) });
  expect(map.ticks()).toHaveLength(3);
  expect(map.settling()).toEqual(['0', '1', '2']);
  const nodes = map.ticks();
  map.set({ offsets: layout(1500), railHeight: 600 });
  // R14: the same ticks, moved.
  expect(map.ticks()).toEqual(nodes);
  act(() => { vi.advanceTimersByTime(1000); });
  expect(map.settling()).toEqual([]);
  map.set({ offsets: layout(1000) });
  expect(map.settling()).toEqual([]);
});

it('shows ticks that were already there as they are: on opening, and on returning to a pane', () => {
  const matches = hits([4, 11]);
  const map = openMap({ matches });
  expect(map.ticks()).toHaveLength(2);
  expect(map.settling()).toEqual([]);
  map.set({ matches: none });
  act(() => { vi.advanceTimersByTime(1000); });
  map.set({ matches });
  expect(map.ticks()).toHaveLength(2);
  expect(map.settling()).toEqual([]);
});

it('fades the old ticks while the new ones settle, and leaves shared ones alone', () => {
  const map = openMap({ matches: hits([4, 11, 30]) });
  map.set({ matches: hits([11, 20]) });
  expect(map.leaving().map(tick => tick.style.transform)).toEqual(['translateY(70px)', 'translateY(590px)']);
  expect(map.settling()).toEqual(['0']);
  expect(map.ticks()).toHaveLength(2);
  act(() => { vi.advanceTimersByTime(1000); });
  expect(map.leaving()).toEqual([]);
});

it('caps the stagger at 360 ms and stops all of it for reduced motion', () => {
  const css = readFileSync('src/styles/navigation.css', 'utf8');
  expect(css).toMatch(/animation-delay: min\(calc\(var\(--i, 0\) \* var\(--stagger\) \* \.4\), var\(--dur-4\)\)/);
  expect(css).toMatch(/html\[data-motion="reduced"\] \.margin-map > \* \{ animation: none; transition: none; \}/);
  expect(css).toMatch(/html:not\(\[data-motion="full"\]\) \.margin-map > \* \{ animation: none; transition: none; \}/);
  reduced = true;
  const map = openMap({ matches: hits([2]) });
  map.set({ matches: hits([4, 11]) });
  expect(map.ticks()).toHaveLength(2);
  expect(map.settling()).toEqual([]);
  expect(map.leaving()).toEqual([]);
});

it('glides one marker between matches, and starts a new one after a zoom or another search', () => {
  const matches = hits([4, 11, 30]);
  const map = openMap({ matches });
  expect(map.current()).toBeNull();
  map.set({ currentMatch: 0 });
  const marker = map.current()!;
  expect(marker).toHaveStyle({ transform: 'translateY(70px)' });
  expect(marker).toHaveAttribute('data-tip', 'Current match 1 of 3');
  map.set({ currentMatch: 2 });
  expect(map.current()).toBe(marker);
  expect(marker).toHaveStyle({ transform: 'translateY(590px)' });
  map.set({ offsets: layout(900) });
  expect(map.current()).not.toBe(marker);
  fireEvent.click(map.current()!);
  expect(map.props.onNavigate).toHaveBeenCalledWith({ page: 30, matchIndex: 2 });
});

it('notches every placeholder, however close, and goes to it as its slip does', () => {
  const map = openMap();
  act(() => { for (const y of [.5, .51, .52]) placeholdersView.drop('ticks-doc', 10, y, PAGES); });
  const notches = map.all('.margin-placeholder');
  expect(notches.map(notch => notch.dataset.tip)).toEqual(['Placeholder 1', 'Placeholder 2', 'Placeholder 3']);
  const jump = vi.fn();
  const leave = registerPlaceholderPane(() => ({ documentId: 'ticks-doc', count: PAGES, read: () => undefined, height: () => 0, back() {}, jump }));
  fireEvent.click(notches[1]);
  expect(jump).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ slot: 2, page: 10, y: .51 }));
  leave();
});

it('steps back for second pass and marks its stop', async () => {
  vi.useRealTimers();
  await annotationStorage.save({
    id: 'stop', documentId: 'ticks-doc', pageNumber: 21, kind: 'highlight', color: 'rose',
    rects: [{ x: .1, y: .4, width: .5, height: .2 }], quote: 'why per head', comment: '', createdAt: 1, updatedAt: 1,
  });
  let actions!: ReturnType<typeof useAnnotationActions>;
  function Probe() { actions = useAnnotationActions(); return null; }
  const { props } = openMap();
  cleanup();
  const { container } = render(<AnnotationProvider><Probe />
    <MarginMap {...props} matches={hits([4])} currentMatch={0} passStop="stop" /></AnnotationProvider>);
  await act(async () => { await actions.openDocument('ticks-doc'); });
  const rail = container.querySelector('.margin-map')!;
  const current = () => container.querySelector('.margin-current');
  expect(rail).not.toHaveAttribute('data-pass');
  expect(current()).toHaveAttribute('data-kind', 'search');
  act(() => startPass('other-pane', 'ticks-doc'));
  expect(rail).not.toHaveAttribute('data-pass');
  act(() => startPass('pane', 'ticks-doc'));
  expect(rail).toHaveAttribute('data-pass');
  expect(current()).toHaveAttribute('data-kind', 'annotation');
  expect(current()).toHaveAttribute('data-color', 'rose');
  expect(current()).toHaveStyle({ transform: 'translateY(410px)' });
  expect(readFileSync('src/styles/navigation.css', 'utf8')).toMatch(
    /\.margin-map\[data-pass\] > :is\(\.margin-mark, \.margin-current, \.margin-map-covered\):not\(\[data-kind="annotation"\]\) \{ opacity: \.3; \}/);
});
