import type { FitMode, ReaderPreferences, Rotation, ViewMode } from '../types';
import type { NavigationHistory } from './navigationHistory';
import type { NavigationState, ReaderTab } from './readerState';

export type SplitDirection = 'vertical' | 'horizontal';
export type FocusDirection = 'left' | 'down' | 'up' | 'right';

export const MAX_WINDOWS = 4;
export const MIN_SPLIT_RATIO = 0.18;
export const MAX_SPLIT_RATIO = 0.82;

export interface ViewportAnchor {
  page: number;
  y: number;
  x: number;
  scrollTop?: number;
  scrollLeft?: number;
  layoutSignature?: string;
  /** Set only on a position restored from storage, where (page, y) is the 38% reading line. */
  resume?: boolean;
}

export interface WindowLeaf {
  kind: 'leaf';
  id: string;
  tabId: string;
  currentPage: number;
  effectiveScale: number;
  fitMode: FitMode;
  rotation: Rotation;
  viewMode: ViewMode;
  doublePageCover: boolean;
  viewport?: ViewportAnchor;
  navigation: NavigationState;
  history: NavigationHistory;
  /** Phase 29 R17 · restored, and held until the active pane has painted its first page. */
  waiting?: boolean;
  /** Restored from a desk layout or its Undo: the pane fades in, and no split art plays. */
  entering?: boolean;
  /** Restored for a file that wasn't on this device. */
  missing?: boolean;
}

export interface WindowSplit {
  kind: 'split';
  id: string;
  direction: SplitDirection;
  ratio: number;
  first: WindowNode;
  second: WindowNode;
}

export type WindowNode = WindowLeaf | WindowSplit;

export function createLeaf(
  id: string, tab: ReaderTab, preferences: Pick<ReaderPreferences, 'viewMode' | 'doublePageCover'>, sequence: number,
): WindowLeaf {
  return {
    kind: 'leaf',
    id,
    tabId: tab.tabId,
    currentPage: tab.currentPage,
    effectiveScale: tab.effectiveScale,
    fitMode: tab.fitMode,
    rotation: tab.rotation,
    viewMode: tab.viewMode ?? preferences.viewMode,
    doublePageCover: tab.doublePageCover ?? preferences.doublePageCover ?? false,
    viewport: tab.viewport,
    navigation: { sequence, matchId: null, instant: true, restoreViewport: true },
    history: tab.history,
  };
}

export function listLeaves(node: WindowNode | null): WindowLeaf[] {
  if (!node) return [];
  return node.kind === 'leaf' ? [node] : [...listLeaves(node.first), ...listLeaves(node.second)];
}

export function findLeaf(node: WindowNode | null, windowId: string): WindowLeaf | undefined {
  if (!node) return;
  return node.kind === 'leaf'
    ? (node.id === windowId ? node : undefined)
    : findLeaf(node.first, windowId) ?? findLeaf(node.second, windowId);
}

export function countLeaves(node: WindowNode | null): number {
  if (!node) return 0;
  return node.kind === 'leaf' ? 1 : countLeaves(node.first) + countLeaves(node.second);
}

function withChildren(node: WindowSplit, first: WindowNode, second: WindowNode): WindowSplit {
  return first === node.first && second === node.second ? node : { ...node, first, second };
}

function mapLeaves(node: WindowNode, update: (leaf: WindowLeaf) => WindowNode): WindowNode {
  if (node.kind === 'leaf') return update(node);
  return withChildren(node, mapLeaves(node.first, update), mapLeaves(node.second, update));
}

export function updateLeaf(node: WindowNode, windowId: string, updater: (leaf: WindowLeaf) => WindowLeaf): WindowNode {
  return mapLeaves(node, (leaf) => leaf.id === windowId ? updater(leaf) : leaf);
}

export function splitWindow(
  tree: WindowNode, targetId: string, direction: SplitDirection, newWindowId: string, newSplitId: string,
  nextSequence: number, maxWindows = MAX_WINDOWS,
): { tree: WindowNode; createdId: string | null } {
  if (countLeaves(tree) >= maxWindows) return { tree, createdId: null };
  const nextTree = mapLeaves(tree, (leaf) => leaf.id === targetId ? {
    kind: 'split',
    id: newSplitId,
    direction,
    ratio: 0.5,
    first: leaf,
    second: {
      ...leaf,
      id: newWindowId,
      waiting: undefined,
      entering: undefined,
      navigation: { sequence: nextSequence, matchId: null, instant: true, restoreViewport: true },
    },
  } : leaf);
  return { tree: nextTree, createdId: nextTree === tree ? null : newWindowId };
}

function firstLeaf(tree: WindowNode): WindowLeaf {
  return tree.kind === 'leaf' ? tree : firstLeaf(tree.first);
}

export function closeWindow(
  tree: WindowNode, targetId: string,
): { tree: WindowNode; nextActiveId: string; closed: boolean } {
  if (tree.kind === 'leaf') return { tree, nextActiveId: tree.id, closed: false };
  if (tree.first.kind === 'leaf' && tree.first.id === targetId) {
    return { tree: tree.second, nextActiveId: firstLeaf(tree.second).id, closed: true };
  }
  if (tree.second.kind === 'leaf' && tree.second.id === targetId) {
    return { tree: tree.first, nextActiveId: firstLeaf(tree.first).id, closed: true };
  }
  const first = closeWindow(tree.first, targetId);
  if (first.closed) return { ...first, tree: { ...tree, first: first.tree } };
  const second = closeWindow(tree.second, targetId);
  if (second.closed) return { ...second, tree: { ...tree, second: second.tree } };
  return { tree, nextActiveId: firstLeaf(tree).id, closed: false };
}

export function onlyWindow(tree: WindowNode, keepId: string): WindowNode {
  return findLeaf(tree, keepId) ?? tree;
}

function mapSplits(tree: WindowNode, update: (split: WindowSplit) => WindowSplit): WindowNode {
  if (tree.kind === 'leaf') return tree;
  return update(withChildren(tree, mapSplits(tree.first, update), mapSplits(tree.second, update)));
}

export function resizeSplit(tree: WindowNode, splitId: string, ratio: number): WindowNode {
  if (Number.isNaN(ratio)) return tree;
  const clamped = Math.max(MIN_SPLIT_RATIO, Math.min(MAX_SPLIT_RATIO, ratio));
  return mapSplits(tree, (split) => split.id === splitId && split.ratio !== clamped ? { ...split, ratio: clamped } : split);
}

export function equalizeSplits(tree: WindowNode): WindowNode {
  return mapSplits(tree, (split) => split.ratio === 0.5 ? split : { ...split, ratio: 0.5 });
}

interface LeafRect {
  id: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function computeLeafRects(tree: WindowNode): LeafRect[] {
  const rects: LeafRect[] = [];
  function visit(node: WindowNode, left: number, top: number, right: number, bottom: number) {
    if (node.kind === 'leaf') {
      rects.push({ id: node.id, left, top, right, bottom });
    } else if (node.direction === 'vertical') {
      const split = left + (right - left) * node.ratio;
      visit(node.first, left, top, split, bottom);
      visit(node.second, split, top, right, bottom);
    } else {
      const split = top + (bottom - top) * node.ratio;
      visit(node.first, left, top, right, split);
      visit(node.second, left, split, right, bottom);
    }
  }
  visit(tree, 0, 0, 1, 1);
  return rects;
}

export function findDirectionalNeighbor(tree: WindowNode, fromId: string, direction: FocusDirection): string | null {
  const rects = computeLeafRects(tree);
  const from = rects.find((rect) => rect.id === fromId);
  if (!from) return null;
  const horizontal = direction === 'left' || direction === 'right';
  const forward = direction === 'right' || direction === 'down';
  const [start, end, crossStart, crossEnd] = horizontal
    ? ['left', 'right', 'top', 'bottom'] as const : ['top', 'bottom', 'left', 'right'] as const;
  const epsilon = 1e-9;
  const candidates = rects.flatMap((rect) => {
    const gap = forward ? rect[start] - from[end] : from[start] - rect[end];
    if (rect === from || gap < -epsilon) return [];
    const overlap = Math.min(rect[crossEnd], from[crossEnd]) - Math.max(rect[crossStart], from[crossStart]);
    const distance = Math.hypot(
      rect.left + rect.right - from.left - from.right,
      rect.top + rect.bottom - from.top - from.bottom,
    );
    return [{ id: rect.id, aligned: Number(overlap > epsilon), gap, distance }];
  });
  candidates.sort((a, b) => b.aligned - a.aligned
    || (Math.abs(a.gap - b.gap) > epsilon ? a.gap - b.gap : a.distance - b.distance));
  return candidates[0]?.id ?? null;
}

export function cycleWindow(tree: WindowNode, fromId: string, step: 1 | -1): string | null {
  const leaves = listLeaves(tree);
  const index = leaves.findIndex((leaf) => leaf.id === fromId);
  if (index < 0 || leaves.length < 2) return null;
  return leaves[(index + step + leaves.length) % leaves.length].id;
}

export function replaceClosedTabInTree(
  tree: WindowNode, closedTabId: string, fallbackTab: ReaderTab, nextSequence: number,
): WindowNode {
  return mapLeaves(tree, (leaf) => leaf.tabId === closedTabId
    ? createLeaf(leaf.id, fallbackTab, leaf, nextSequence) : leaf);
}
