// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSmoothWheelController, isFirefoxBrowser, wheelDeltaToPixels } from '../src/components/viewer/smoothWheel';

function setup({ scrollTop = 0, scrollHeight = 1500 } = {}) {
  const node = document.createElement('div');
  Object.defineProperties(node, { clientHeight: { value: 500 }, scrollHeight: { value: scrollHeight } });
  node.scrollTop = scrollTop;
  const onStep = vi.fn();
  const controller = createSmoothWheelController(node, { onStep });
  function wheel(init: WheelEventInit = {}) {
    const event = new WheelEvent('wheel', { deltaY: 120, cancelable: true, ...init });
    return { intercepted: controller.handleWheel(event), prevented: event.defaultPrevented };
  }
  return { node, onStep, wheel, cancel: controller.cancel, isGliding: controller.isGliding };
}

const intercepted = { intercepted: true, prevented: true };
const native = { intercepted: false, prevented: false };

describe('smooth mouse wheel', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Chrome/130.0.0.0 Safari/537.36');
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('converts line and page ticks to pixels and passes through pixel deltas', () => {
    expect(wheelDeltaToPixels(-3, 1, 500)).toBe(-96);
    expect(wheelDeltaToPixels(2, 2, 500)).toBe(850);
    expect(wheelDeltaToPixels(1, 2, 50)).toBe(100);
    expect(wheelDeltaToPixels(60, 0, 500)).toBe(60);
  });

  it('accumulates discrete ticks on Chrome and eases toward their combined target', () => {
    const { wheel, node, onStep, isGliding } = setup({ scrollTop: 50 });
    expect(wheel()).toEqual(intercepted);
    expect(onStep).toHaveBeenCalledOnce();
    expect(node.scrollTop).toBe(50);
    vi.advanceTimersByTime(48);
    expect(node.scrollTop).toBeCloseTo(50 + 120 * (1 - Math.exp(-1)));
    expect(onStep).toHaveBeenCalledTimes(4);
    expect(wheel({ deltaMode: 1, deltaY: 3 })).toEqual(intercepted);
    vi.advanceTimersByTime(48);
    expect(node.scrollTop).toBeGreaterThan(170);
    expect(node.scrollTop).toBeLessThan(266);
    vi.advanceTimersByTime(400);
    expect(node.scrollTop).toBe(266);
    expect(isGliding()).toBe(false);
  });

  it.each([60, 120, 144])('eases by elapsed time at %i Hz', (hz) => {
    let now = 0;
    let frame: FrameRequestCallback | undefined;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frame = callback; return 1; });
    const { wheel, node, cancel } = setup();
    expect(wheel()).toEqual(intercepted);
    for (let index = 1; index <= hz / 6; index++) {
      now = index * 1000 / hz;
      frame?.(now);
    }
    expect(node.scrollTop).toBeCloseTo(120 * (1 - Math.exp(-(1000 / 6) / 48)));
    cancel();
  });

  it('keeps wheel scrolling native on Firefox and when reduced motion is requested', () => {
    const { wheel, onStep } = setup();
    expect(isFirefoxBrowser()).toBe(false);
    vi.mocked(window.matchMedia).mockReturnValue({ matches: true } as MediaQueryList);
    expect(wheel()).toEqual(native);
    expect(window.matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
    vi.mocked(window.matchMedia).mockReturnValue({ matches: false } as MediaQueryList);
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Gecko/20100101 Firefox/130.0');
    expect(isFirefoxBrowser()).toBe(true);
    expect(isFirefoxBrowser('FirefoxLike/130.0')).toBe(false);
    expect(wheel({ deltaMode: 1, deltaY: 3 })).toEqual(native);
    expect(onStep).not.toHaveBeenCalled();
  });

  it.each([
    { deltaY: 12 }, { deltaY: 80.5 }, { deltaX: 1, deltaY: 80 },
  ])('leaves trackpad input native and suppresses gliding for 160 ms after %j', (trackpad) => {
    const { wheel, onStep } = setup();
    expect(wheel(trackpad)).toEqual(native);
    vi.advanceTimersByTime(159);
    expect(wheel()).toEqual(native);
    expect(onStep).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(wheel()).toEqual(intercepted);
  });

  it('leaves modifier gestures and zero, horizontal, or non-cancelable deltas native', () => {
    const { wheel, onStep } = setup();
    for (const input of [
      { ctrlKey: true }, { metaKey: true }, { shiftKey: true },
      { deltaMode: 1, deltaX: 1 }, { deltaY: 0 }, { cancelable: false },
    ]) expect(wheel(input)).toEqual(native);
    expect(onStep).not.toHaveBeenCalled();
  });

  it('lets boundary events pass through without preventing default, including queued targets', () => {
    expect(setup({ scrollHeight: 500 }).wheel()).toEqual(native);
    const { node, wheel } = setup();
    expect(wheel({ deltaY: -120 })).toEqual(native);
    node.scrollTop = 960;
    expect(wheel()).toEqual(intercepted);
    expect(node.scrollTop).toBe(960);
    expect(wheel()).toEqual(native);
    vi.advanceTimersByTime(400);
    expect(node.scrollTop).toBe(1000);
    expect(wheel()).toEqual(native);
    expect(wheel({ deltaY: -120 })).toEqual(intercepted);
  });

  it('cancels immediately and restarts from the actual scroll position', () => {
    const { node, wheel, cancel, onStep } = setup();
    expect(wheel()).toEqual(intercepted);
    vi.advanceTimersByTime(32);
    cancel();
    node.scrollTop = 300;
    onStep.mockClear();
    vi.advanceTimersByTime(400);
    expect(node.scrollTop).toBe(300);
    expect(onStep).not.toHaveBeenCalled();
    expect(wheel()).toEqual(intercepted);
    vi.advanceTimersByTime(400);
    expect(node.scrollTop).toBe(420);
  });
});
