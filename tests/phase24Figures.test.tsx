// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import FiguresPanel from '../src/components/layout/FiguresPanel';
import FollowTick from '../src/components/viewer/FollowTick';
import { markPaneScrolling, clearPaneScrolling, resetScrollActivity } from '../src/components/viewer/scrollActivity';
import { getReferenceIndex, subscribeReferenceProgress, type ReferenceIndex } from '../src/core/pdf/referenceIndex';
import { loadPageText } from '../src/core/pdf/pageText';
import { renderPeek } from '../src/core/pdf/peekRender';
import { openFigures, registerSidebarWriter, setPagesView, usePagesView } from '../src/store/pagesView';
import type { OpenDocument } from '../src/store/readerState';
import { getPeekState, resetPeeksForTests, usePeekState } from '../src/store/usePeekStore';
import { expectedFigures } from './fixtures/paperLayout';

vi.mock('../src/core/pdf/referenceIndex', async original => ({
  ...await original<object>(), getReferenceIndex: vi.fn(), subscribeReferenceProgress: vi.fn(() => () => {}),
}));
vi.mock('../src/core/pdf/pageText', () => ({ loadPageText: vi.fn() }));
vi.mock('../src/core/pdf/paragraphCache', () => ({
  loadPageLayout: async () => ({ paragraphs: [] }), loadPageDrawings: async () => ({ images: [], shapes: [], forms: [] }),
}));
vi.mock('../src/core/pdf/peekRender', () => ({ renderPeek: vi.fn(), peekCrop: vi.fn(target => target) }));

const opened = { instance: 1, docMeta: { id: 'doc' }, pdfDoc: { numPages: 40 } } as OpenDocument;
const figures = expectedFigures.map(item => ({ ...item, top: .38, key: item.kind + ':' + item.label }));
const goToPage = vi.fn();
function Surface() {
  const { mode } = usePagesView('doc');
  const pinned = usePeekState().pinned[0];
  return <>
    <div className="reader-scroll" ref={node => {
      if (node) Object.defineProperty(node, 'clientHeight', { value: 100, configurable: true });
    }}>
      <div className="pdf-page" data-page-number="2" ref={node => {
        if (node) node.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
      }} />
    </div>
    {mode === 'figures' && <FiguresPanel opened={opened} goToPage={goToPage} />}
    {pinned && <FollowTick opened={opened} pinned={pinned} />}
  </>;
}
beforeEach(() => {
  setPagesView('doc', { mode: 'figures', filter: 'all' });
  vi.stubGlobal('IntersectionObserver', class {
    constructor(private notify: (arg: unknown) => void) {}
    observe() { this.notify([{ isIntersecting: true, boundingClientRect: { width: 120 } }]); }
    disconnect() {}
  });
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.mocked(getReferenceIndex).mockResolvedValue({ figures } as unknown as ReferenceIndex);
  vi.mocked(renderPeek).mockImplementation(async () => document.createElement('canvas'));
});
afterEach(() => {
  cleanup();
  resetPeeksForTests();
  resetScrollActivity();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it('switches from Pages, reports progress and applies the overview filter with paperLayout counts', async () => {
  setPagesView('doc', { mode: 'pages' });
  const stop = registerSidebarWriter(() => 'doc', vi.fn());
  render(<Surface />);
  expect(screen.queryByRole('listbox')).toBeNull();
  act(() => openFigures({ filter: 'table' }));
  act(() => vi.mocked(subscribeReferenceProgress).mock.calls[0][1](12, 40));
  expect(screen.getByText(/12 of 40/)).toBeTruthy();
  expect((await screen.findByRole('button', { name: 'Tables 1' })).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getAllByRole('option')).toHaveLength(1);
  fireEvent.click(screen.getByText('All'));
  expect(screen.getByText('Figures 2')).toBeTruthy();
  expect(screen.queryByText(/Algorithms/)).toBeNull();
  expect(screen.getAllByRole('option').map(node => node.getAttribute('aria-label')))
    .toEqual(['Figure 1, page 2', 'Figure 2, page 4', 'Table 1, page 5']);
  stop();
});

it('roves, jumps, filters captions and restores focus on Escape', async () => {
  render(<Surface />);
  const [first, second] = await screen.findAllByRole('option');
  await waitFor(() => expect(first.getAttribute('aria-current')).toBe('true'));
  fireEvent.keyDown(first, { key: 'ArrowRight' });
  expect(document.activeElement).toBe(second);
  fireEvent.keyDown(second, { key: 'Enter' });
  expect(goToPage).toHaveBeenCalledWith(4, expect.objectContaining({ y: .38 }));
  fireEvent.keyDown(second, { key: 'x' });
  expect(screen.getByText(/Nothing matches/)).toBeTruthy();
  const field = screen.getByRole('textbox');
  fireEvent.change(field, { target: { value: 'token' } });
  expect(screen.getAllByRole('option')).toHaveLength(1);
  fireEvent.keyDown(field, { key: 'Escape' });
  await waitFor(() => expect(document.activeElement).toBe(screen.getAllByRole('option')[0]));
});

it('keeps four crop slots across pending and completed renders', async () => {
  const batch = Array.from({ length: 10 }, (_, i) => ({ ...figures[0], label: String(i), key: 'figure:' + i }));
  vi.mocked(getReferenceIndex).mockResolvedValue({ figures: batch } as unknown as ReferenceIndex);
  const jobs: (() => void)[] = [];
  vi.mocked(renderPeek).mockImplementation(() => new Promise(resolve => jobs.push(() => resolve(document.createElement('canvas')))));
  render(<Surface />);
  await waitFor(() => expect(jobs.length).toBe(4));
  for (let i = 0; i < 10; i++) {
    expect(jobs.length).toBe(Math.min(4, 10 - i));
    await act(async () => jobs.shift()!());
  }
});

it('pins Figure 2, samples only on idle, clears on leaving, and stops following when switched off', async () => {
  const text = vi.mocked(loadPageText);
  text.mockResolvedValue({ pageNumber: 4, paragraphs: [] });
  render(<Surface />);
  const [, second] = await screen.findAllByRole('option');
  fireEvent.keyDown(second, { key: 'p' });
  expect(getPeekState().pinned[0].subject).toMatchObject({ label: 'Figure 2', captionBelow: true });
  expect(text).toHaveBeenCalledTimes(1);
  const page = document.querySelector('.pdf-page')!;
  markPaneScrolling('viewer-1');
  page.setAttribute('data-page-number', '4');
  markPaneScrolling('viewer-1');
  expect(text).toHaveBeenCalledTimes(1);
  text.mockResolvedValue({ pageNumber: 4, paragraphs: [
    { index: 0, text: 'See Fig. 2.', rect: { x: 0, y: .3, width: 1, height: .1 }, sentences: [], tokens: [] },
  ] });
  await act(async () => clearPaneScrolling('viewer-1'));
  expect(screen.getByText(/is mentioned here/)).toBeTruthy();
  expect(second.getAttribute('aria-current')).toBe('true');
  text.mockResolvedValue({ pageNumber: 4, paragraphs: [] });
  markPaneScrolling('viewer-1');
  await act(async () => clearPaneScrolling('viewer-1'));
  expect(screen.queryByText(/is mentioned here/)).toBeNull();
  fireEvent.click(screen.getByText('Follow'));
  markPaneScrolling('viewer-1');
  clearPaneScrolling('viewer-1');
  expect(text).toHaveBeenCalledTimes(3);
});

it('keeps All and the search illustration for an empty paper', async () => {
  vi.mocked(getReferenceIndex).mockResolvedValue({ figures: [] } as unknown as ReferenceIndex);
  render(<Surface />);
  expect(await screen.findByText('No figures or tables found in this document')).toBeTruthy();
  expect(document.querySelector('[data-illustration=search]')).toBeTruthy();
  expect(screen.getByText('All')).toBeTruthy();
});

it('pins algorithms from the accessible tile button and offers Follow', async () => {
  const algorithm = { ...figures[0], kind: 'algorithm', key: 'algorithm:1', caption: 'Algorithm 1: Train.' };
  vi.mocked(getReferenceIndex).mockResolvedValue({ figures: [algorithm] } as unknown as ReferenceIndex);
  vi.mocked(loadPageText).mockResolvedValue({ pageNumber: 2, paragraphs: [] });
  render(<Surface />);
  const pin = await screen.findByRole('button', { name: 'Pin Algorithm 1 beside the page' });
  expect(pin.tabIndex).toBe(0);
  fireEvent.click(pin);
  expect(goToPage).not.toHaveBeenCalled();
  expect(screen.getByText('Follow').getAttribute('aria-pressed')).toBe('true');
});
