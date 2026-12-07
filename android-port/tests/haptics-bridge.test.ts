import { afterEach, describe, expect, it, vi } from 'vitest';
import { installHapticsBridge, mapVibratePatternToHaptic, triggerHaptic } from '../src/bridge/hapticsBridge';

let uninstall: (() => void) | undefined;

afterEach(() => {
  uninstall?.();
  uninstall = undefined;
  document.body.replaceChildren();
});

describe('mapVibratePatternToHaptic', () => {
  it('maps single durations and arrays to native haptic kinds', () => {
    expect(mapVibratePatternToHaptic(0)).toBeNull();
    expect(mapVibratePatternToHaptic(-5)).toBeNull();
    expect(mapVibratePatternToHaptic(Number.NaN)).toBeNull();
    expect(mapVibratePatternToHaptic([])).toBeNull();
    expect(mapVibratePatternToHaptic([0, 40])).toBeNull();

    expect(mapVibratePatternToHaptic(8)).toBe('light');
    expect(mapVibratePatternToHaptic(10)).toBe('light');
    expect(mapVibratePatternToHaptic([8])).toBe('light');
    expect(mapVibratePatternToHaptic(12)).toBe('selection');
    expect(mapVibratePatternToHaptic(20)).toBe('selection');
    expect(mapVibratePatternToHaptic([12])).toBe('selection');
    expect(mapVibratePatternToHaptic(40)).toBe('light');
    expect(mapVibratePatternToHaptic([10, 60, 18])).toBe('success');
  });
});

describe('installHapticsBridge', () => {
  it('bridges navigator.vibrate with per-kind throttling and swallows plugin errors', () => {
    let clock = 1000;
    const trigger = vi.fn().mockRejectedValue(new Error('native unavailable'));
    uninstall = installHapticsBridge({ trigger, now: () => clock });

    expect(navigator.vibrate(0)).toBe(true);
    expect(navigator.vibrate([])).toBe(true);
    expect(trigger).not.toHaveBeenCalled();

    expect(navigator.vibrate(8)).toBe(true);
    expect(navigator.vibrate(8)).toBe(true); // throttled within 150ms
    expect(navigator.vibrate(12)).toBe(true); // different kind fires immediately
    expect(navigator.vibrate([10, 60, 18])).toBe(true); // success fires immediately
    expect(trigger.mock.calls).toEqual([['light'], ['selection'], ['success']]);

    clock += 200;
    expect(navigator.vibrate(8)).toBe(true);
    expect(trigger).toHaveBeenCalledTimes(4);
  });

  it('triggers restrained haptics on bookmark ribbon, vocab save, and reading ruler drag without firing on initial mount', async () => {
    let clock = 1000;
    const trigger = vi.fn().mockResolvedValue(undefined);
    document.body.innerHTML = `
      <button class="bookmark-ribbon" data-state="resting"></button>
      <button data-vocab-target="true"><span class="vocab-count-badge">3</span></button>
      <div class="reading-ruler-handle"></div>
    `;
    uninstall = installHapticsBridge({ trigger, now: () => clock });
    await Promise.resolve();
    expect(trigger).not.toHaveBeenCalled();

    // Bookmark ribbon dropping -> light
    const ribbon = document.querySelector<HTMLElement>('.bookmark-ribbon')!;
    ribbon.dataset.state = 'dropping';
    await Promise.resolve();
    expect(trigger).toHaveBeenLastCalledWith('light');

    // Bookmark ribbon leaving -> light (after throttle window)
    clock += 200;
    ribbon.dataset.state = 'leaving';
    await Promise.resolve();
    expect(trigger).toHaveBeenCalledTimes(2);
    expect(trigger).toHaveBeenLastCalledWith('light');

    // Vocab fly-in chip -> light
    clock += 200;
    const chip = document.createElement('div');
    chip.className = 'vocab-fly-chip';
    document.body.append(chip);
    await Promise.resolve();
    expect(trigger).toHaveBeenCalledTimes(3);

    // Reduced-motion vocab save (badge text increment) -> light; decrement -> silent
    clock += 200;
    const badge = document.querySelector<HTMLElement>('.vocab-count-badge')!;
    badge.textContent = '4';
    await Promise.resolve();
    expect(trigger).toHaveBeenCalledTimes(4);

    clock += 200;
    badge.textContent = '3';
    await Promise.resolve();
    expect(trigger).toHaveBeenCalledTimes(4);

    // First word saved (0 -> 1 badge inserted into an already-mounted vocab target) -> light
    clock += 200;
    badge.remove();
    await Promise.resolve();
    const freshBadge = document.createElement('span');
    freshBadge.className = 'vocab-count-badge';
    freshBadge.textContent = '1';
    document.querySelector('[data-vocab-target]')!.append(freshBadge);
    await Promise.resolve();
    expect(trigger).toHaveBeenCalledTimes(5);

    // Reading ruler handle drag start -> selection
    document.querySelector('.reading-ruler-handle')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(trigger).toHaveBeenLastCalledWith('selection');

    // Shared triggerHaptic helper routes through the active bridge
    clock += 200;
    triggerHaptic('light');
    expect(trigger).toHaveBeenCalledTimes(7);
  });
});
