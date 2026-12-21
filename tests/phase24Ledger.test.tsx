// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import LedgerRow from '../src/components/viewer/LedgerRow';
import type { OpenDocument } from '../src/store/readerState';
import { getCitationLedger } from '../src/core/pdf/citationLedger';

const goToPage = vi.fn();
let pane = 'pane', instance = 1;
const getSnapshot = () => ({ state: {
  windowTree: { kind: 'leaf', id: pane, tabId: 'tab' }, activeWindowId: pane,
  tabs: [{ tabId: 'tab', runtime: { instance } }],
} });
const entry = '[1] Li. Attention over text. arXiv:2401.01234 doi:10.1234/example';
vi.mock('../src/store/useReaderStore', () => ({
  useReaderActions: () => ({ goToPage, getSnapshot }), useOptionalReaderActions: () => null, useOptionalReaderSelector: () => 'en',
}));
vi.mock('../src/core/pdf/referenceIndex', () => ({
  peekReferenceIndex: () => ({ entries: new Map([['reference:1', { text: entry, label: '1' }]]) }),
}));
vi.mock('../src/core/pdf/citationLedger', () => ({ getCitationLedger: vi.fn(), citingRect: () => undefined }));
vi.mock('../src/core/pdf/pageText', () => ({ loadPageText: async () => ({}) }));
vi.mock('../src/core/pdf/paragraphCache', () => ({ loadPageLayout: async () => ({}) }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

function show(count: number) {
  pane = 'pane';
  instance = 1;
  const items = Array.from({ length: count }, (_, i) => ({ top: .5, pageNumber: i + 1, snippet: '', viaLink: false }));
  vi.mocked(getCitationLedger).mockResolvedValue({ citedBy: new Map([['reference:1', items]]) });
  const onPin = vi.fn();
  render(<div className="peek-card" tabIndex={-1}><LedgerRow opened={{ instance: 1 } as OpenDocument}
    subject={{ kind: 'internal', sourcePage: 1, referenceKey: 'reference:1', target: { pageNumber: 5 } }}
    windowId="pane" onPin={onPin} /></div>);
  return onPin;
}

it('counts only on mount, pins and pulses the fallback band on click and card keys', async () => {
  expect(getCitationLedger).not.toHaveBeenCalled();
  const pin = show(3);
  screen.getByText('Counting citations…');
  await screen.findByText('Cited 3 times');
  fireEvent.click(screen.getByLabelText('Next citation'));
  expect(pin).toHaveBeenCalled();
  await waitFor(() => expect(goToPage).toHaveBeenCalledWith(2, { x: 0, y: .5, width: 1, height: .02 }, true, undefined, 'pane'));
  const card = document.querySelector('.peek-card')!;
  fireEvent.keyDown(card, { key: ',' });
  screen.getByText('1 of 3');
  fireEvent.keyDown(card, { key: '.' });
  screen.getByText('2 of 3');
});

it('copies the full entry and offers only plain no-referrer links without requests', async () => {
  const fetch = vi.fn(), writeText = vi.fn();
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  show(1);
  await screen.findByText('Cited once');
  const links = screen.getAllByRole('link') as HTMLAnchorElement[];
  expect(links.map(a => a.hostname)).toEqual(['arxiv.org', 'doi.org', 'scholar.google.com']);
  for (const a of links) {
    expect(a.target).toBe('_blank');
    expect(a.rel).toBe('noopener noreferrer');
    expect(a.getAttribute('referrerpolicy')).toBe('no-referrer');
  }
  expect(links[2].getAttribute('data-tip')).toBe('Searches for “Attention over text”');
  fireEvent.click(screen.getByLabelText('Copy reference'));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(entry));
  expect(fetch).not.toHaveBeenCalled();
});

it('omits stepping for uncited references', async () => {
  show(0);
  await screen.findByText('No citations found in the text');
  expect(screen.queryByLabelText('Next citation')).toBeNull();
});

it.each(['switch document', 'close pane'])('ignores a pending step after %s', async action => {
  show(2);
  await screen.findByText('Cited 2 times');
  await act(async () => {
    fireEvent.click(screen.getByLabelText('Next citation'));
    if (action === 'close pane') pane = 'other';
    else instance++;
  });
  expect(goToPage).not.toHaveBeenCalled();
});
