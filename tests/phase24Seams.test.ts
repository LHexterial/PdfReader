// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { DEFAULT_PREFERENCES, resolveAmbience } from '../src/store/readerState';
import { openCite, closeCite, useCiteRequest } from '../src/store/citeView';
import { openFigures, usePagesView, registerSidebarWriter } from '../src/store/pagesView';
import { useLit, publishLit } from '../src/store/lampLit';
import { startSkim, endSkim, getSkim, toggleSkim, useSkimming } from '../src/store/skimView';
import {
  navigateMarginNotes, registerMarginNavigator, registerSelectionNote, runSelectionNote,
  requestMarginEditor, takeMarginEditorRequest, useMarginEditorRequest, toggleMarginNotes, registerPreferenceWriter,
} from '../src/store/marginNotesView';
import { createHistoryStore } from '../src/store/useHistoryStore';
import { createAnnotationStore } from '../src/store/useAnnotationStore';
import { getPeekState, pinPeek, sameSubject, setPinnedFollow, showPeek, clearPeeks } from '../src/store/usePeekStore';

it('restores the cleared comment through the toast action and reload', async () => {
  const history = createHistoryStore();
  history.setActiveDocument('a');
  const store = createAnnotationStore(history);
  await store.openDocument('a');
  const record = await store.create({ documentId: 'a', pageNumber: 1, kind: 'highlight', color: 'amber',
    quote: 'a', rects: [{ x: 0, y: 0, width: .1, height: .1 }], comment: 'original' });
  await store.update(record!, { comment: '' }, { toast: { key: 'margin.cleared' } });
  expect(store.getSnapshot().annotations[0].comment).toBe('');
  const toast = history.getSnapshot().toast!;
  expect(toast.key).toBe('margin.cleared');
  toast.action!.onAction();
  await vi.waitFor(() => expect(store.getSnapshot().annotations[0].comment).toBe('original'));
  await store.reload();
  expect(store.getSnapshot().annotations[0].comment).toBe('original');
  store.dispose();
  history.dispose();
});

it('distinguishes reference keys and updates pinned follow', () => {
  const subject = { kind: 'internal', target: { pageNumber: 2 }, sourcePage: 1 } as const;
  expect(sameSubject(subject, { ...subject, referenceKey: 'r' })).toBe(false);
  showPeek({ windowId: 'w', docInstance: 1, trigger: 'focus', subject,
    anchor: { top: 1, left: 1, bottom: 2, right: 2, width: 1, height: 1 } });
  setPinnedFollow(pinPeek({ x: 1, y: 1, width: 300 })!, false);
  expect(getPeekState().pinned[0].follow).toBe(false);
  clearPeeks();
});

it.each([false, true])('restores ticks with storage blocked = %s', blocked => {
  const ambience = resolveAmbience({});
  let prefs = { ...DEFAULT_PREFERENCES };
  prefs.ambience = { ...ambience, paper: { ...ambience.paper, marginNotes: 'ticks' } };
  const remove = registerPreferenceWriter(() => prefs, patch => { prefs = { ...prefs, ...patch }; });
  if (blocked) vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error(); });
  try {
    localStorage.clear();
    toggleMarginNotes();
    expect(prefs.ambience?.paper?.marginNotes).toBe('off');
    if (!blocked) expect(localStorage.getItem('lexipdf-last-margin-mode')).toBe('ticks');
    toggleMarginNotes();
    expect(prefs.ambience?.paper?.marginNotes).toBe('ticks');
  } finally {
    remove();
    vi.restoreAllMocks();
  }
});

function reader() {
  const node = document.createElement('div');
  node.className = 'reader-scroll';
  node.dataset.windowId = 'a';
  document.body.append(node);
  return node;
}

it('restores previous navigation and selection handlers on unregister', () => {
  const node = reader();
  const a = vi.fn(() => true);
  const b = vi.fn(() => false);
  const old = registerMarginNavigator('a', { step: a });
  const current = registerMarginNavigator('a', { step: b });
  const other = registerMarginNavigator('b', { step: a });
  const first = registerSelectionNote(a);
  const last = registerSelectionNote(b);
  expect(navigateMarginNotes(1)).toBe(false);
  expect(runSelectionNote()).toBe(false);
  expect(b).toHaveBeenCalledTimes(2);
  current();
  last();
  expect(navigateMarginNotes(-1)).toBe(true);
  expect(a).toHaveBeenCalledWith(-1);
  expect(runSelectionNote()).toBe(true);
  old();
  other();
  first();
  expect(navigateMarginNotes(1)).toBe(false);
  expect(runSelectionNote()).toBe(false);
  node.remove();
});

it('toggles skim on the active reader and ends on shell notification of pane change', () => {
  const node = reader();
  const hook = renderHook(() => [useSkimming(), useSkimming('a')]);
  act(() => toggleSkim(undefined));
  expect(hook.result.current).toEqual([true, true]);
  act(() => toggleSkim('a'));
  expect(getSkim()).toBeNull();
  act(() => startSkim('a'));
  node.dataset.windowId = 'b';
  act(endSkim);
  expect(hook.result.current).toEqual([false, false]);
  hook.unmount();
  node.remove();
});

it('opens filtered figures for one document', () => {
  const write = vi.fn();
  const remove = registerSidebarWriter(() => 'a', write);
  const hook = renderHook(() => [usePagesView('a'), usePagesView('b')]);
  act(() => openFigures({ filter: 'table' }));
  expect(write).toHaveBeenCalledWith({ leftSidebarOpen: true, leftTab: 'thumbnails' });
  expect(hook.result.current).toEqual([{ mode: 'figures', filter: 'table' }, { mode: 'pages', filter: 'all' }]);
  remove();
  hook.unmount();
});

it('distinguishes repeated cite and editor requests, ignoring stale takes', () => {
  const hook = renderHook(() => ({ cite: useCiteRequest(), edit: useMarginEditorRequest() }));
  const open = () => { openCite('a'); requestMarginEditor('b'); };
  act(open);
  const first = hook.result.current;
  act(open);
  act(() => takeMarginEditorRequest(first.edit!.nonce));
  expect(hook.result.current.edit!.nonce).toBeGreaterThan(first.edit!.nonce);
  expect(hook.result.current.cite!.nonce).toBeGreaterThan(first.cite!.nonce);
  act(() => { closeCite(); takeMarginEditorRequest(hook.result.current.edit!.nonce); });
  expect(hook.result.current).toStrictEqual({ cite: undefined, edit: undefined });
  hook.unmount();
});

it('publishes stable pane-local lamp coordinates and clears them', () => {
  const hook = renderHook(() => [useLit('a'), useLit('b')]);
  const lit = { page: 2, top: .1, bottom: .2 };
  act(() => publishLit('b', lit));
  expect(hook.result.current).toEqual([null, lit]);
  act(() => publishLit('b', { ...lit }));
  expect(hook.result.current[1]).toBe(lit);
  act(() => publishLit('b', null));
  expect(hook.result.current).toEqual([null, null]);
  hook.unmount();
});
