// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CacheNotices } from '../src/components/library/CacheNotices';
import { LibraryCardDrop, openFileToGo } from '../src/components/library/LibraryCardDrop';
import { reattachFile } from '../src/core/library/reattach';
import * as db from '../src/core/storage/db';
import { createHistoryStore } from '../src/store/useHistoryStore';
import { setMotionPreference } from '../src/utils/motion';

const mocks = vi.hoisted(() => ({
  openFiles: vi.fn(), openRecent: vi.fn(), showToast: vi.fn(),
  recents: [{ id: 'recent', name: 'Recent.pdf' }],
}));
vi.mock('../src/core/library/reattach', () => ({ reattachFile: vi.fn() }));
vi.mock('../src/store/useReaderStore', () => ({
  useReaderActions: () => mocks,
  useReaderSelector: (select: (reader: typeof mocks) => unknown) => select(mocks),
  useOptionalReaderSelector: () => 'en',
  useOptionalReaderActions: () => null,
}));
vi.mock('../src/store/useHistoryStore', async importOriginal => ({
  ...await importOriginal<typeof import('../src/store/useHistoryStore')>(),
  useOptionalHistoryActions: () => mocks,
}));

const meta = { id: 'a', name: 'Book.pdf', size: 1, lastPage: 2, lastAnchor: { page: 2, y: 0.4 }, numPages: 8, lastOpenedAt: 1 };
const file = new File(['pdf'], 'Chosen.pdf', { type: 'application/pdf' });
const pdf = { dataTransfer: { types: ['Files'], files: [file] } };
const toast = { key: 'library.reattached', params: { name: meta.name } };
const pickFile = async () => file;
const dialog = { name: 'This is a different file' };

function mountCard() {
  const onReattached = vi.fn();
  const shellDrop = vi.fn();
  const click = vi.fn();
  const { container } = render(<div onDrop={shellDrop}>
    <div className="library-card" data-ghost onClick={click}>
      <span className="library-thumb-hatch" />
      <LibraryCardDrop meta={meta} onReattached={onReattached} />
    </div>
  </div>);
  return { card: container.querySelector('.library-card')!, input: container.querySelector('input')!,
    onReattached, shellDrop, click };
}

async function mountHost() {
  await act(async () => { render(<CacheNotices />); });
}

afterEach(() => {
  cleanup();
  setMotionPreference('system');
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it('keeps one crop signal across nested file drags and ignores collection drags', async () => {
  const { card } = mountCard();
  const child = card.firstElementChild!;
  for (const types of [['application/x-lexipdf-library-cards'], ['Files', 'application/x-lexipdf-library-cards']]) {
    expect(fireEvent.dragEnter(card, { dataTransfer: { types } })).toBe(true);
    expect(screen.queryByRole('status')).toBeNull();
  }
  fireEvent.dragEnter(card, pdf);
  const status = screen.getByRole('status', { name: 'Drop to open Book.pdf' });
  expect(status).toHaveClass('library-card-crops');
  expect(status.querySelector('.visually-hidden')).toHaveTextContent('Drop to open Book.pdf');
  await waitFor(() => expect(status.querySelectorAll('.drop-crop')).toHaveLength(4));
  expect(status.querySelector('.drop-hatch')).toBeTruthy();
  expect(status.querySelector('.drop-art')).toBeNull();
  fireEvent.dragEnter(child, pdf);
  fireEvent.dragLeave(card, pdf);
  expect(screen.getByRole('status')).toBe(status);
  fireEvent.dragLeave(child, pdf);
  expect(screen.queryByRole('status')).toBeNull();
});

it('fades the hatch before handing the synced anchor to the card owner', async () => {
  vi.mocked(reattachFile).mockResolvedValueOnce('reattached');
  const { card, shellDrop, onReattached } = mountCard();
  fireEvent.dragEnter(card, pdf);
  fireEvent.drop(card, pdf);
  expect(shellDrop).not.toHaveBeenCalled();
  expect(reattachFile).toHaveBeenCalledWith(meta, file);
  expect(screen.queryByRole('status')).toBeNull();
  await waitFor(() => expect(card).toHaveAttribute('data-state', 'reattached'));
  expect(onReattached).not.toHaveBeenCalled();
  await waitFor(() => expect(onReattached).toHaveBeenCalledWith(meta));
  expect(mocks.showToast).toHaveBeenCalledWith(toast);
});

it('cancels a mismatch without opening or writing and opens as new only by choice', async () => {
  vi.mocked(reattachFile).mockResolvedValue('different');
  const save = vi.spyOn(db.readerStorage, 'saveDocument');
  const { card, onReattached, click } = mountCard();
  fireEvent.drop(card, pdf);
  expect(await screen.findByRole('dialog', dialog)).toHaveAccessibleDescription(
    'Chosen.pdf doesn’t match Book.pdf. Open it as a new document?');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(mocks.openFiles).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
  fireEvent.drop(card, pdf);
  fireEvent.click(await screen.findByRole('button', { name: 'Open as a new document' }));
  expect(mocks.openFiles).toHaveBeenCalledWith([file]);
  expect(onReattached).not.toHaveBeenCalled();
  expect(click).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('routes the menu event by id and completes immediately with reduced motion', async () => {
  setMotionPreference('reduced');
  vi.mocked(reattachFile).mockResolvedValueOnce('reattached');
  const { input, click, onReattached } = mountCard();
  const pick = vi.spyOn(input, 'click');
  const open = (documentId: string) => window.dispatchEvent(new CustomEvent('lexipdf:open-ghost-file', { detail: { documentId } }));
  open('other');
  expect(pick).not.toHaveBeenCalled();
  open(meta.id);
  expect(pick).toHaveBeenCalledOnce();
  expect(click).not.toHaveBeenCalled();
  expect(input.accept).toBe('application/pdf');
  await act(async () => { fireEvent.change(input, { target: { files: [file] } }); });
  expect(reattachFile).toHaveBeenCalledWith(meta, file);
  expect(onReattached).toHaveBeenCalledWith(meta);
  expect(mocks.showToast).toHaveBeenCalledWith(toast);
});

it('reports storage errors without opening', async () => {
  vi.mocked(reattachFile).mockResolvedValueOnce('error');
  const { card, onReattached } = mountCard();
  fireEvent.drop(card, pdf);
  await waitFor(() => expect(mocks.showToast).toHaveBeenCalledWith({ key: 'app.storageUnavailable' }));
  expect(onReattached).not.toHaveBeenCalled();
});

it('opens a search result at its normalized rectangle', async () => {
  vi.mocked(reattachFile).mockResolvedValueOnce('reattached');
  const openAt = vi.fn();
  const history = createHistoryStore();
  const show = vi.spyOn(history, 'showToast');
  expect(await openFileToGo(meta, { page: 5, rect: [0.1, 0.2, 0.3, 0.05] },
    { pickFile, openAt, history })).toBe('reattached');
  expect(openAt).toHaveBeenCalledWith(meta, { page: 5, rect: { x: 0.1, y: 0.2, width: 0.3, height: 0.05 } });
  expect(show).toHaveBeenCalledWith(toast);
  history.dispose();
});

it('uses the desk host for search navigation and a persistent mismatch dialog', async () => {
  await mountHost();
  vi.mocked(reattachFile).mockResolvedValueOnce('reattached').mockResolvedValueOnce('different');
  expect(await openFileToGo(meta, { page: 4 }, { pickFile })).toBe('reattached');
  expect(mocks.openRecent).toHaveBeenCalledWith(meta, { page: 4 });
  expect(mocks.showToast).toHaveBeenCalledWith(toast);
  await act(async () => { expect(await openFileToGo(meta, { page: 5 }, { pickFile })).toBe('different'); });
  expect(screen.getByRole('dialog', dialog)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Open as a new document' }));
  expect(mocks.openFiles).toHaveBeenCalledWith([file]);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('keeps a search mismatch until the idle host mounts', async () => {
  vi.mocked(reattachFile).mockResolvedValueOnce('different');
  const result = openFileToGo(meta, { page: 5 });
  const picker = document.querySelector('input[type=file]')!;
  fireEvent.change(picker, { target: { files: [file] } });
  await waitFor(() => expect(reattachFile).toHaveBeenCalledWith(meta, file));
  expect(picker).not.toBeInTheDocument();
  await mountHost();
  expect(await result).toBe('different');
  expect(screen.getByRole('dialog', dialog)).toBeVisible();
});

it('cleans up cancelled search pickers on cancel or focus return', async () => {
  for (const event of ['cancel', 'focus']) {
    const result = openFileToGo(meta, { page: 1 });
    const input = document.querySelector('input[type=file][accept="application/pdf"]')!;
    (event === 'cancel' ? input : window).dispatchEvent(new Event(event));
    expect(await result).toBe('cancelled');
    expect(input).not.toBeInTheDocument();
  }
  expect(reattachFile).not.toHaveBeenCalled();
});

it('deduplicates ids per eviction and unsubscribes on unmount', async () => {
  const off = vi.fn();
  const subscribe = vi.spyOn(db, 'onKeptEvicted').mockReturnValue(off);
  await mountHost();
  const notify = subscribe.mock.calls[0][0];
  notify(['recent', 'recent']);
  expect(mocks.showToast).toHaveBeenCalledOnce();
  expect(mocks.showToast).toHaveBeenCalledWith({ key: 'library.keptEvicted', params: { name: 'Recent.pdf' } });
  notify(['recent']);
  expect(mocks.showToast).toHaveBeenCalledTimes(2);
  cleanup();
  expect(off).toHaveBeenCalledOnce();
});

it('evicts unkept bytes first and names the oldest kept file from storage under pressure', async () => {
  await mountHost();
  const save = (id: string, keepCached: boolean, lastOpenedAt: number) =>
    db.readerStorage.saveDocument({ ...meta, id, name: id + '.pdf', keepCached, lastOpenedAt },
      new Uint8Array(1), { maxTotalBytes: 2 });
  await save('old', true, 1);
  await save('loose', false, 2);
  await save('next', true, 3);
  expect(await db.readerStorage.listCachedDocumentIds()).toEqual(['next', 'old']);
  expect(mocks.showToast).not.toHaveBeenCalled();
  await save('new', true, 4);
  expect(await db.readerStorage.listCachedDocumentIds()).toEqual(['new', 'next']);
  await waitFor(() => expect(mocks.showToast).toHaveBeenCalledWith({
    key: 'library.keptEvicted', params: { name: 'old.pdf' },
  }));
  expect(mocks.showToast).toHaveBeenCalledOnce();
});

it('names a skipped file once per page across host remounts', async () => {
  const subscribe = vi.spyOn(db, 'onCacheSkipped');
  await mountHost();
  subscribe.mock.calls.at(-1)![0](['recent', 'recent']);
  cleanup();
  await mountHost();
  subscribe.mock.calls.at(-1)![0](['recent']);
  expect(mocks.showToast).toHaveBeenCalledOnce();
  expect(mocks.showToast).toHaveBeenCalledWith({ key: 'library.notCached', params: { name: 'Recent.pdf' } });
});
