import { describe, expect, it } from 'vitest';
import { createHistory } from '../src/store/navigationHistory';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { ReaderTab } from '../src/store/readerState';
import {
  closeWindow, computeLeafRects, countLeaves, createLeaf, cycleWindow, equalizeSplits, findDirectionalNeighbor,
  findLeaf, listLeaves, MAX_SPLIT_RATIO, MAX_WINDOWS, MIN_SPLIT_RATIO, onlyWindow, replaceClosedTabInTree,
  resizeSplit, splitWindow, updateLeaf,
} from '../src/store/windowTree';
import type { SplitDirection, WindowNode, WindowSplit } from '../src/store/windowTree';

const viewport = { page: 3, y: 0.425, x: 0.7, scrollTop: 2298.25, scrollLeft: 182.5, layoutSignature: 'layout-a' };

function tab(tabId = 'tab-a'): ReaderTab {
  return {
    tabId, documentId: tabId, docMeta: { id: tabId, name: 'test.pdf', size: 10, numPages: 6, lastPage: 3, lastOpenedAt: 0 },
    currentPage: 3, effectiveScale: 1.7, fitMode: 'manual', rotation: 90, viewMode: 'double', doublePageCover: true,
    viewport, history: createHistory(3), runtime: null, lastActiveAt: 0,
    search: { searchQuery: '', searchMatches: [], activeMatchIndex: -1, isSearching: false, searchError: null },
  };
}

function add(tree: WindowNode, target: string, direction: SplitDirection, id: string) {
  return splitWindow(tree, target, direction, id, `split-${id}`, 10).tree;
}

const first = Object.freeze(createLeaf('a', tab(), DEFAULT_PREFERENCES, 4));
const pair = add(first, 'a', 'vertical', 'b') as WindowSplit;
const lShape = add(pair, 'b', 'horizontal', 'c') as WindowSplit;
const grid = add(lShape, 'a', 'horizontal', 'd') as WindowSplit;

describe('window tree', () => {
  it('creates a leaf with the buffer view, history, and a restoration navigation', () => {
    expect(first).toEqual({
      kind: 'leaf', id: 'a', tabId: 'tab-a', currentPage: 3, effectiveScale: 1.7,
      fitMode: 'manual', rotation: 90, viewMode: 'double', doublePageCover: true, viewport,
      history: createHistory(3), navigation: { sequence: 4, matchId: null, instant: true, restoreViewport: true },
    });
    const legacy = { ...tab(), viewMode: undefined, doublePageCover: undefined, viewport: undefined };
    expect(createLeaf('legacy', legacy, DEFAULT_PREFERENCES, 0)).toMatchObject({ viewMode: 'single', doublePageCover: false });
  });

  it('lists, finds, counts, and immutably updates leaves in tree order', () => {
    expect(listLeaves(null)).toEqual([]);
    expect(findLeaf(null, 'a')).toBeUndefined();
    expect(countLeaves(null)).toBe(0);
    expect(listLeaves(grid).map(({ id }) => id)).toEqual(['a', 'd', 'b', 'c']);
    expect(findLeaf(grid, 'a')).toBe(first);
    expect(findLeaf(grid, 'missing')).toBeUndefined();
    expect(countLeaves(grid)).toBe(4);
    const updated = updateLeaf(grid, 'c', (leaf) => ({ ...leaf, currentPage: 5 })) as WindowSplit;
    expect(updated.first).toBe(grid.first);
    expect(findLeaf(updated, 'c')?.currentPage).toBe(5);
    expect(findLeaf(grid, 'c')?.currentPage).toBe(3);
    expect(updateLeaf(grid, 'missing', (leaf) => leaf)).toBe(grid);
  });

  it('splits beside and below the target, cloning its view and capping the number of windows', () => {
    const target = { ...first, navigation: { sequence: 4, matchId: 'search' } };
    const { tree, createdId } = splitWindow(target, 'a', 'vertical', 'b', 'split-b', 5);
    expect(createdId).toBe('b');
    expect(tree).toEqual({
      kind: 'split', id: 'split-b', direction: 'vertical', ratio: 0.5, first: target,
      second: { ...target, id: 'b', navigation: { sequence: 5, matchId: null, instant: true, restoreViewport: true } },
    });
    expect((tree as WindowSplit).first).toBe(target);
    expect(lShape.second).toMatchObject({
      direction: 'horizontal', ratio: 0.5, first: { id: 'b' }, second: { id: 'c', viewport },
    });
    expect(countLeaves(grid)).toBe(MAX_WINDOWS);
    expect(splitWindow(grid, 'a', 'vertical', 'e', 'split-e', 11)).toEqual({ tree: grid, createdId: null });
    expect(splitWindow(pair, 'missing', 'vertical', 'e', 'split-e', 11)).toEqual({ tree: pair, createdId: null });
    expect(splitWindow(pair, 'a', 'vertical', 'e', 'split-e', 11, 2).tree).toBe(pair);
    expect(splitWindow(grid, 'c', 'vertical', 'e', 'split-e', 11, 5).createdId).toBe('e');
  });

  it('collapses the immediate parent on close and focuses the surviving sibling or its first leaf', () => {
    const nested = closeWindow(grid, 'c');
    expect(nested).toMatchObject({ closed: true, nextActiveId: 'b', tree: { second: { id: 'b' } } });
    expect((nested.tree as WindowSplit).first).toBe(grid.first);
    expect(closeWindow(lShape, 'a')).toEqual({ tree: lShape.second, closed: true, nextActiveId: 'b' });
    expect(closeWindow(pair, 'b')).toEqual({ tree: first, closed: true, nextActiveId: 'a' });
    expect(closeWindow(first, 'a')).toEqual({ tree: first, closed: false, nextActiveId: 'a' });
    expect(closeWindow(grid, 'missing').tree).toBe(grid);
  });

  it('keeps the chosen window and leaves unknown IDs alone', () => {
    expect(onlyWindow(grid, 'c')).toBe(findLeaf(grid, 'c'));
    expect(onlyWindow(grid, 'missing')).toBe(grid);
  });

  it('clamps resize ratios and resets every nested ratio on equalize', () => {
    const larger = resizeSplit(grid, 'split-b', 2) as WindowSplit;
    expect(larger.ratio).toBe(MAX_SPLIT_RATIO);
    expect(larger.first).toBe(grid.first);
    const smaller = resizeSplit(larger, 'split-c', 0) as WindowSplit;
    expect((smaller.second as WindowSplit).ratio).toBe(MIN_SPLIT_RATIO);
    const equalized = equalizeSplits(smaller) as WindowSplit;
    expect(equalized).toEqual(grid);
    expect(equalized.first).toBe(grid.first);
    expect(equalizeSplits(grid)).toBe(grid);
    expect(resizeSplit(grid, 'split-b', NaN)).toBe(grid);
    expect(resizeSplit(grid, 'missing', 0.75)).toBe(grid);
  });

  it('computes normalized rectangles from nested split ratios', () => {
    const resized = resizeSplit(resizeSplit(lShape, 'split-b', 0.6), 'split-c', 0.25);
    expect(computeLeafRects(resized)).toEqual([
      { id: 'a', left: 0, top: 0, right: 0.6, bottom: 1 },
      { id: 'b', left: 0.6, top: 0, right: 1, bottom: 0.25 },
      { id: 'c', left: 0.6, top: 0.25, right: 1, bottom: 1 },
    ]);
  });

  it('moves h/j/k/l between adjacent panes and stops at the workspace edges', () => {
    expect(findDirectionalNeighbor(pair, 'a', 'right')).toBe('b');
    expect(findDirectionalNeighbor(pair, 'b', 'left')).toBe('a');
    expect(findDirectionalNeighbor(pair, 'b', 'down')).toBeNull();
    expect(findDirectionalNeighbor(lShape, 'c', 'left')).toBe('a');
    expect(findDirectionalNeighbor(lShape, 'b', 'down')).toBe('c');
    expect(findDirectionalNeighbor(lShape, 'c', 'up')).toBe('b');
    expect(findDirectionalNeighbor(resizeSplit(lShape, 'split-c', 0.25), 'a', 'right')).toBe('c');
    expect(findDirectionalNeighbor(grid, 'a', 'right')).toBe('b');
    expect(findDirectionalNeighbor(grid, 'a', 'down')).toBe('d');
    expect(findDirectionalNeighbor(grid, 'c', 'left')).toBe('d');
    expect(findDirectionalNeighbor(grid, 'c', 'up')).toBe('b');
    expect(findDirectionalNeighbor(grid, 'a', 'up')).toBeNull();
    expect(findDirectionalNeighbor(grid, 'missing', 'right')).toBeNull();
  });

  it('prioritizes perpendicular overlap, then the shortest edge gap and closest center', () => {
    const columns = add(add(pair, 'b', 'vertical', 'c'), 'b', 'horizontal', 'd');
    expect(findDirectionalNeighbor(columns, 'a', 'right')).toBe('b');
    expect(findDirectionalNeighbor(columns, 'b', 'right')).toBe('c');
    const asymmetric = resizeSplit(resizeSplit(grid, 'split-d', 0.82), 'split-c', 0.82);
    expect(findDirectionalNeighbor(asymmetric, 'a', 'right')).toBe('b');
    expect(findDirectionalNeighbor(asymmetric, 'd', 'right')).toBe('c');
  });

  it('cycles in depth-first order, wrapping in both directions', () => {
    expect(cycleWindow(grid, 'a', 1)).toBe('d');
    expect(cycleWindow(grid, 'c', 1)).toBe('a');
    expect(cycleWindow(grid, 'a', -1)).toBe('c');
    expect(cycleWindow(grid, 'b', -1)).toBe('d');
    expect(cycleWindow(grid, 'missing', 1)).toBeNull();
    expect(cycleWindow(first, 'a', 1)).toBeNull();
  });

  it('replaces every occurrence of a closed buffer while preserving unaffected leaves and split geometry', () => {
    const other = updateLeaf(grid, 'b', (leaf) => ({ ...leaf, tabId: 'other' }));
    const fallback = { ...tab('fallback'), currentPage: 5, viewport: { ...viewport, page: 5 }, history: createHistory(5) };
    const replaced = replaceClosedTabInTree(other, 'tab-a', fallback, 42);
    expect(computeLeafRects(replaced)).toEqual(computeLeafRects(other));
    expect(findLeaf(replaced, 'b')).toBe(findLeaf(other, 'b'));
    for (const id of ['a', 'd', 'c']) {
      expect(findLeaf(replaced, id)).toEqual(createLeaf(id, fallback, DEFAULT_PREFERENCES, 42));
    }
    expect(replaceClosedTabInTree(replaced, 'missing', fallback, 43)).toBe(replaced);
  });
});
