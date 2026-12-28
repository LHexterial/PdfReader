/**
 * Phase 30 M1 · the page glide. After a zoom the pages take their new size at once, as before; the rows in view are
 * then drawn from where they were and settle into place. Only transforms move, so no layout runs and no canvas is
 * redrawn until the glide ends.
 *
 * Positions are measured on the pages, never computed from the layout metrics: browsers round every row, which adds up
 * to several pixels deep in a long paper.
 */
import { EASING } from '../../utils/motionTokens';
import { READING_LINE_RATIO, viewportBounds } from './geometry';
import { clearPaneZooming, isPaneZooming, markPaneZooming, subscribeScrollActivity } from './scrollActivity';

/** A box or point relative to the pane's visible area. */
export interface Box { left: number; top: number; width: number; height: number }

/** A point of a page (`x`, `y` as fractions) and where it is on screen. */
export interface HeldPoint {
  element: HTMLElement;
  x: number;
  y: number;
  screenX: number;
  screenY: number;
}

/** `pane` is where the pane itself was on screen: a side panel moves it sideways, Focus mode also up. */
export interface BeforeZoom { held: HeldPoint; box: Box; pane: { left: number; top: number }; atTop: boolean }

/** Visual edges of the shell chrome and desk just before a side panel, the dock or Focus mode changes the grid. */
export interface BeforeShell {
  focused: boolean;
  pill?: { element: HTMLElement; left: number };
  tabs?: { element: HTMLElement; left: number };
  desk?: { element: HTMLElement; left: number; right: number; bottom: number };
}

/** Beyond this change of size, either way, a glide would only show a large blur. */
const REACH = 2.5;
/** Fit column enlarges a two-column page about 2.6 times from Fit width and 3.4 times from Fit page. */
export const COLUMN_REACH = 4;
/** Frees waiting page redraws even if the browser never reports the end of the animation. */
const RELEASE_MARGIN_MS = 200;

/** The move that puts a page now at `after` back over `before`, or undefined when there is nothing to show. */
export function settleFrom(before: Box, after: Box, held: { x: number; y: number }, reach = REACH) {
  if (!(before.width > 0 && before.height > 0 && after.width > 0 && after.height > 0)) return undefined;
  const scale = before.width / after.width;
  if (scale < 1 / reach || scale > reach) return undefined;
  const x = before.left + before.width * held.x - (after.left + after.width * held.x);
  const y = before.top + before.height * held.y - (after.top + after.height * held.y);
  // Under a pixel at the page's edges is not worth a frame.
  if (Math.abs(1 - scale) * Math.max(after.width, after.height) < 1 && Math.abs(x) < 1 && Math.abs(y) < 1) return undefined;
  return { x, y, scale };
}

function boxOf(element: Element, root: HTMLElement): Box {
  const pane = viewportBounds(root);
  const { left, top, width, height } = element.getBoundingClientRect();
  return { left: left - pane.left, top: top - pane.top, width, height };
}

/** Below this share of the pane a held line would be cut off by its lower edge. */
const LOWEST_LINE = .8;

/** The held point, kept where it is on screen even when the pane has moved, unless a dock below now covers that place. */
export function heldOnScreen(root: HTMLElement, { held, pane }: BeforeZoom): HeldPoint {
  const { left, top } = viewportBounds(root);
  const screenY = held.screenY + pane.top - top;
  return {
    ...held, screenX: held.screenX + pane.left - left,
    screenY: screenY > root.clientHeight * LOWEST_LINE ? root.clientHeight * READING_LINE_RATIO : screenY,
  };
}

const clampUnit = (value: number) => Math.min(1, Math.max(0, value));

function clipInsets(element: HTMLElement): { right: number; bottom: number; left: number } {
  const raw = getComputedStyle(element).clipPath;
  const match = raw?.match(/^inset\(([^)]+)\)/);
  if (!match) return { right: 0, bottom: 0, left: 0 };
  const parts = match[1].split(/\s+round\b/)[0].trim().split(/\s+/).map((value) => Number.parseFloat(value) || 0);
  const right = parts.length >= 2 ? parts[1] : parts[0] ?? 0;
  const left = parts.length >= 4 ? parts[3] : right;
  return { right, bottom: parts.length >= 3 ? parts[2] : parts[0] ?? 0, left };
}

interface Glide { paneKey: string; elements: HTMLElement[]; animations: Animation[] }

export class PageSettle {
  private glide?: Glide;
  private chrome: Animation[] = [];
  private before?: BeforeZoom;
  private beforeShell?: BeforeShell;
  /** Kept until the reader scrolls, so rounding cannot walk the line away over many steps. */
  private kept?: { held: HeldPoint; scrollTop: number; scrollLeft: number };

  get running() { return this.glide !== undefined; }

  /** Just before the pages change size. Mid-glide this reads them where they are drawn, so the next one goes on from there. */
  capture(root: HTMLElement, pagesAtLine: () => (HTMLElement | undefined)[], includeShell = false) {
    const { kept } = this;
    let held = kept && kept.held.element.isConnected && kept.scrollTop === root.scrollTop
      && kept.scrollLeft === root.scrollLeft ? kept.held : undefined;
    if (!held) {
      this.kept = undefined;
      const screenX = root.clientWidth / 2;
      const screenY = root.clientHeight * READING_LINE_RATIO;
      let nearest = Infinity;
      for (const element of pagesAtLine()) {
        if (!element) continue;
        const box = boxOf(element, root);
        if (!box.width || !box.height) continue;
        // In a page gap or beside a page, the nearest page edge stands in for the line.
        const x = clampUnit((screenX - box.left) / box.width);
        const y = clampUnit((screenY - box.top) / box.height);
        const at = { x: box.left + box.width * x, y: box.top + box.height * y };
        const distance = Math.hypot(at.x - screenX, at.y - screenY);
        if (distance >= nearest) continue;
        nearest = distance;
        held = { element, x, y, screenX: at.x, screenY: at.y };
      }
    }
    const { left, top } = viewportBounds(root);
    this.before = held && { held, box: boxOf(held.element, root), pane: { left, top }, atTop: root.scrollTop <= 1 };
    if (includeShell) {
      const appShell = root.closest<HTMLElement>('.app-shell');
      const pill = appShell?.querySelector<HTMLElement>('.top-bar-center');
      const tabs = appShell?.querySelector<HTMLElement>('.document-tabs-list');
      const desk = root.closest<HTMLElement>('.split-workspace') ?? root;
      const pillBox = pill?.getBoundingClientRect();
      const tabsBox = tabs?.getBoundingClientRect();
      const deskBox = desk.getBoundingClientRect();
      const insets = clipInsets(desk);
      this.beforeShell = appShell ? {
        focused: appShell.dataset.focusMode === 'true',
        pill: pill && pillBox && pillBox.width > 0 ? { element: pill, left: pillBox.left } : undefined,
        tabs: tabs && tabsBox && tabsBox.width > 0 ? { element: tabs, left: tabsBox.left } : undefined,
        desk: deskBox.width > 0 ? {
          element: desk, left: deskBox.left + insets.left, right: deskBox.right - insets.right, bottom: deskBox.bottom - insets.bottom,
        } : undefined,
      } : undefined;
    }
  }

  /** What `capture` saw, once. */
  take(): BeforeZoom | undefined {
    const { before } = this;
    this.before = undefined;
    return before;
  }

  /** The shell chrome snapshot captured alongside `before`, once. */
  takeShell(): BeforeShell | undefined {
    const { beforeShell } = this;
    this.beforeShell = undefined;
    return beforeShell;
  }

  /** Glides the desk edge, document tabs and page pill on a panel or Focus toggle so chrome moves in step with the page. */
  startShell(root: HTMLElement, before: BeforeShell, duration: number, focused: boolean) {
    this.cancelChrome();
    if (!duration) return;
    const timing = { duration, easing: EASING.standard };
    const track = (animation: Animation) => {
      this.chrome.push(animation);
      void animation.finished.then(() => {
        const index = this.chrome.indexOf(animation);
        if (index >= 0) this.chrome.splice(index, 1);
      }, () => undefined);
    };
    if (before.pill?.element.isConnected && typeof before.pill.element.animate === 'function') {
      const after = before.pill.element.getBoundingClientRect();
      const dx = before.pill.left - after.left;
      if (after.width > 0 && Math.abs(dx) >= 1) {
        const closing = Boolean(before.pill.element.closest('[data-presence="closing"]'));
        track(before.pill.element.animate(
          closing ? [{ transform: `translateX(${dx}px)` }, { transform: `translateX(${dx}px)` }]
            : [{ transform: `translateX(${dx}px)` }, { transform: 'translateX(0)' }],
          timing,
        ));
      }
    }
    if (before.tabs?.element.isConnected && typeof before.tabs.element.animate === 'function') {
      const after = before.tabs.element.getBoundingClientRect();
      const dx = before.tabs.left - after.left;
      const connected = Boolean(before.tabs.element.closest('.document-tabs[data-connected]'));
      // When the desk grows (dx > 0), its clipped edge travels with the tab. When it shrinks, keep a connected tab seated on the desk.
      if (after.width > 0 && (dx >= 1 || (!connected && dx <= -1))) {
        track(before.tabs.element.animate(
          dx > 0
            ? [
              { transform: `translateX(${dx}px)`, clipPath: `inset(-8px ${dx}px -8px -16px)` },
              { transform: 'translateX(0)', clipPath: 'inset(-8px 0px -8px -16px)' },
            ]
            : [{ transform: `translateX(${dx}px)` }, { transform: 'translateX(0)' }],
          timing,
        ));
      }
    }
    // Focus mode animates the desk frame with its own clip-path keyframes.
    if (!focused && !before.focused && before.desk) {
      const desk = root.closest<HTMLElement>('.split-workspace') ?? root;
      if (desk === before.desk.element && desk.isConnected && typeof desk.animate === 'function') {
        const after = desk.getBoundingClientRect();
        const growLeft = Math.max(0, before.desk.left - after.left);
        const growRight = Math.max(0, after.right - before.desk.right);
        const growBottom = Math.max(0, after.bottom - before.desk.bottom);
        if (growLeft >= 1 || growRight >= 1 || growBottom >= 1) {
          track(desk.animate([
            { clipPath: `inset(0px ${growRight}px ${growBottom}px ${growLeft}px round var(--radius-lg))` },
            { clipPath: 'inset(0px 0px 0px 0px round var(--radius-lg))' },
          ], timing));
        }
      }
    }
  }

  private cancelChrome() {
    for (const animation of this.chrome.splice(0)) animation.cancel();
  }

  /** Remembers the held point for the next step; without one, the next step measures the line again. */
  keep(root: HTMLElement, held: HeldPoint | undefined) {
    this.kept = held && { held, scrollTop: root.scrollTop, scrollLeft: root.scrollLeft };
  }

  /** True while the pane still shows the last zoom, unscrolled. */
  get holding() { return this.kept !== undefined; }

  start(root: HTMLElement, paneKey: string, before: BeforeZoom, duration: number, reach?: number): boolean {
    const { held } = before;
    const row = held.element.closest<HTMLElement>('.page-row');
    if (!duration || !row || typeof row.animate !== 'function') return false;
    const after = boxOf(held.element, root);
    const pane = viewportBounds(root);
    const box = {
      ...before.box, left: before.box.left + before.pane.left - pane.left, top: before.box.top + before.pane.top - pane.top,
    };
    const from = settleFrom(box, after, held, reach);
    if (!from) return false;
    const origin = { x: after.left + after.width * held.x, y: after.top + after.height * held.y };
    const { clientHeight } = root;
    const startOf = (top: number) => origin.y + from.y + (top - origin.y) * from.scale;
    const inView = (at: Box) => Math.min(at.top, startOf(at.top)) < clientHeight
      && Math.max(at.top + at.height, startOf(at.top + at.height)) > 0;

    const moving = [{ element: row, box: boxOf(row, root) }];
    const collect = (next: (element: Element) => Element | null) => {
      for (let element = next(row); element instanceof HTMLElement && element.matches('.page-row'); element = next(element)) {
        const at = boxOf(element, root);
        if (!inView(at)) break;
        moving.push({ element, box: at });
      }
    };
    collect((element) => element.previousElementSibling);
    collect((element) => element.nextElementSibling);
    const ending = root.querySelector<HTMLElement>('.end-colophon');
    const endingBox = ending && boxOf(ending, root);

    const timing = { duration, easing: EASING.standard };
    const elements: HTMLElement[] = [];
    const animations = moving.map(({ element, box: at }) => {
      element.style.transformOrigin = `${origin.x - at.left}px ${origin.y - at.top}px`;
      elements.push(element);
      return element.animate([
        { transform: `translate(${from.x}px, ${from.y}px) scale(${from.scale})` },
        { transform: 'translate(0, 0) scale(1)' },
      ], timing);
    });
    // The end mark follows the last page but keeps its own size.
    if (ending && endingBox && inView(endingBox)) {
      animations.push(ending.animate([
        { transform: `translateY(${startOf(endingBox.top) - endingBox.top}px)` }, { transform: 'translateY(0)' },
      ], timing));
    }
    const glide: Glide = { paneKey, elements, animations };
    this.glide = glide;
    // Redraws, warm-up, the lamp and the ruler already wait for a pane that is zooming.
    markPaneZooming(paneKey, duration + RELEASE_MARGIN_MS);
    void animations[0].finished.then(() => { if (this.glide === glide) this.cancel(); }, () => undefined);
    return true;
  }

  /** Ends the glide with the pages in their final place. `release: false` keeps redraws waiting for the next one. */
  cancel(release = true) {
    this.cancelChrome();
    const { glide } = this;
    if (!glide) return;
    this.glide = undefined;
    for (const animation of glide.animations) animation.cancel();
    for (const element of glide.elements) element.style.removeProperty('transform-origin');
    if (release) clearPaneZooming(glide.paneKey);
  }
}

/** Runs `callback` once the pane stops zooming, or now if it is not. Returns a cancel function. */
export function afterPaneZoom(paneId: string, callback: () => void): () => void {
  if (!isPaneZooming(paneId)) {
    callback();
    return () => undefined;
  }
  const unsubscribe = subscribeScrollActivity(() => {
    if (isPaneZooming(paneId)) return;
    unsubscribe();
    callback();
  });
  return unsubscribe;
}
