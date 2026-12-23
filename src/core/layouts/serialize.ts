import type { ReaderState, RestoredWindows } from '../../store/readerState';
import { createHistory } from '../../store/navigationHistory';
import { listLeaves, MAX_SPLIT_RATIO, MAX_WINDOWS, MIN_SPLIT_RATIO } from '../../store/windowTree';
import type { WindowLeaf, WindowNode } from '../../store/windowTree';
import type { PdfDocumentMeta } from '../../types';
import type { LayoutNode, LeafAnchor, TabSessionWindows, ValidateLayoutNode } from '../phase29Contracts';

export type LayoutLeaf = Extract<LayoutNode, { kind: 'leaf' }>;
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const fraction = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 1;
const pageNumber = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

function leaf(raw: Record<string, unknown>): LayoutLeaf | undefined {
  const { documentId, anchor, fitMode, scale, viewMode, rotation, placeholders } = raw;
  if (typeof documentId !== 'string' || !documentId.trim() || !object(anchor)
    || !pageNumber(anchor.page) || !fraction(anchor.y) || (anchor.x !== undefined && !fraction(anchor.x))
    || (fitMode !== 'manual' && fitMode !== 'fit-width' && fitMode !== 'fit-page')
    || (scale !== undefined && (typeof scale !== 'number' || !Number.isFinite(scale) || scale <= 0))
    || (viewMode !== 'single' && viewMode !== 'double')
    || (rotation !== 0 && rotation !== 90 && rotation !== 180 && rotation !== 270)) return;
  const result: LayoutLeaf = {
    kind: 'leaf', documentId, fitMode, viewMode, rotation,
    anchor: { page: anchor.page, y: anchor.y, ...(anchor.x !== undefined ? { x: anchor.x } : {}) },
  };
  if (scale !== undefined) result.scale = scale;
  if (placeholders !== undefined) {
    if (!Array.isArray(placeholders) || placeholders.length > 3) return;
    result.placeholders = [];
    for (const item of placeholders) {
      if (!object(item)) return;
      const { slot, page, y } = item;
      if ((slot !== 1 && slot !== 2 && slot !== 3) || !pageNumber(page) || !fraction(y)
        || result.placeholders.some(mark => mark.slot === slot)) return;
      result.placeholders.push({ slot, page, y });
    }
  }
  return result;
}

// A binary tree with n leaves has n - 1 splits. Check the split budget before
// descending so a malformed, deeply nested import cannot exhaust the stack.
export const validateLayoutNode: ValidateLayoutNode = (raw, maxLeaves = MAX_WINDOWS) => {
  if (!Number.isInteger(maxLeaves) || maxLeaves < 1) return;
  let splits = Math.min(maxLeaves, MAX_WINDOWS) - 1;
  function visit(node: unknown): LayoutNode | undefined {
    if (!object(node)) return;
    if (node.kind === 'leaf') return leaf(node);
    const { direction, ratio } = node;
    if (node.kind !== 'split' || splits-- <= 0 || (direction !== 'vertical' && direction !== 'horizontal')
      || typeof ratio !== 'number' || !Number.isFinite(ratio)) return;
    const first = visit(node.first);
    const second = first && visit(node.second);
    if (first && second) return { kind: 'split', direction, first, second,
      ratio: Math.max(MIN_SPLIT_RATIO, Math.min(MAX_SPLIT_RATIO, ratio)) };
  }
  return visit(raw);
};

/** Depth-first, the order `activeLeaf` counts in. */
export function layoutLeaves(tree: LayoutNode): LayoutLeaf[] {
  return tree.kind === 'leaf' ? [tree] : [...layoutLeaves(tree.first), ...layoutLeaves(tree.second)];
}

export function sanitizeSessionWindows(raw: unknown): TabSessionWindows | undefined {
  if (!object(raw)) return;
  const { activeLeaf } = raw;
  const tree = validateLayoutNode(raw.tree);
  if (tree && typeof activeLeaf === 'number' && Number.isInteger(activeLeaf)
    && activeLeaf >= 0 && activeLeaf < layoutLeaves(tree).length) return { tree, activeLeaf };
}

const round = (value: number) => Math.round(value * 10_000) / 10_000;

/**
 * The open windows as a `LayoutNode` tree. `read` gives a pane's live reading line (R16). A pane that never painted
 * keeps the position it was restored with.
 */
export function captureWindows(
  { tabs, windowTree, activeWindowId }: Pick<ReaderState, 'tabs' | 'windowTree' | 'activeWindowId'>,
  read: (windowId: string, tabId: string) => LeafAnchor | undefined,
  placeholders?: (documentId: string) => LayoutLeaf['placeholders'],
): TabSessionWindows | undefined {
  if (!windowTree) return;
  const documents = new Map(tabs.map(({ tabId, documentId }) => [tabId, documentId]));
  function visit(node: WindowNode): LayoutNode | undefined {
    if (node.kind === 'split') {
      const first = visit(node.first);
      const second = visit(node.second);
      return first && second && { kind: 'split', direction: node.direction, ratio: node.ratio, first, second };
    }
    const documentId = documents.get(node.tabId);
    if (!documentId) return;
    const { viewport, currentPage, fitMode, effectiveScale, viewMode, rotation } = node;
    const { page, y, x } = read(node.id, node.tabId)
      ?? (viewport?.resume ? viewport : { page: currentPage, y: 0 });
    const marks = placeholders?.(documentId);
    return {
      kind: 'leaf', documentId, fitMode, viewMode, rotation,
      anchor: { page, y: round(Math.max(0, Math.min(1, y))), ...(x !== undefined && fraction(x) ? { x: round(x) } : {}) },
      // The other two modes measure their own scale.
      ...(fitMode === 'manual' ? { scale: effectiveScale } : {}),
      ...(marks?.length ? { placeholders: marks } : {}),
    };
  }
  const tree = visit(windowTree);
  const activeLeaf = listLeaves(windowTree).findIndex(({ id }) => id === activeWindowId);
  if (tree && activeLeaf >= 0) return { tree, activeLeaf };
}

/** Drops the leaves `update` returns nothing for. Their sibling takes the room. */
function pruneWindows(node: WindowNode, update: (leaf: WindowLeaf) => WindowLeaf | undefined): WindowNode | undefined {
  if (node.kind === 'leaf') return update(node);
  const first = pruneWindows(node.first, update);
  const second = pruneWindows(node.second, update);
  return first && second ? { ...node, first, second } : first ?? second;
}

/** A pane only waits behind an active pane that is going to paint. */
function finish(tree: WindowNode | undefined, activeId: string | undefined, nextWindowSeq: number): RestoredWindows | undefined {
  if (!tree) return;
  const leaves = listLeaves(tree);
  const active = leaves.find(({ id, missing }) => id === activeId && !missing) ?? leaves.find(({ missing }) => !missing);
  return {
    tree: active ? tree : pruneWindows(tree, leaf => ({ ...leaf, waiting: undefined }))!,
    activeWindowId: (active ?? leaves.find(({ id }) => id === activeId) ?? leaves[0]).id,
    nextWindowSeq,
  };
}

interface BuildOptions {
  /** A leaf whose document isn't found is left out. */
  document: (id: string) => Pick<PdfDocumentMeta, 'numPages' | 'scale'> | undefined;
  cached: (id: string) => boolean;
  /** Replaces the saved position, for layouts that don't remember one. */
  position?: (id: string) => LeafAnchor | undefined;
  nextWindowSeq: number;
  sequence: number;
  defaults: { scale: number; doublePageCover?: boolean };
  entering?: boolean;
}

/** A saved tree as windows with new ids. Every pane but the active one waits for its first page (R17). */
export function buildWindows(saved: TabSessionWindows, options: BuildOptions): RestoredWindows | undefined {
  const { document, cached, position, sequence, defaults, entering } = options;
  let next = options.nextWindowSeq;
  const ids: string[] = [];
  function visit(node: LayoutNode): WindowNode {
    if (node.kind === 'split') {
      const id = `split-${next++}`;
      return { ...node, id, first: visit(node.first), second: visit(node.second) };
    }
    const { documentId, fitMode, rotation, viewMode } = node;
    const id = `window-${next++}`;
    ids.push(id);
    const meta = document(documentId);
    const { page, y, x = .5 } = position ? position(documentId) ?? { page: 1, y: 0 } : node.anchor;
    const currentPage = Math.min(page, meta?.numPages ?? page);
    return {
      kind: 'leaf', id, tabId: `tab-${documentId}`, currentPage, fitMode, rotation, viewMode,
      effectiveScale: node.scale ?? meta?.scale ?? defaults.scale,
      doublePageCover: defaults.doublePageCover ?? false,
      viewport: { page: currentPage, y, x, resume: true },
      navigation: { sequence, matchId: null, instant: true, restoreViewport: true },
      history: createHistory(currentPage),
      waiting: true, ...(entering ? { entering } : {}), ...(cached(documentId) ? {} : { missing: true }),
    };
  }
  const known = new Set(layoutLeaves(saved.tree).map(({ documentId }) => documentId).filter(document).map(id => `tab-${id}`));
  const tree = pruneWindows(visit(saved.tree), leaf => known.has(leaf.tabId) ? leaf : undefined);
  return finish(tree, ids[saved.activeLeaf], next);
}

/** Puts back an earlier tree for Undo, without the panes whose tab has been closed since. */
export function reviveWindows(
  tree: WindowNode, activeWindowId: string | null, open: (tabId: string) => boolean, nextWindowSeq: number, sequence: number,
): RestoredWindows | undefined {
  return finish(pruneWindows(tree, leaf => open(leaf.tabId) ? {
    ...leaf, waiting: true, entering: true,
    navigation: { sequence, matchId: null, instant: true, restoreViewport: true },
  } : undefined), activeWindowId ?? undefined, nextWindowSeq);
}
