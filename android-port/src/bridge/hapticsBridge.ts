import { isReaderControlsAvailable, ReaderControls } from './readerControls';
import type { HapticKind } from './readerControls';

const HAPTIC_THROTTLE_MS = 150;

export interface HapticsBridgeOptions {
  trigger?: (kind: HapticKind) => Promise<void> | void;
  targetNavigator?: Navigator;
  targetDocument?: Document;
  now?: () => number;
}

let activeTrigger: ((kind: HapticKind) => void) | undefined;

function defaultNativeHaptic(kind: HapticKind): Promise<void> {
  if (!isReaderControlsAvailable()) return Promise.resolve();
  return ReaderControls.haptic({ kind });
}

export function mapVibratePatternToHaptic(pattern: VibratePattern): HapticKind | null {
  if (typeof pattern === 'number') {
    if (!Number.isFinite(pattern) || pattern <= 0) return null;
    if (pattern <= 10) return 'light';
    if (pattern <= 20) return 'selection';
    return 'light';
  }
  if (!Array.isArray(pattern) || pattern.length === 0) return null;

  const pulses: number[] = [];
  for (let index = 0; index < pattern.length; index += 2) {
    const duration = pattern[index];
    if (typeof duration === 'number' && Number.isFinite(duration) && duration > 0) {
      pulses.push(duration);
    }
  }
  if (pulses.length === 0) return null;
  if (pattern.length === 1) return mapVibratePatternToHaptic(pulses[0]);
  return 'success';
}

function parseBadgeCount(text: string | null | undefined): number {
  const trimmed = text?.trim() ?? '';
  if (!trimmed) return 0;
  if (trimmed.endsWith('+')) {
    const value = Number.parseInt(trimmed.slice(0, -1), 10);
    return Number.isFinite(value) ? value + 1 : 0;
  }
  const value = Number.parseInt(trimmed, 10);
  return Number.isFinite(value) ? value : 0;
}

/** Triggers a throttled native Android haptic through the installed bridge (no-op if unavailable). */
export function triggerHaptic(kind: HapticKind): void {
  activeTrigger?.(kind);
}

export function installHapticsBridge(options: HapticsBridgeOptions = {}): () => void {
  const nav = options.targetNavigator ?? navigator;
  const doc = options.targetDocument ?? document;
  const sendNative = options.trigger ?? defaultNativeHaptic;
  const now = options.now ?? (() => performance.now());
  const originalDescriptor = Object.getOwnPropertyDescriptor(nav, 'vibrate');

  const lastFired = new Map<HapticKind, number>();
  const dispatch = (kind: HapticKind) => {
    const timestamp = now();
    const previous = lastFired.get(kind);
    if (previous !== undefined && timestamp - previous < HAPTIC_THROTTLE_MS) return;
    lastFired.set(kind, timestamp);
    try {
      void Promise.resolve(sendNative(kind)).catch(() => undefined);
    } catch {
      // Ignore native haptic errors so reading interactions never fail.
    }
  };
  activeTrigger = dispatch;

  const vibrate = (pattern: VibratePattern): boolean => {
    const kind = mapVibratePatternToHaptic(pattern);
    if (kind) dispatch(kind);
    return true;
  };

  Object.defineProperty(nav, 'vibrate', {
    configurable: true,
    writable: true,
    value: vibrate,
  });

  // Track already-present ribbons and vocab targets so initial page mount never vibrates.
  const ribbonStates = new WeakMap<Element, string>();
  const badgeCounts = new WeakMap<Element, number>();
  const mountedVocabTargets = new WeakSet<Element>();

  for (const ribbon of Array.from(doc.querySelectorAll('.bookmark-ribbon'))) {
    const state = ribbon.getAttribute('data-state');
    if (state) ribbonStates.set(ribbon, state);
  }
  for (const badge of Array.from(doc.querySelectorAll('.vocab-count-badge'))) {
    badgeCounts.set(badge, parseBadgeCount(badge.textContent));
    const target = badge.closest('[data-vocab-target]');
    if (target) mountedVocabTargets.add(target);
  }
  for (const target of Array.from(doc.querySelectorAll('[data-vocab-target]'))) {
    mountedVocabTargets.add(target);
  }

  const checkRibbon = (element: Element) => {
    const state = element.getAttribute('data-state') ?? '';
    const previous = ribbonStates.get(element);
    ribbonStates.set(element, state);
    if (state !== previous && (state === 'dropping' || state === 'leaving')) {
      dispatch('light');
    }
  };

  const checkBadge = (badge: Element, newlyInserted: boolean) => {
    const nextCount = parseBadgeCount(badge.textContent);
    const previous = badgeCounts.get(badge);
    badgeCounts.set(badge, nextCount);
    if (previous !== undefined) {
      if (nextCount > previous) dispatch('light');
      return;
    }
    if (newlyInserted && nextCount > 0) {
      const vocabTarget = badge.closest('[data-vocab-target]');
      if (vocabTarget && mountedVocabTargets.has(vocabTarget)) {
        dispatch('light');
      }
    }
  };

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'attributes') {
        if (record.target instanceof Element && record.target.classList.contains('bookmark-ribbon')) {
          checkRibbon(record.target);
        }
        continue;
      }

      if (record.type === 'characterData') {
        const parent = record.target.parentElement;
        if (parent?.classList.contains('vocab-count-badge')) {
          checkBadge(parent, false);
        }
        continue;
      }

      if (record.target instanceof Element && record.target.classList.contains('vocab-count-badge')) {
        checkBadge(record.target, false);
      }

      for (const node of Array.from(record.addedNodes)) {
        if (!(node instanceof Element)) continue;
        if (node.classList.contains('vocab-fly-chip')) {
          dispatch('light');
          continue;
        }
        if (node.classList.contains('bookmark-ribbon')) {
          checkRibbon(node);
          continue;
        }
        if (node.classList.contains('vocab-count-badge')) {
          checkBadge(node, true);
          continue;
        }
        if (node.hasAttribute('data-vocab-target')) {
          mountedVocabTargets.add(node);
          const badge = node.querySelector('.vocab-count-badge');
          if (badge) badgeCounts.set(badge, parseBadgeCount(badge.textContent));
          continue;
        }
        // Only descend when a subtree container could realistically carry one of our markers.
        if (node.childElementCount > 0) {
          for (const target of Array.from(node.querySelectorAll('[data-vocab-target]'))) {
            mountedVocabTargets.add(target);
            const badge = target.querySelector('.vocab-count-badge');
            if (badge) badgeCounts.set(badge, parseBadgeCount(badge.textContent));
          }
          for (const ribbon of Array.from(node.querySelectorAll('.bookmark-ribbon'))) {
            checkRibbon(ribbon);
          }
        }
      }
    }
  });

  if (doc.documentElement) {
    observer.observe(doc.documentElement, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['data-state'],
    });
  }

  const onPointerDown = (event: Event) => {
    const target = event.target;
    if (target instanceof Element && target.closest('.reading-ruler-handle')) {
      dispatch('selection');
    }
  };
  doc.addEventListener('pointerdown', onPointerDown, true);

  return () => {
    observer.disconnect();
    doc.removeEventListener('pointerdown', onPointerDown, true);
    if (activeTrigger === dispatch) activeTrigger = undefined;
    if (originalDescriptor) {
      Object.defineProperty(nav, 'vibrate', originalDescriptor);
    } else {
      Reflect.deleteProperty(nav as unknown as Record<string, unknown>, 'vibrate');
    }
  };
}
