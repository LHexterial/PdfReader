// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { readerStorage } from '../src/core/storage/db';
import { dropPendingRemoval, getHiddenIds, requestRemoval, useHiddenIds } from '../src/store/pendingRemoval';
import { createHistoryStore, HistoryProvider, useHistoryActions } from '../src/store/useHistoryStore';

const doc = { id: 'a', name: 'First', size: 1, numPages: 3, lastPage: 1, lastOpenedAt: 1 };
const second = { ...doc, id: 'b' };
const history = createHistoryStore();
const commit = vi.fn();
const deps = { history, commit };

afterEach(() => {
  dropPendingRemoval();
  history.dispose();
  vi.useRealTimers();
  commit.mockClear();
});

it('hides immediately until Undo and cancels the write', () => {
  vi.useFakeTimers();
  const { result, unmount } = renderHook(useHiddenIds);
  act(() => requestRemoval(doc, deps));
  expect(result.current).toEqual(new Set(['a']));
  const toast = history.getSnapshot().toast!;
  expect(toast).toMatchObject({ key: 'library.removed', params: { name: 'First' }, action: { labelKey: 'history.undo' } });
  act(() => toast.action!.onAction());
  expect(result.current.size).toBe(0);
  expect(history.getSnapshot().toast).toBeUndefined();
  vi.runAllTimers();
  expect(commit).not.toHaveBeenCalled();
  unmount();
});

it('waits through pause and commits each hidden id once on expiry', () => {
  vi.useFakeTimers();
  requestRemoval([doc, second], deps);
  expect(history.getSnapshot().toast).toMatchObject({ key: 'library.removedMany', params: { count: 2 } });
  history.pauseToast();
  vi.advanceTimersByTime(6000);
  expect(getHiddenIds()).toEqual(new Set(['a', 'b']));
  expect(commit).not.toHaveBeenCalled();
  history.resumeToast();
  vi.advanceTimersByTime(5000);
  history.dismissToast();
  expect(commit.mock.calls.map(([id]) => id)).toEqual(['a', 'b']);
  expect(getHiddenIds().size).toBe(0);
});

it('flushes on another request, explicit close or toast replacement', () => {
  requestRemoval(doc, deps);
  requestRemoval(second, deps);
  expect(commit).toHaveBeenCalledTimes(1);
  expect(getHiddenIds()).toEqual(new Set(['b']));
  history.dismissToast();
  requestRemoval(doc, deps);
  history.showToast({ key: 'history.failed' });
  expect(commit.mock.calls.map(([id]) => id)).toEqual(['a', 'b', 'a']);
  expect(getHiddenIds().size).toBe(0);
});

it('uses a cancellable five-second fallback without history', () => {
  vi.useFakeTimers();
  requestRemoval(doc, { commit });
  vi.advanceTimersByTime(4999);
  expect(commit).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  requestRemoval(second, { commit });
  dropPendingRemoval();
  vi.runAllTimers();
  expect(commit).toHaveBeenCalledTimes(1);
});

it('drops a pending toast when React unmounts the provider', () => {
  const { result, unmount } = renderHook(() => ({ history: useHistoryActions(), ids: useHiddenIds() }),
    { wrapper: HistoryProvider });
  act(() => requestRemoval(doc, { history: result.current.history, commit }));
  expect(result.current.ids.has('a')).toBe(true);
  unmount();
  expect(commit).not.toHaveBeenCalled();
  expect(getHiddenIds().size).toBe(0);
});

it.each(['drop', 'beforeunload', 'pagehide'])('keeps IndexedDB intact after %s and provider disposal', async event => {
  vi.resetModules();
  const pending = await import('../src/store/pendingRemoval');
  const remove = vi.fn(readerStorage.removeDocument);
  await readerStorage.saveDocument(doc, new Uint8Array([1]));
  pending.requestRemoval(doc, { history, commit: remove });
  expect(pending.getHiddenIds().has(doc.id)).toBe(true);
  if (event === 'drop') pending.dropPendingRemoval();
  else window.dispatchEvent(new Event(event));
  history.dispose();
  pending.dropPendingRemoval();
  expect(remove).not.toHaveBeenCalled();
  expect(await readerStorage.getDocument(doc.id)).toMatchObject(doc);
  expect(await readerStorage.getDocumentBytes(doc.id)).toEqual(new Uint8Array([1]));
});
