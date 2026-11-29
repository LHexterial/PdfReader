import type { PDFDocumentProxy } from 'pdfjs-dist';
import { describe, expect, it } from 'vitest';
import { findMatches, indexText } from '../src/core/pdf/search';
import { initialState, readerReducer } from '../src/store/readerState';
import type { OpenDocument } from '../src/store/readerState';

const opened: OpenDocument = {
  instance: 8,
  docMeta: { id: 'hash', name: 'test.pdf', numPages: 4, lastPage: 3, lastOpenedAt: 10, size: 10, scale: 1.4 },
  pdfDoc: {} as PDFDocumentProxy,
  rawBytes: new Uint8Array(),
  pages: [],
  outline: [],
};

describe('reader state', () => {
  it.each([[undefined, 2], [0, 1], [3.7, 4], [80, 50]])('hydrates zoom step %s as %s percent', (stored, expected) => {
    const state = readerReducer(initialState(), { type: 'hydrate', preferences: { zoomStepPercent: stored } });
    expect(state.preferences.zoomStepPercent).toBe(expected);
    expect(readerReducer(state, { type: 'preferences', patch: { theme: 'dark' } }).preferences.zoomStepPercent)
      .toBe(expected);
  });

  it('restores document progress and clears search when a document changes', () => {
    const querying = readerReducer(initialState(), { type: 'query', query: 'structure' });
    const state = readerReducer(querying, { type: 'opened', document: opened });
    expect(state).toMatchObject({
      currentPage: 3, effectiveScale: 1.4, preferences: { scale: 1.4 },
      searchQuery: '', searchMatches: [], activeMatchIndex: -1, isSearching: false,
    });
  });

  it('clamps page jumps and treats scroll tracking and explicit navigation differently', () => {
    const state = readerReducer(initialState(), { type: 'opened', document: opened });
    const jump = readerReducer(state, { type: 'go', page: 500 });
    expect(jump.currentPage).toBe(4);
    expect(jump.navigation.sequence).toBe(state.navigation.sequence + 1);
    const observed = readerReducer(jump, { type: 'visible', page: 2 });
    expect(observed.currentPage).toBe(2);
    expect(observed.navigation).toBe(jump.navigation);
    expect(readerReducer(observed, { type: 'go', page: 0 }).currentPage).toBe(1);
  });

  it('discards out-of-date search results and navigates to a selected match', () => {
    let state = readerReducer(initialState(), { type: 'opened', document: opened });
    state = readerReducer(state, { type: 'query', query: 'signal' });
    const matches = findMatches(indexText([{ str: 'A signal in context.' }]), 2, 'signal');
    expect(readerReducer(state, { type: 'results', query: 'signal', instance: 1, matches })).toBe(state);
    expect(readerReducer(state, { type: 'results', query: 'other', instance: 8, matches })).toBe(state);
    const found = readerReducer(state, { type: 'results', query: 'signal', instance: 8, matches });
    const selected = readerReducer(found, { type: 'match', index: 0 });
    expect(selected).toMatchObject({
      activeMatchIndex: 0, currentPage: 2, isSearching: false, navigation: { matchId: matches[0].id },
    });
    expect(readerReducer(selected, { type: 'match', index: 5 })).toBe(selected);
  });

  it('opens the navigation sidebar when selecting search and preserves the theme on close', () => {
    let state = readerReducer(initialState(), { type: 'preferences', patch: { theme: 'dark', leftSidebarOpen: false } });
    state = readerReducer(state, { type: 'left-tab', tab: 'search' });
    expect(state).toMatchObject({ leftTab: 'search', preferences: { leftSidebarOpen: true, theme: 'dark' } });
    expect(readerReducer(state, { type: 'closed' })).toMatchObject({
      opened: null, preferences: { theme: 'dark' },
    });
  });
});
