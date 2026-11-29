import { createHash, webcrypto } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pinchScale, zoomScrollOffset } from '../src/components/viewer/useTouchGestures';
import { renderBitmap } from '../src/core/pdf/render';
import { MAX_SCALE, MIN_SCALE } from '../src/core/pdf/zoom';
import {
  getPlatformKind, getRenderBudget, isMobileViewport, isStandalonePwa, isTouchDevice, isTouchViewport,
} from '../src/platform/runtime';
import { createId } from '../src/utils/id';
import { sha256 } from '../src/utils/sha256';

afterEach(() => vi.unstubAllGlobals());

describe('Phase 9 LAN HTTP fallbacks', () => {
  const encoder = new TextEncoder();
  const binary = Uint8Array.from({ length: 1024 * 1024 + 60 }, (_, index) => (index * 17 + (index >>> 9)) & 0xff);
  const vectors = [
    ['empty', new Uint8Array()],
    ['ASCII', encoder.encode('abc')],
    ['Chinese UTF-8', encoder.encode('中文长按选词与批注')],
    ['55 bytes', new Uint8Array(55).fill(0x61)],
    ['56 bytes', new Uint8Array(56).fill(0x61)],
    ['64 bytes', new Uint8Array(64).fill(0x61)],
    ['large binary subarray', binary.subarray(3)],
  ] as const;

  it.each(vectors)('matches WebCrypto SHA-256 for %s', async (_name, bytes) => {
    const digest = vi.fn(webcrypto.subtle.digest.bind(webcrypto.subtle));
    vi.stubGlobal('crypto', { subtle: { digest } });
    const expected = await sha256(bytes);
    expect(digest).toHaveBeenCalledWith('SHA-256', bytes);
    expect(expected).toBe(createHash('sha256').update(bytes).digest('hex'));

    vi.stubGlobal('crypto', { getRandomValues: webcrypto.getRandomValues.bind(webcrypto) });
    expect(await sha256(bytes)).toBe(expected);
    expect(expected).toMatch(/^[0-9a-f]{64}$/);
  });

  it('prioritizes randomUUID and makes standard v4 identifiers with getRandomValues on HTTP', () => {
    const randomUUID = vi.fn(() => '1afd9fb6-1563-4091-978f-78019b2a4311');
    const getRandomValues = vi.fn(webcrypto.getRandomValues.bind(webcrypto));
    vi.stubGlobal('crypto', { randomUUID, getRandomValues });
    expect(createId()).toBe(randomUUID.mock.results[0].value);
    expect(getRandomValues).not.toHaveBeenCalled();

    vi.stubGlobal('crypto', { getRandomValues });
    const ids = Array.from({ length: 10 }, () => createId());
    expect(new Set(ids).size).toBe(ids.length);
    expect(getRandomValues).toHaveBeenCalledTimes(ids.length);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe('Phase 9 platform runtime and canvas budget', () => {
  function platform(matches: string[] = [], extra: Record<string, unknown> = {}) {
    vi.stubGlobal('window', { matchMedia: (query: string) => ({ matches: matches.includes(query) }), ...extra });
  }

  it('uses the desktop budget and leaves regular and installed web apps in the web runtime', () => {
    platform();
    expect(isTouchViewport()).toBe(false);
    expect(getRenderBudget()).toEqual({ maxDpr: 2, preloadMarginPx: 800, maxActivePdfRuntimes: 3, compactTouchUi: false });
    expect(getPlatformKind()).toBe('web');
    expect(isStandalonePwa()).toBe(false);
    platform(['(display-mode: standalone)']);
    expect(isStandalonePwa()).toBe(true);
    expect(getPlatformKind()).toBe('web');
  });

  it.each(['(pointer: coarse)', '(max-width: 760px)'])('uses the mobile budget for %s', (query) => {
    platform([query]);
    expect(isTouchDevice()).toBe(query.includes('pointer'));
    expect(isMobileViewport()).toBe(query.includes('width'));
    expect(isTouchViewport()).toBe(true);
    expect(getRenderBudget()).toEqual({ maxDpr: 2, preloadMarginPx: 320, maxActivePdfRuntimes: 1, compactTouchUi: true });

    vi.stubGlobal('navigator', { deviceMemory: 8 });
    expect(getRenderBudget()).toEqual({ maxDpr: 2, preloadMarginPx: 320, maxActivePdfRuntimes: 2, compactTouchUi: true });
  });

  it('detects iOS standalone and the native shell boundaries', () => {
    platform([], { Capacitor: { isNativePlatform: () => false } });
    vi.stubGlobal('navigator', { standalone: true });
    expect(isStandalonePwa()).toBe(true);
    expect(getPlatformKind()).toBe('web');
    platform([], { Capacitor: { isNativePlatform: () => true } });
    expect(getPlatformKind()).toBe('capacitor');
    platform([], { __TAURI_INTERNALS__: {} });
    expect(getPlatformKind()).toBe('tauri');
  });

  it.each([
    ['desktop', [], 2],
    ['touch', ['(pointer: coarse)'], 2],
  ] as const)('caps the actual bitmap density on %s', (_kind, queries, dpr) => {
    platform([...queries]);
    const render = vi.fn();
    const page = { render } as unknown as Parameters<typeof renderBitmap>[0];
    const getContext = vi.fn();
    const canvas = { width: 0, height: 0, getContext } as unknown as HTMLCanvasElement;
    const viewport = { width: 600, height: 800 } as Parameters<typeof renderBitmap>[2];
    renderBitmap(page, canvas, viewport, 4);
    expect([canvas.width, canvas.height]).toEqual([600 * dpr, 800 * dpr]);
    expect(getContext).toHaveBeenCalledExactlyOnceWith('2d', { alpha: false });
    expect(getContext).toHaveBeenCalledBefore(render);
    expect(render).toHaveBeenCalledWith(expect.objectContaining({ transform: [dpr, 0, 0, dpr, 0, 0] }));
  });
});

describe('Phase 9 zoom geometry', () => {
  it('scales by the distance ratio, guards coincident touches, and respects both scale limits', () => {
    expect(pinchScale(1.2, 100, 150)).toBeCloseTo(1.8);
    expect(pinchScale(1.2, 0, 150)).toBe(1.2);
    expect(pinchScale(2, 100, 400)).toBe(MAX_SCALE);
    expect(pinchScale(1, 100, 20)).toBe(MIN_SCALE);
  });

  it('moves both scroll axes by the difference between the resized content and finger midpoint', () => {
    expect(zoomScrollOffset({ x: 50, y: 450 }, { x: 275, y: 400 }, { x: 200, y: 310 }))
      .toEqual({ x: 125, y: 540 });
    expect(zoomScrollOffset({ x: 125, y: 540 }, { x: 125, y: 220 }, { x: 200, y: 310 }))
      .toEqual({ x: 50, y: 450 });
  });
});
