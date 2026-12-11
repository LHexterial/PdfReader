// @vitest-environment jsdom

import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasSeen, markSeen } from '../src/components/ornaments/ornamentMemory';
import { useMediaQuery } from '../src/utils/useMediaQuery';

const storageKey = 'lexipdf-ornaments-seen';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.removeItem(storageKey);
});

describe('ornament memory', () => {
  it('persists each seen ornament once without marking other ornaments', () => {
    expect(hasSeen('desk-hero')).toBe(false);
    markSeen('desk-hero');
    markSeen('desk-hero');
    expect(hasSeen('desk-hero')).toBe(true);
    expect(hasSeen('first-sheet')).toBe(false);
    expect(JSON.parse(localStorage.getItem(storageKey)!)).toEqual(['desk-hero']);
  });

  it('keeps the most recent 64 first sightings', () => {
    const ids = Array.from({ length: 65 }, (_, index) => `ornament-${index}`);
    for (const id of ids) markSeen(id);
    expect(JSON.parse(localStorage.getItem(storageKey)!)).toEqual(ids.slice(1));
    expect(hasSeen(ids[0])).toBe(false);
    expect(hasSeen(ids[64])).toBe(true);
  });

  it('shows still art when storage throws or contains invalid data', () => {
    const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Storage is unavailable', 'SecurityError');
    });
    expect(hasSeen('desk-hero')).toBe(true);
    expect(() => markSeen('desk-hero')).not.toThrow();
    read.mockRestore();

    localStorage.setItem(storageKey, '[false]');
    expect(hasSeen('desk-hero')).toBe(true);
  });
});

describe('useMediaQuery', () => {
  it('reports no match when matchMedia is unavailable', () => {
    vi.stubGlobal('matchMedia', undefined);
    const { result } = renderHook(() => useMediaQuery('(hover: hover)'));
    expect(result.current).toBe(false);
  });

  it('reports changes and unsubscribes when unmounted', () => {
    const query = '(hover: hover)';
    const media = Object.assign(new EventTarget(), { matches: false });
    const removeListener = vi.spyOn(media, 'removeEventListener');
    const matchMedia = vi.fn(() => media);
    vi.stubGlobal('matchMedia', matchMedia);
    const { result, unmount } = renderHook(() => useMediaQuery(query));

    expect(matchMedia).toHaveBeenCalledWith(query);
    expect(result.current).toBe(false);
    act(() => {
      media.matches = true;
      media.dispatchEvent(new Event('change'));
    });
    expect(result.current).toBe(true);

    unmount();
    expect(removeListener).toHaveBeenCalledWith('change', expect.any(Function));
  });
});
