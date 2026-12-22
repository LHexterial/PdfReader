import { MAX_SPLIT_RATIO, MAX_WINDOWS, MIN_SPLIT_RATIO } from '../../store/windowTree';
import type { LayoutNode, TabSessionWindows, ValidateLayoutNode } from '../phase29Contracts';

type Leaf = Extract<LayoutNode, { kind: 'leaf' }>;
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const fraction = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 1;
const pageNumber = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

function leaf(raw: Record<string, unknown>): Leaf | undefined {
  const { documentId, anchor, fitMode, scale, viewMode, rotation, placeholders } = raw;
  if (typeof documentId !== 'string' || !documentId.trim() || !object(anchor)
    || !pageNumber(anchor.page) || !fraction(anchor.y) || (anchor.x !== undefined && !fraction(anchor.x))
    || (fitMode !== 'manual' && fitMode !== 'fit-width' && fitMode !== 'fit-page')
    || (scale !== undefined && (typeof scale !== 'number' || !Number.isFinite(scale) || scale <= 0))
    || (viewMode !== 'single' && viewMode !== 'double')
    || (rotation !== 0 && rotation !== 90 && rotation !== 180 && rotation !== 270)) return;
  const result: Leaf = {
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

function leafCount(tree: LayoutNode): number {
  return tree.kind === 'leaf' ? 1 : leafCount(tree.first) + leafCount(tree.second);
}

export function sanitizeSessionWindows(raw: unknown): TabSessionWindows | undefined {
  if (!object(raw)) return;
  const { activeLeaf } = raw;
  const tree = validateLayoutNode(raw.tree);
  if (tree && typeof activeLeaf === 'number' && Number.isInteger(activeLeaf)
    && activeLeaf >= 0 && activeLeaf < leafCount(tree)) return { tree, activeLeaf };
}
