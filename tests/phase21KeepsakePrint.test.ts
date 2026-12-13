// Review follow-ups for the shareable session image: the print banner and its fallback, and the cloth weave scale.
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../src/core/reading/rasterizeArt', async (original) => {
  const actual = await original<typeof import('../src/core/reading/rasterizeArt')>();
  const art = {} as CanvasImageSource;
  return {
    ...actual,
    sessionArt: async () => ({
      clothTile: null, vineTile: null, bookplate: null, pageMark: null, quoteMark: null, waxSeal: null, goalBanner: art,
    }),
  };
});

const { BANNER, CLOTH_REPEAT } = await import('../src/core/reading/rasterizeArt');
const { renderSessionImage } = await import('../src/core/reading/sessionImage');

/** A 2D canvas that records drawn text and images; every character measures 20px. */
function stubCanvas() {
  const drawn = { text: [] as string[], images: [] as number[][] };
  class FakeOffscreenCanvas {
    getContext() {
      return new Proxy({ measureText: (value: string) => ({ width: value.length * 20 }) } as Record<string, unknown>, {
        get(target, key) {
          if (key === 'fillText') return (value: string) => drawn.text.push(value);
          if (key === 'drawImage') return (_: unknown, ...box: number[]) => drawn.images.push(box);
          return key in target ? target[key as string] : () => undefined;
        },
        set(target, key, value) {
          target[key as string] = value;
          return true;
        },
      });
    }
    async convertToBlob() {
      return new Blob(['png'], { type: 'image/png' });
    }
  }
  vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
  return drawn;
}

afterEach(() => vi.unstubAllGlobals());

const session = {
  id: 's', documentId: 'd', documentName: 'Paper.pdf', startedAt: 0, endedAt: 60_000, activeSeconds: 600, pagesVisited: 4,
  annotationsCreated: 0, wordsSaved: [],
};

it('prints a short goal label on the banner band with room to spare', async () => {
  const drawn = stubCanvas();
  await renderSessionImage(session, { theme: 'light', locale: 'zh-CN', goalReached: true });
  expect(drawn.text).toContain('目标达成');
  expect(drawn.images).toContainEqual([1080 / 2 - BANNER.width / 2, expect.any(Number), BANNER.width, BANNER.height]);
});

it('falls back to a check and the full sentence when the label would crowd the band', async () => {
  const drawn = stubCanvas();
  // "Goal reached" measures 240px here, wider than the band's label room.
  expect(12 * 20).toBeGreaterThan(BANNER.labelWidth);
  await renderSessionImage(session, { theme: 'light', locale: 'en', goalReached: true });
  expect(drawn.text).toContain('Today\'s goal reached');
  expect(drawn.text).not.toContain('Goal reached');
  expect(drawn.images.some(([, , width]) => width === BANNER.width)).toBe(false);
});

it('weaves the cloth cover at the tile master size', () => {
  expect(CLOTH_REPEAT).toBe(6);
});
