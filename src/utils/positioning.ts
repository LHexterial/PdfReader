import type { AnchorRect } from '../types';

interface Size { width: number; height: number }
interface Viewport extends Size { left?: number; top?: number }

export function positionPopover(anchor: AnchorRect, card: Size, viewport: Viewport, gap = 10, margin = 8) {
  const originX = viewport.left ?? 0;
  const originY = viewport.top ?? 0;
  const insetX = Math.min(margin, viewport.width / 2);
  const insetY = Math.min(margin, viewport.height / 2);
  const maxWidth = Math.max(0, viewport.width - insetX * 2);
  const maxHeight = Math.max(0, viewport.height - insetY * 2);
  const width = Math.min(card.width, maxWidth);
  const height = Math.min(card.height, maxHeight);
  const minLeft = originX + insetX;
  const minTop = originY + insetY;
  const maxTop = minTop + maxHeight - height;
  const left = Math.max(minLeft, Math.min(anchor.left + (anchor.width - width) / 2, minLeft + maxWidth - width));
  const above = anchor.top - gap - height;
  const below = anchor.bottom + gap;
  const placement = above >= minTop || (below > maxTop && anchor.top - minTop >= minTop + maxHeight - anchor.bottom)
    ? 'above' : 'below';
  const top = Math.max(minTop, Math.min(placement === 'above' ? above : below, maxTop));
  return { top, left, maxWidth, maxHeight, placement };
}


/** Floating panels should anchor to their layout size while their entrance transforms are running. */
export function panelSize(node: HTMLElement): Size {
  return node.offsetWidth && node.offsetHeight
    ? { width: node.offsetWidth, height: node.offsetHeight }
    : node.getBoundingClientRect();
}
