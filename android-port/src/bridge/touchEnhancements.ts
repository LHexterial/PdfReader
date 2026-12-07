import { isVisible } from './domHelpers';
import { triggerHaptic } from './hapticsBridge';
import { isReaderControlsAvailable, ReaderControls } from './readerControls';
import type { ExclusionRect } from './readerControls';

const PROGRESS_PEEK_MS = 2500;
const HANDLE_EXCLUSION_MIN_HEIGHT = 56;
const HANDLE_EXCLUSION_MIN_WIDTH = 56;
const HANDLE_EXCLUSION_PAD = 8;

export interface TouchEnhancementsOptions {
  setGestureExclusionRects?: (rects: ExclusionRect[]) => Promise<void> | void;
  onProgressPeek?: () => void;
  targetWindow?: Window;
  targetDocument?: Document;
  peekDurationMs?: number;
}

function defaultSetGestureExclusionRects(rects: ExclusionRect[]): Promise<void> {
  if (!isReaderControlsAvailable()) return Promise.resolve();
  return ReaderControls.setGestureExclusionRects({ rects });
}

function buildHandleExclusionRects(doc: Document, win: Window): ExclusionRect[] {
  const handles = Array.from(doc.querySelectorAll<HTMLElement>('.reading-ruler-handle')).filter(isVisible);
  if (handles.length === 0) return [];

  const viewportWidth = Math.max(0, win.innerWidth || doc.documentElement?.clientWidth || 0);
  const viewportHeight = Math.max(0, win.innerHeight || doc.documentElement?.clientHeight || 0);
  if (viewportWidth === 0 || viewportHeight === 0) return [];

  const rects: ExclusionRect[] = [];
  for (const handle of handles) {
    const box = handle.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) continue;
    const centerY = (box.top + box.bottom) / 2;
    const halfHeight = Math.max(box.height / 2 + HANDLE_EXCLUSION_PAD, HANDLE_EXCLUSION_MIN_HEIGHT / 2);
    const top = Math.max(0, Math.floor(centerY - halfHeight));
    const bottom = Math.min(viewportHeight, Math.ceil(centerY + halfHeight));
    const left = Math.max(0, Math.floor(Math.min(box.left - HANDLE_EXCLUSION_PAD, viewportWidth - HANDLE_EXCLUSION_MIN_WIDTH)));
    const right = Math.ceil(Math.max(box.right + HANDLE_EXCLUSION_PAD, viewportWidth));
    if (right > left && bottom > top) {
      rects.push({ left, top, right, bottom });
    }
  }
  return rects;
}

function rectsKey(rects: readonly ExclusionRect[]): string {
  return rects.map((r) => `${r.left},${r.top},${r.right},${r.bottom}`).join(';');
}

export function installTouchEnhancements(options: TouchEnhancementsOptions = {}): () => void {
  const win = options.targetWindow ?? window;
  const doc = options.targetDocument ?? document;
  const setExclusionRects = options.setGestureExclusionRects ?? defaultSetGestureExclusionRects;
  const onProgressPeek = options.onProgressPeek ?? (() => triggerHaptic('light'));
  const peekDurationMs = options.peekDurationMs ?? PROGRESS_PEEK_MS;

  // 1) Reading ruler handle -> Android API 29+ system gesture exclusion rects.
  let lastExclusionKey = '';
  let syncScheduled = false;
  let rafId: number | undefined;
  let draggingHandle = false;

  const pushExclusionRects = () => {
    syncScheduled = false;
    rafId = undefined;
    const rects = buildHandleExclusionRects(doc, win);
    const key = rectsKey(rects);
    if (key === lastExclusionKey) return;
    lastExclusionKey = key;
    try {
      void Promise.resolve(setExclusionRects(rects)).catch((error: unknown) => {
        if (lastExclusionKey === key) lastExclusionKey = '';
        console.warn('LexiPDF could not update gesture exclusion rects.', error);
      });
    } catch (error) {
      if (lastExclusionKey === key) lastExclusionKey = '';
      console.warn('LexiPDF could not update gesture exclusion rects.', error);
    }
  };

  const scheduleExclusionSync = () => {
    if (syncScheduled) return;
    syncScheduled = true;
    if (typeof win.requestAnimationFrame === 'function') {
      const id = win.requestAnimationFrame(pushExclusionRects);
      if (syncScheduled) rafId = id;
    } else {
      pushExclusionRects();
    }
  };

  const observer = new MutationObserver((records) => {
    let relevant = false;
    for (const record of records) {
      if (record.type === 'attributes') {
        if (record.target instanceof Element
          && (record.target.classList.contains('reading-ruler')
            || record.target.classList.contains('reading-ruler-handle')
            || record.target.classList.contains('app-shell'))) {
          relevant = true;
          break;
        }
        continue;
      }
      if (lastExclusionKey !== '') {
        // A ruler may have been unmounted; re-check once per frame.
        relevant = true;
        break;
      }
      for (const node of Array.from(record.addedNodes)) {
        if (!(node instanceof Element)) continue;
        if (node.classList.contains('reading-ruler-handle')
          || node.classList.contains('reading-ruler-anchor')
          || node.classList.contains('reading-ruler')
          || (node.childElementCount > 0 && Boolean(node.querySelector('.reading-ruler-handle')))) {
          relevant = true;
          break;
        }
      }
      if (relevant) break;
    }
    if (relevant) scheduleExclusionSync();
  });

  if (doc.documentElement) {
    observer.observe(doc.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['style', 'aria-valuenow', 'hidden', 'data-immersive'],
    });
  }

  // 2) Section progress bar tap-to-peek tooltip on touchscreens.
  let activePeek: HTMLElement | undefined;
  let peekTimer: ReturnType<typeof setTimeout> | undefined;

  const clearPeek = () => {
    clearTimeout(peekTimer);
    peekTimer = undefined;
    if (activePeek) {
      activePeek.removeAttribute('data-android-peek');
      activePeek = undefined;
    }
  };

  const onPointerDown = (event: Event) => {
    const target = event.target;
    if (!(target instanceof Element)) {
      clearPeek();
      return;
    }

    if (target.closest('.reading-ruler-handle')) {
      draggingHandle = true;
      scheduleExclusionSync();
    }

    const progressHit = target.closest<HTMLElement>('.chrome-progress-hit');
    if (progressHit) {
      if (activePeek === progressHit) {
        clearPeek();
        return;
      }
      clearPeek();
      progressHit.setAttribute('data-android-peek', 'true');
      activePeek = progressHit;
      onProgressPeek();
      peekTimer = setTimeout(clearPeek, peekDurationMs);
      return;
    }

    if (activePeek) clearPeek();
  };

  const onPointerMove = () => {
    if (draggingHandle) scheduleExclusionSync();
  };

  const onPointerEnd = () => {
    if (!draggingHandle) return;
    draggingHandle = false;
    scheduleExclusionSync();
  };

  const onScroll = () => {
    if (activePeek) clearPeek();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && activePeek) clearPeek();
  };

  doc.addEventListener('pointerdown', onPointerDown, true);
  doc.addEventListener('pointermove', onPointerMove, { capture: true, passive: true });
  doc.addEventListener('pointerup', onPointerEnd, true);
  doc.addEventListener('pointercancel', onPointerEnd, true);
  doc.addEventListener('scroll', onScroll, { capture: true, passive: true });
  doc.addEventListener('keydown', onKeyDown, true);
  win.addEventListener('resize', scheduleExclusionSync, { passive: true });
  win.visualViewport?.addEventListener('resize', scheduleExclusionSync);

  // Initial pass in case the handle is already mounted when installed.
  scheduleExclusionSync();

  return () => {
    observer.disconnect();
    clearPeek();
    if (rafId !== undefined && typeof win.cancelAnimationFrame === 'function') {
      win.cancelAnimationFrame(rafId);
      rafId = undefined;
    }
    syncScheduled = false;
    doc.removeEventListener('pointerdown', onPointerDown, true);
    doc.removeEventListener('pointermove', onPointerMove, true);
    doc.removeEventListener('pointerup', onPointerEnd, true);
    doc.removeEventListener('pointercancel', onPointerEnd, true);
    doc.removeEventListener('scroll', onScroll, true);
    doc.removeEventListener('keydown', onKeyDown, true);
    win.removeEventListener('resize', scheduleExclusionSync);
    win.visualViewport?.removeEventListener('resize', scheduleExclusionSync);
    if (lastExclusionKey !== '') {
      lastExclusionKey = '';
      void Promise.resolve(setExclusionRects([])).catch(() => undefined);
    }
  };
}
