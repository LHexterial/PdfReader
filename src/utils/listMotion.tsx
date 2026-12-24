import { Component } from 'react';
import type { RefObject } from 'react';
import { prefersReducedMotion } from './motion';
import { DURATION, EASING, exitDuration } from './motionTokens';

/** More rows than this coming or going at once (an import, a sync) just change: a crowd of moving rows explains nothing. */
export const MAX_MOVING_CHANGES = 8;
const LEAVING_TIMEOUT_MS = 600;
const SHIFT_PX = 4;

interface Place { node: HTMLElement; parent: HTMLElement; top: number; left: number; width: number; height: number; opacity: number }
type Places = Map<string, Place>;
interface Props {
  /** The element that holds every row. It needs `position: relative`. Rows need an opaque background, and may hold other
   *  rows; one that does needs `position: relative` and `isolation: isolate`. */
  root: RefObject<HTMLElement | null>;
  /** Changes whenever a row comes or goes. The rows themselves are the elements with a unique `data-row`. */
  order: readonly string[];
  /** Everything else that decides which rows show (document, filter, sort). A change here plays nothing. */
  view: string;
}

const running = new WeakMap<HTMLElement, Animation>();
const isRunning = (animation?: Animation) => animation?.playState === 'running' || Boolean(animation?.pending);
/** A row inside another goes and comes with it. */
const holder = (node: HTMLElement) => node.parentElement?.closest<HTMLElement>('[data-row]')?.dataset.row;
const translate = (x: number, y: number) => `translate3d(${x}px, ${y}px, 0)`;

function placeOf(node: HTMLElement): Place {
  const { top, left, width, height } = node.getBoundingClientRect();
  return { node, parent: node.parentElement!, top, left, width, height, opacity: isRunning(running.get(node)) ? Number(getComputedStyle(node).opacity) : 1 };
}

function play(node: HTMLElement, frames: Keyframe[], duration: number, easing: string, fill?: FillMode) {
  const animation = node.animate(frames, { duration, easing, fill });
  running.set(node, animation);
  void animation.finished.catch(() => undefined).finally(() => {
    if (running.get(node) === animation) running.delete(node);
  });
  return animation;
}

/** The browser would correct the scroll by itself, after the new positions are read and in a way of its own. Off for this change only. */
function holdScroll(scroller: HTMLElement) {
  scroller.style.overflowAnchor = 'none';
  const release = () => {
    cancelAnimationFrame(frame);
    scroller.style.overflowAnchor = '';
  };
  let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(release); });
  return release;
}

/** A card that lost a row is shorter at once. Its lower edge follows the rows up, so they don't stick out below it. */
function closeUp(card: HTMLElement, by: number) {
  const {
    backgroundColor, borderBottom, borderLeft, borderRight, borderBottomLeftRadius, borderBottomRightRadius, boxShadow,
    borderRightWidth, borderBottomWidth, borderLeftWidth,
  } = getComputedStyle(card);
  const edge = document.createElement('div');
  edge.setAttribute('aria-hidden', 'true');
  Object.assign(edge.style, {
    position: 'absolute', zIndex: '-1', boxSizing: 'border-box', pointerEvents: 'none',
    inset: `auto -${borderRightWidth} -${borderBottomWidth} -${borderLeftWidth}`,
    // Only the strip the card gave up and its corners, without its top: the shadow and highlight there would draw a line across the card.
    height: `calc(${by}px + 2 * ${borderBottomLeftRadius})`, maxHeight: '100%', clipPath: 'inset(2px -40px -40px)',
    backgroundColor, borderBottom, borderLeft, borderRight, borderBottomLeftRadius, borderBottomRightRadius, boxShadow,
  });
  card.append(edge);
  const done = () => edge.remove();
  void play(edge, [{ transform: translate(0, by) }, { transform: 'none' }], DURATION[2], EASING.standard).finished.then(done, done);
  setTimeout(done, LEAVING_TIMEOUT_MS);
}

/**
 * Phase 30 Wave B · a row that goes fades while the ones below close the gap; one that comes back opens it again.
 * The list is already in its final state when this plays, so nothing waits for it. Positions are the ones on screen,
 * mid-motion included, so a second change goes on from where the rows are. Renders nothing; put it beside the rows.
 */
export class ListMotion extends Component<Props> {
  private leaving: Places = new Map();
  private release = () => {};

  private rows(): Places {
    const nodes = this.props.root.current?.querySelectorAll<HTMLElement>('[data-row]') ?? [];
    return new Map(Array.from(nodes, (node) => [node.dataset.row!, placeOf(node)]));
  }

  override getSnapshotBeforeUpdate(previous: Props): Places | null {
    const { root, order, view } = this.props;
    if (previous.view !== view || !root.current) return null;
    if (previous.order.length === order.length && previous.order.every((id, i) => id === order[i])) return null;
    return this.rows();
  }

  override componentDidUpdate(_props: Props, _state: unknown, before: Places | null) {
    const root = this.props.root.current;
    if (!before || !root) return;
    for (const { node } of before.values()) running.get(node)?.cancel();
    const scroller = root.querySelector('[data-row]')?.closest<HTMLElement>('.scroll-area') ?? root;
    this.release();
    this.release = holdScroll(scroller);
    const after = this.rows();
    const removed = [...before].filter(([id, { node }]) => !after.has(id) && !holder(node));
    const added = [...after].filter(([id, { node }]) => {
      const within = holder(node);
      return !before.has(id) && (!within || before.has(within));
    });
    // No row left: the empty state or another document's list. None gone or come: only their order or content changed.
    if (![...after.keys()].some((id) => before.has(id)) || !(removed.length + added.length)) return;

    const bounds = scroller.getBoundingClientRect();
    const inView = ({ top, height }: Place) => height > 0 && top + height > bounds.top && top < bounds.bottom;

    const crowd = removed.length + added.length > MAX_MOVING_CHANGES;
    if (crowd || ![...removed, ...added].some(([, place]) => inView(place))) {
      // The change is out of sight, so what's in sight stays where it is, with or without motion.
      const kept = [...before].find(([id, place]) => after.has(id) && inView(place));
      if (kept) scroller.scrollTop += after.get(kept[0])!.top - kept[1].top;
      return;
    }
    if (typeof root.animate !== 'function' || prefersReducedMotion()) return;

    // A row that holds what changed may travel past the others (a word goes to the top of the recent ones), so it goes over them.
    const over = new Set([...removed.map(([, { parent }]) => parent), ...added.map(([, { parent }]) => parent)]
      .map((parent) => parent.closest<HTMLElement>('[data-row]')?.dataset.row));
    const moved = new Map<string, { x: number; y: number }>();
    for (const [id, now] of after) {
      const was = before.get(id);
      if (!was) continue;
      // What the row's holder already moves by. Holders come first in the document.
      const held = moved.get(holder(now.node) ?? '') ?? { x: 0, y: 0 };
      const x = was.left - now.left;
      const y = was.top - now.top;
      const still = Math.abs(x - held.x) < 0.1 && Math.abs(y - held.y) < 0.1;
      if ((still && was.opacity === 1) || !(inView(was) || inView(now))) {
        moved.set(id, held);
        continue;
      }
      moved.set(id, { x, y });
      const zIndex = over.has(id) ? { zIndex: 1 } : undefined;
      play(now.node, [{ transform: translate(x - held.x, y - held.y), opacity: was.opacity, ...zIndex }, { transform: 'none', opacity: 1, ...zIndex }],
        DURATION[2], EASING.standard);
    }
    for (const id of over) {
      const was = before.get(id ?? '');
      const now = after.get(id ?? '');
      if (was && now && was.height > now.height && inView(now)) closeUp(now.node, was.height - now.height);
    }
    for (const [id, now] of added) {
      const ghost = this.leaving.get(id);
      if (inView(now)) {
        // Undone while it was still going: come back from there.
        const from = ghost?.node.isConnected ? placeOf(ghost.node) : undefined;
        play(now.node, [
          { transform: translate(0, from ? from.top - now.top : SHIFT_PX), opacity: from?.opacity ?? 0 },
          { transform: 'none', opacity: 1 },
        ], DURATION[2], EASING.enter);
      }
      if (ghost) this.drop(id);
    }
    const list = after.values().next().value!.parent;
    for (const [id, place] of removed) if (inView(place)) this.leave(id, place, place.parent.isConnected ? place.parent : list);
  }

  override componentWillUnmount() { this.release(); }

  private drop(id: string) {
    this.leaving.get(id)?.node.remove();
    this.leaving.delete(id);
  }

  /** React has let go of the row's element, so it can fade over its old place without holding up the others. */
  private leave(id: string, place: Place, list: HTMLElement) {
    const { node, top, left, width, height, opacity } = place;
    this.drop(id);
    for (const part of [node, ...node.querySelectorAll('[id], [data-row]')]) {
      part.removeAttribute('id');
      part.removeAttribute('data-row');
    }
    node.setAttribute('inert', '');
    node.setAttribute('aria-hidden', 'true');
    Object.assign(node.style, {
      position: 'absolute', boxSizing: 'border-box', top: '0', left: '0', width: `${width}px`, height: `${height}px`,
      margin: '0', pointerEvents: 'none', listStyle: 'none',
    });
    // First, so the rows closing the gap pass over it.
    list.prepend(node);
    const at = node.getBoundingClientRect();
    node.style.top = `${top - at.top}px`;
    node.style.left = `${left - at.left}px`;
    this.leaving.set(id, place);
    const done = () => { if (this.leaving.get(id) === place) this.drop(id); };
    void play(node, [{ opacity, transform: 'none' }, { opacity: 0, transform: `translateY(${SHIFT_PX}px)` }],
      exitDuration(2), EASING.exit, 'forwards').finished.then(done, done);
    setTimeout(done, LEAVING_TIMEOUT_MS);
  }

  override render() { return null; }
}

/** How much of its foot an unfolding element still hides. */
const hiddenFoot = (node: HTMLElement) => isRunning(running.get(node))
  ? Math.max(0, parseFloat(getComputedStyle(node).clipPath.split(' ')[2] ?? '') || 0) : 0;

/**
 * Opens or closes a section inside `within`, which also holds its toggle: what's below slides to its new place and new
 * content is uncovered as it goes. `change` must update the document before it returns. A section that closes goes at once
 * and what's below closes the gap. Positions are the ones on screen, so a quick second press goes on from there.
 */
export function slideRows(within: HTMLElement, change: () => void) {
  const scroller = within.closest<HTMLElement>('.scroll-area');
  if (!scroller || typeof within.animate !== 'function' || prefersReducedMotion()) return change();

  // Everything that can move as one: the elements around the section, level by level, outermost first.
  const levels: HTMLElement[] = [];
  for (let node = within; node !== scroller; node = node.parentElement!) levels.unshift(node);
  const measure = () => {
    const { top: origin, height: view } = scroller.getBoundingClientRect();
    return new Map([scroller, ...levels].flatMap((level) => [...level.children] as HTMLElement[]).map((node) => {
      const { top, height } = node.getBoundingClientRect();
      return [node, { top: top - origin, height, seen: height > 0 && top - origin + height > 0 && top - origin < view }];
    }));
  };

  const before = measure();
  const hidden = new Map(levels.map((node) => [node, hiddenFoot(node)]));
  change();
  if (!within.isConnected) return;
  for (const node of before.keys()) running.get(node)?.cancel();
  holdScroll(scroller);
  const after = measure();

  const moved = new Map<HTMLElement | null, number>();
  for (const [node, now] of after) {
    const was = before.get(node);
    const held = moved.get(node.parentElement) ?? 0;
    if (!was?.height) {
      if (now.seen) play(node, [{ opacity: 0 }, { opacity: 1 }], DURATION[2], EASING.enter);
      continue;
    }
    const y = was.top - now.top;
    const from: Keyframe = {};
    const to: Keyframe = {};
    if (now.height && (was.seen || now.seen) && Math.abs(y - held) >= 0.1) {
      from.transform = translate(0, y - held);
      to.transform = 'none';
    }
    if (hidden.has(node)) {
      moved.set(node, y);
      const grown = now.height - was.height + hidden.get(node)!;
      const { borderBottomWidth, borderLeftWidth } = getComputedStyle(node);
      const card = parseFloat(borderBottomWidth) > 0;
      // Only what shows its own extent needs to unfold: the section, a card, a branch with its line.
      if (grown > 0.5 && (node === within || card || parseFloat(borderLeftWidth) > 0)) {
        from.clipPath = `inset(-24px -24px ${grown}px)`;
        to.clipPath = `inset(-24px -24px ${card ? -24 : 0}px)`;
      } else if (grown < -0.5 && card) closeUp(node, -grown);
    }
    if (from.transform || from.clipPath) play(node, [from, to], DURATION[2], EASING.standard);
  }
}
