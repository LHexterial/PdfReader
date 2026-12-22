import { expect, it } from 'vitest';
import { buildWindows, captureWindows, layoutLeaves, reviveWindows, sanitizeSessionWindows, validateLayoutNode } from '../src/core/layouts/serialize';
import type { LayoutLeaf } from '../src/core/layouts/serialize';
import type { LayoutNode } from '../src/core/phase29Contracts';
import type { ReaderTab } from '../src/store/readerState';
import { listLeaves } from '../src/store/windowTree';

const leaf = (documentId: string, extra: Partial<LayoutLeaf> = {}): LayoutLeaf =>
  ({ kind: 'leaf', documentId, anchor: { page: 3, y: .25, x: .5 }, fitMode: 'fit-width', viewMode: 'single', rotation: 0, ...extra });
const split = (direction: 'vertical' | 'horizontal', ratio: number, first: LayoutNode, second: LayoutNode): LayoutNode =>
  ({ kind: 'split', direction, ratio, first, second });
const options = { document: () => ({ numPages: 9 }), cached: () => true, nextWindowSeq: 7, sequence: 5, defaults: { scale: 1.5, doublePageCover: true } };
const tabs = 'abcd'.split('').map(id => ({ tabId: 'tab-' + id, documentId: id }) as ReaderTab);

/** Every binary tree over these leaves, with alternating directions and uneven ratios. */
function shapes(leaves: LayoutNode[], depth = 0): LayoutNode[] {
  if (leaves.length === 1) return leaves;
  return leaves.slice(1).flatMap((_, i) => shapes(leaves.slice(0, i + 1), depth + 1).flatMap(first =>
    shapes(leaves.slice(i + 1), depth + 1).map(second => split(depth % 2 ? 'horizontal' : 'vertical', .3 + depth / 10, first, second))));
}

it('round-trips every split shape of one to four panes', () => {
  const leaves = [leaf('a'), leaf('b', { fitMode: 'manual', scale: 1.25, rotation: 90 }), leaf('c', { viewMode: 'double' }), leaf('a', { anchor: { page: 1, y: 0, x: .5 } })];
  const trees = [1, 2, 3, 4].flatMap(n => shapes(leaves.slice(0, n)));
  expect(trees).toHaveLength(1 + 1 + 2 + 5);
  for (const tree of trees) for (let activeLeaf = 0; activeLeaf < layoutLeaves(tree).length; activeLeaf++) {
    expect(validateLayoutNode(JSON.parse(JSON.stringify(tree)))).toEqual(tree);
    const windows = buildWindows({ tree, activeLeaf }, options)!;
    const ids = listLeaves(windows.tree).map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(windows.nextWindowSeq).toBe(7 + 2 * ids.length - 1);
    // Nothing has painted yet, so the panes still hold the positions they were given.
    expect(captureWindows({ tabs, windowTree: windows.tree, activeWindowId: windows.activeWindowId }, () => undefined)).toEqual({ tree, activeLeaf });
  }
});

it('saves the live reading line, clamps it, and leaves out a scale that the fit mode measures', () => {
  const { tree, activeWindowId } = buildWindows({ tree: split('vertical', .4, leaf('a', { scale: 9 }), leaf('b', { fitMode: 'manual', scale: 2 })), activeLeaf: 1 }, options)!;
  const saved = captureWindows({ tabs, windowTree: tree, activeWindowId }, (id) => id === activeWindowId ? { page: 6, y: 1.00004, x: -.2 } : undefined,
    id => id === 'a' ? [{ slot: 2, page: 4, y: .5 }] : [])!;
  const [a, b] = layoutLeaves(saved.tree);
  expect(a).not.toHaveProperty('scale');
  expect(a.placeholders).toEqual([{ slot: 2, page: 4, y: .5 }]);
  expect(b).toMatchObject({ anchor: { page: 6, y: 1 }, scale: 2 });
  expect(b.anchor).not.toHaveProperty('x');
  expect(b).not.toHaveProperty('placeholders');
  expect(sanitizeSessionWindows(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
});

it('refuses invalid input and more than four panes, clamps ratios and drops unknown fields', () => {
  const five = split('vertical', .5, split('vertical', .5, leaf('a'), leaf('b')), split('vertical', .5, leaf('c'), split('vertical', .5, leaf('d'), leaf('a'))));
  expect(validateLayoutNode(five)).toBeUndefined();
  for (const bad of [null, 'x', [], {}, { kind: 'leaf' }, { ...leaf('a'), documentId: ' ' }, { ...leaf('a'), anchor: { page: 0, y: 0 } },
    { ...leaf('a'), anchor: { page: 1, y: 2 } }, { ...leaf('a'), rotation: 45 }, { ...leaf('a'), scale: -1 },
    split('vertical', NaN, leaf('a'), leaf('b')), { ...split('vertical', .5, leaf('a'), leaf('b')), second: undefined }]) {
    expect(validateLayoutNode(bad)).toBeUndefined();
  }
  expect(validateLayoutNode({ ...split('vertical', .01, { ...leaf('a'), secret: 1 } as LayoutNode, leaf('b')), extra: 2 }))
    .toEqual(split('vertical', .18, leaf('a'), leaf('b')));
  expect(sanitizeSessionWindows({ tree: leaf('a'), activeLeaf: 1 })).toBeUndefined();
});

it('gives the room of a document that is gone to its neighbour, and holds the others behind the active pane', () => {
  const tree = split('vertical', .3, leaf('a'), split('horizontal', .6, leaf('b'), leaf('c')));
  const known = (...ids: string[]) => (id: string) => ids.includes(id) ? { numPages: 2 } : undefined;
  const pruned = buildWindows({ tree, activeLeaf: 1 }, { ...options, document: known('a', 'c') })!;
  expect(pruned.tree).toMatchObject({ kind: 'split', ratio: .3, first: { tabId: 'tab-a' }, second: { kind: 'leaf', tabId: 'tab-c', currentPage: 2 } });
  expect(findTab(pruned)).toBe('tab-a');
  expect(listLeaves(pruned.tree).every(({ waiting }) => waiting)).toBe(true);
  expect(buildWindows({ tree, activeLeaf: 0 }, { ...options, document: known() })).toBeUndefined();

  // The active file isn't here: the first one that is takes over. With none, nobody waits for a page.
  expect(findTab(buildWindows({ tree, activeLeaf: 0 }, { ...options, cached: id => id !== 'a' })!)).toBe('tab-b');
  const none = buildWindows({ tree, activeLeaf: 2 }, { ...options, cached: () => false })!;
  expect(findTab(none)).toBe('tab-c');
  expect(listLeaves(none.tree).some(({ waiting }) => waiting)).toBe(false);
  expect(listLeaves(none.tree).every(({ missing }) => missing)).toBe(true);
});

it('revives an earlier tree without the tabs closed since', () => {
  const { tree, activeWindowId } = buildWindows({ tree: split('vertical', .3, leaf('a'), leaf('b')), activeLeaf: 1 }, options)!;
  const all = reviveWindows(tree, activeWindowId, () => true, 40, 12)!;
  expect(all).toMatchObject({ activeWindowId, nextWindowSeq: 40, tree: { ratio: .3 } });
  expect(listLeaves(all.tree).map(({ id }) => id)).toEqual(listLeaves(tree).map(({ id }) => id));
  expect(listLeaves(all.tree)[0].navigation).toMatchObject({ sequence: 12, restoreViewport: true });
  expect(reviveWindows(tree, activeWindowId, id => id === 'tab-a', 40, 12)).toMatchObject({ tree: { kind: 'leaf', tabId: 'tab-a' } });
  expect(reviveWindows(tree, activeWindowId, () => false, 40, 12)).toBeUndefined();
});

function findTab({ tree, activeWindowId }: { tree: Parameters<typeof listLeaves>[0]; activeWindowId: string }) {
  return listLeaves(tree).find(({ id }) => id === activeWindowId)!.tabId;
}
