import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installTouchEnhancements } from '../src/bridge/touchEnhancements';

let uninstall: (() => void) | undefined;

function mockRect(element: Element, rect: { left: number; top: number; width: number; height: number }): void {
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
    x: rect.left,
    y: rect.top,
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    toJSON: () => ({}),
  } as DOMRect);
}

beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 });
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
});

afterEach(() => {
  uninstall?.();
  uninstall = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('installTouchEnhancements', () => {
  it('syncs Android gesture exclusion rects for the reading ruler handle and clears when removed', async () => {
    const setGestureExclusionRects = vi.fn().mockResolvedValue(undefined);
    uninstall = installTouchEnhancements({ setGestureExclusionRects });
    expect(setGestureExclusionRects).not.toHaveBeenCalled();

    const anchor = document.createElement('div');
    anchor.className = 'reading-ruler-anchor';
    anchor.innerHTML = '<div class="reading-ruler"><div class="reading-ruler-handle" aria-valuenow="50"></div></div>';
    const handle = anchor.querySelector<HTMLElement>('.reading-ruler-handle')!;
    mockRect(handle, { left: 350, top: 400, width: 32, height: 36 });

    document.body.append(anchor);
    await Promise.resolve();

    expect(setGestureExclusionRects).toHaveBeenCalledExactlyOnceWith([
      { left: 334, top: 390, right: 390, bottom: 446 },
    ]);

    // Dragging handle updates exclusion rect once position changes.
    mockRect(handle, { left: 350, top: 220, width: 32, height: 36 });
    handle.setAttribute('aria-valuenow', '28');
    await Promise.resolve();
    expect(setGestureExclusionRects).toHaveBeenLastCalledWith([
      { left: 334, top: 210, right: 390, bottom: 266 },
    ]);

    // Removing the ruler clears native exclusion rects.
    anchor.remove();
    await Promise.resolve();
    expect(setGestureExclusionRects).toHaveBeenLastCalledWith([]);
  });

  it('clears active gesture exclusion rects on cleanup', async () => {
    const setGestureExclusionRects = vi.fn().mockResolvedValue(undefined);
    document.body.innerHTML = '<div class="reading-ruler"><div class="reading-ruler-handle"></div></div>';
    mockRect(document.querySelector('.reading-ruler-handle')!, { left: 350, top: 300, width: 32, height: 36 });

    uninstall = installTouchEnhancements({ setGestureExclusionRects });
    expect(setGestureExclusionRects).toHaveBeenCalledTimes(1);

    uninstall();
    uninstall = undefined;
    expect(setGestureExclusionRects).toHaveBeenLastCalledWith([]);
  });

  it('supports tap-to-peek on the section progress bar with auto-hide and dismiss gestures', () => {
    const onProgressPeek = vi.fn();
    document.body.innerHTML = `
      <div class="chrome-progress-hit" role="group" tabindex="0">
        <span class="chrome-progress-tooltip">Ch. 2 · 6 min left</span>
      </div>
      <main class="reader-scroll"></main>
    `;
    const hit = document.querySelector<HTMLElement>('.chrome-progress-hit')!;
    const main = document.querySelector<HTMLElement>('.reader-scroll')!;
    uninstall = installTouchEnhancements({
      setGestureExclusionRects: vi.fn(),
      onProgressPeek,
      peekDurationMs: 2500,
    });

    // First tap shows tooltip and triggers haptic.
    hit.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(hit.getAttribute('data-android-peek')).toBe('true');
    expect(onProgressPeek).toHaveBeenCalledOnce();

    // Auto-dismisses after 2500ms.
    vi.advanceTimersByTime(2500);
    expect(hit.hasAttribute('data-android-peek')).toBe(false);

    // Second tap while open toggles it off without re-triggering haptic.
    hit.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(hit.getAttribute('data-android-peek')).toBe('true');
    hit.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(hit.hasAttribute('data-android-peek')).toBe(false);
    expect(onProgressPeek).toHaveBeenCalledTimes(2);

    // Tapping outside dismisses immediately.
    hit.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    main.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(hit.hasAttribute('data-android-peek')).toBe(false);

    // Scrolling dismisses immediately.
    hit.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    main.dispatchEvent(new Event('scroll'));
    expect(hit.hasAttribute('data-android-peek')).toBe(false);

    // Escape dismisses immediately.
    hit.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(hit.hasAttribute('data-android-peek')).toBe(false);
  });
});
