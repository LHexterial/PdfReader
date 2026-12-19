import { useEffect, useRef } from 'react';
import { flattenSections } from '../../../core/pdf/outlineSections';
import { peekPageLayout } from '../../../core/pdf/paragraphCache';
import type { SkimBlock } from '../../../core/pdf/skimPlan';
import { denormalizeRect } from '../../../core/pdf/zoom';
import { endSkim, getSkim } from '../../../store/skimView';
import type { NormalizedRect, OutlineItem } from '../../../types';
import { prefersReducedMotion } from '../../../utils/motion';
import { openOverlay } from '../../../utils/presence';
import { getActiveReader } from '../../../utils/readerDom';
import { pauseAutoScroll } from '../autoScrollState';
import { subscribeScrollActivity, isPaneScrolling } from '../scrollActivity';
import { setSkimCoverage } from './coverage';
import { headingTops, loadSkimPlan } from './plans';
import type { SkimSource } from './plans';
import { markNoText, resetSkimPass } from './session';

export interface SkimKeyDeps {
  source: SkimSource;
  /** The view rotation added to each page's own rotation. */
  rotationOf(pageNumber: number): number;
  goToPage(page: number, rect?: NormalizedRect, pulse?: boolean, instant?: boolean, windowId?: string): void;
  /** A selection or annotation popover is open. */
  popoverOpen(): boolean;
}

/**
 * geometry.ts's reading line (38%). Importing it here would split geometry.ts into a shared chunk that the first
 * load preloads; tests/phase24Skim.test.tsx checks the two stay equal.
 */
export const READING_LINE_RATIO = 0.38;
/** Pages to look ahead or back for the next lit block before giving up. */
const STEP_RANGE = 40;
/** A step's own smooth scroll may still be running when the next key arrives. */
const STEP_SETTLE_MS = 900;
const SKIP_CLICK = 'a, button, input, textarea, select, label, summary, [contenteditable], [role="button"], .annotation-marker, .margin-region';

function isEditableTarget(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable], button, a[href], [role="button"], [role="slider"], summary, label'));
}

interface Cursor { page: number; index: number; scrollTop: number; at: number }

interface Controller {
  count: number;
  deps: SkimKeyDeps;
  dispose(): void;
}

const controllers = new Map<string, Controller>();

/** The page box in the pane's scroll coordinates. */
function pageBox(node: HTMLElement, pageNumber: number) {
  const element = node.querySelector<HTMLElement>(`.pdf-page[data-page-number="${pageNumber}"]`);
  if (!element) return;
  const frame = node.getBoundingClientRect();
  const rect = element.getBoundingClientRect();
  return {
    left: rect.left - frame.left + node.scrollLeft, top: rect.top - frame.top + node.scrollTop,
    width: rect.width, height: rect.height,
  };
}

/** The reading line as a page and a fraction down it. */
function readingPosition(node: HTMLElement, pageCount: number, line = node.scrollTop + node.clientHeight * READING_LINE_RATIO) {
  let found = { page: 1, y: 0 };
  for (let page = 1; page <= pageCount; page++) {
    const box = pageBox(node, page);
    if (!box) continue;
    if (box.top > line) break;
    found = { page, y: box.height ? Math.min(1, (line - box.top) / box.height) : 0 };
  }
  return found;
}

function install(paneId: string, node: HTMLElement, controller: Controller) {
  let cursor: Cursor | undefined;
  let stepping = false;
  const deps = () => controller.deps;
  const pageCount = () => deps().source.pageCount;
  const current = () => getSkim()?.paneId === paneId && node.isConnected;

  const blocksOn = async (page: number) => {
    const plan = await loadSkimPlan(deps().source, page);
    if (!plan) markNoText();
    return plan ?? [];
  };
  const blockTop = (page: number, block: SkimBlock, box: { top: number; height: number }) =>
    box.top + Math.min(...block.rects.map(rect => denormalizeRect(rect, deps().rotationOf(page)).y)) * box.height;

  async function locate(forward: boolean) {
    const line = node.scrollTop + node.clientHeight * READING_LINE_RATIO;
    const valid = cursor && (Math.abs(node.scrollTop - cursor.scrollTop) <= 2 || performance.now() - cursor.at < STEP_SETTLE_MS);
    if (valid && cursor) {
      // Walk the order from the block last visited, so a step crosses from one column to the next.
      let { page, index } = cursor;
      for (let tries = 0; tries <= STEP_RANGE; tries++) {
        const blocks = await blocksOn(page);
        index = forward ? index + 1 : (index < 0 ? blocks.length : index) - 1;
        if (index >= 0 && index < blocks.length) return { page, index, block: blocks[index] };
        page += forward ? 1 : -1;
        if (page < 1 || page > pageCount()) return;
        index = -1;
      }
      return;
    }
    // Otherwise start from the reading line: the first block below it in reading order.
    const start = readingPosition(node, pageCount(), line).page;
    let next: { page: number; index: number; block: SkimBlock } | undefined;
    for (let page = start; page <= Math.min(pageCount(), start + STEP_RANGE) && !next; page++) {
      const blocks = await blocksOn(page);
      const box = pageBox(node, page);
      if (!box) continue;
      const index = blocks.findIndex(block => blockTop(page, block, box) > line + 4);
      if (index >= 0) next = { page, index, block: blocks[index] };
    }
    if (forward) return next;
    // Back: the nearest earlier block that is above the reading line.
    let page = next?.page ?? start;
    let index = next?.index ?? (await blocksOn(page)).length;
    for (let tries = 0; tries <= STEP_RANGE; tries++) {
      const blocks = await blocksOn(page);
      const box = pageBox(node, page);
      for (index = Math.min(index, blocks.length) - 1; index >= 0; index--) {
        if (box && blockTop(page, blocks[index], box) < line - 4) return { page, index, block: blocks[index] };
      }
      page--;
      if (page < 1) return;
      index = Infinity;
    }
  }

  async function step(forward: boolean) {
    if (stepping) return;
    stepping = true;
    try {
      const target = await locate(forward);
      if (!target || !current()) return;
      const box = pageBox(node, target.page);
      if (!box) return;
      const y = blockTop(target.page, target.block, box);
      const maxTop = Math.max(0, node.scrollHeight - node.clientHeight);
      const top = Math.min(maxTop, Math.max(0, y - node.clientHeight * READING_LINE_RATIO));
      // Column view and wide zoom: bring the block's column into view as well.
      const rect = denormalizeRect(target.block.rects[0], deps().rotationOf(target.page));
      const x = box.left + rect.x * box.width;
      const right = box.left + (rect.x + rect.width) * box.width;
      const left = x < node.scrollLeft || right > node.scrollLeft + node.clientWidth
        ? Math.max(0, x - 16) : node.scrollLeft;
      cursor = { page: target.page, index: target.index, scrollTop: top, at: performance.now() };
      node.scrollTo({ top, left, behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
    } finally {
      stepping = false;
    }
  }

  const onKey = (event: KeyboardEvent) => {
    if (!current() || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (getActiveReader() !== node || document.querySelector('dialog[open]')) return;
    if (isEditableTarget(event.target) || isEditableTarget(document.activeElement)) return;
    if (event.key === 'Escape') {
      if (deps().popoverOpen() || openOverlay('.peek-card')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      endSkim();
      return;
    }
    const forward = event.key === 'PageDown' || (event.key === ' ' && !event.shiftKey);
    const backward = event.key === 'PageUp' || (event.key === ' ' && event.shiftKey);
    if (!forward && !backward) return;
    // Taken here, so hand-panning, auto-scroll's Space and the page keys never see it (R34).
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) void step(forward);
  };

  // R38 · a primary click on the page, not on a link, marker, note or selection, ends skim at that paragraph.
  const onClick = (event: MouseEvent) => {
    if (!current() || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = event.target instanceof Element ? event.target : null;
    const page = target?.closest<HTMLElement>('.pdf-page');
    if (!target || !page || !node.contains(page) || target.closest(SKIP_CLICK)) return;
    if (window.getSelection()?.isCollapsed === false || deps().popoverOpen()) return;
    const pageNumber = Number(page.dataset.pageNumber);
    const box = page.getBoundingClientRect();
    if (!pageNumber || !box.width || !box.height) return;
    const shown = { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height, width: 0, height: 0 };
    const point = denormalizeRect(shown, -deps().rotationOf(pageNumber));
    const layout = peekPageLayout(deps().source.pdfDoc, deps().source.instance, pageNumber);
    const paragraph = layout?.paragraphs.find(p => !('noise' in p && p.noise) &&
      point.x >= p.rect.x - .004 && point.x <= p.rect.x + p.rect.width + .004 &&
      point.y >= p.rect.y - .004 && point.y <= p.rect.y + p.rect.height + .004);
    endSkim();
    if (paragraph) deps().goToPage(pageNumber, paragraph.rect, true, undefined, paneId);
  };

  // R39 · sections whose heading crosses the reading line during this pass.
  const covered = new Set<number>();
  const outline: readonly OutlineItem[] = deps().source.outline;
  const tops = new Map(headingTops(outline).map(h => [h.id, h.top]));
  const sections = flattenSections(outline, pageCount(), 0).map(section => ({
    page: section.pageNumber, at: section.pageNumber + (tops.get(section.id) ?? 0),
  }));
  const position = () => {
    const { page, y } = readingPosition(node, pageCount());
    return page + y;
  };
  let previous = position();
  const track = () => {
    if (!current() || isPaneScrolling(paneId)) return;
    const now = position();
    let changed = false;
    for (const section of sections) {
      if (section.at > previous && section.at <= now && !covered.has(section.page)) {
        covered.add(section.page);
        changed = true;
      }
    }
    previous = now;
    if (changed) setSkimCoverage(paneId, new Set(covered));
  };

  resetSkimPass();
  pauseAutoScroll();
  // Capture, so the keys are taken before the browser, column paging and the reader shortcuts.
  window.addEventListener('keydown', onKey, true);
  node.addEventListener('click', onClick, true);
  const stopTracking = subscribeScrollActivity(track);
  return () => {
    window.removeEventListener('keydown', onKey, true);
    node.removeEventListener('click', onClick, true);
    stopTracking();
    setSkimCoverage(paneId, null);
  };
}

/**
 * R34 · one key and click controller per skimming pane, shared by its page layers. The first layer that mounts
 * installs it and the last one to leave removes it.
 */
export function useSkimKeys(paneId: string, deps: SkimKeyDeps) {
  const latest = useRef(deps);
  latest.current = deps;
  useEffect(() => {
    // Every page's layer counts, visible or not, so scrolling never drops the pass's cursor or coverage.
    const node = [...document.querySelectorAll<HTMLElement>('.reader-scroll')].find(n => n.dataset.windowId === paneId);
    if (!node) return;
    let controller = controllers.get(paneId);
    if (!controller) {
      const created: Controller = { count: 0, deps: latest.current, dispose: () => undefined };
      created.dispose = install(paneId, node, created);
      controllers.set(paneId, controller = created);
    }
    controller.count++;
    const own = controller;
    return () => {
      if (--own.count > 0) return;
      own.dispose();
      if (controllers.get(paneId) === own) controllers.delete(paneId);
    };
  }, [paneId]);
  useEffect(() => {
    const controller = controllers.get(paneId);
    if (controller) controller.deps = deps;
  });
}
