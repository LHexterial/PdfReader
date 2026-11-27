import 'fake-indexeddb/auto';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { extractPageLinks, sanitizeExternalUrl } from '../src/core/pdf/links';
import { bookmarkStorage, getDatabase } from '../src/core/storage/db';
import {
  canGoBack, canGoForward, createHistory, MAX_NAVIGATION_HISTORY, pushHistory, stepHistory,
} from '../src/store/navigationHistory';
import { createBookmarkStore } from '../src/store/useBookmarkStore';

beforeEach(async () => {
  const db = await getDatabase();
  await db.clear('bookmarks');
});

describe('Phase 6 PDF links extraction & URL sanitization', () => {
  it('allows only safe external protocols and blocks javascript/data/file URLs', () => {
    expect(sanitizeExternalUrl('https://example.com/paper')).toBe('https://example.com/paper');
    expect(sanitizeExternalUrl('http://localhost:8080/doc')).toBe('http://localhost:8080/doc');
    expect(sanitizeExternalUrl('mailto:author@example.com')).toBe('mailto:author@example.com');
    expect(sanitizeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeExternalUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeExternalUrl('file:///etc/passwd')).toBeNull();
    expect(sanitizeExternalUrl('')).toBeNull();
  });

  it('extracts internal named/explicit links and safe external links with normalized geometry', async () => {
    const pdfDoc = {
      numPages: 6,
      getDestination: vi.fn(async (name: string) => (name === 'sec-4' ? [{ num: 12, gen: 0 }] : null)),
      getPageIndex: vi.fn(async (ref: { num: number }) => (ref.num === 12 ? 3 : 4)),
    } as unknown as PDFDocumentProxy;

    const page = {
      getViewport: () => ({ width: 500, height: 800, viewBox: [0, 0, 500, 800] }),
      getAnnotations: async () => [
        { id: 'l1', subtype: 'Link', rect: [50, 700, 250, 720], dest: 'sec-4' },
        { id: 'l2', subtype: 'Link', rect: [50, 650, 200, 670], dest: [{ num: 99, gen: 0 }] },
        { id: 'l3', subtype: 'Link', rect: [50, 600, 250, 620], url: 'https://arxiv.org/abs/1706.03762' },
        { id: 'l4', subtype: 'Link', rect: [50, 550, 250, 570], url: 'javascript:evil()' },
        { id: 'h1', subtype: 'Highlight', rect: [50, 500, 200, 520] },
      ],
    } as unknown as PDFPageProxy;

    const links = await extractPageLinks(pdfDoc, page);
    expect(links).toHaveLength(3);
    expect(links[0]).toMatchObject({ id: 'l1', kind: 'internal', pageNumber: 4 });
    expect(links[0].rect.x).toBeCloseTo(0.1, 6);
    expect(links[0].rect.width).toBeCloseTo(0.4, 6);
    expect(links[1]).toMatchObject({ id: 'l2', kind: 'internal', pageNumber: 5 });
    expect(links[2]).toMatchObject({ id: 'l3', kind: 'external', url: 'https://arxiv.org/abs/1706.03762' });
  });
});

describe('Phase 6 navigation history stack', () => {
  it('records jumps, supports back/forward, truncates forward branch on new jump, and caps length', () => {
    let history = createHistory(1);
    expect(canGoBack(history)).toBe(false);
    expect(canGoForward(history)).toBe(false);

    history = pushHistory(history, 1, 5);
    history = pushHistory(history, 5, 12);
    expect(canGoBack(history)).toBe(true);
    expect(canGoForward(history)).toBe(false);

    const back1 = stepHistory(history, -1)!;
    expect(back1.entry.page).toBe(5);
    expect(canGoForward(back1.history)).toBe(true);

    // Branching forward discards page 12.
    const branched = pushHistory(back1.history, 5, 9);
    expect(canGoForward(branched)).toBe(false);
    expect(branched.entries.map((e) => e.page)).toEqual([1, 5, 9]);

    // Cap at MAX_NAVIGATION_HISTORY.
    let long = createHistory(1);
    for (let i = 2; i <= MAX_NAVIGATION_HISTORY + 20; i++) {
      long = pushHistory(long, i - 1, i);
    }
    expect(long.entries.length).toBe(MAX_NAVIGATION_HISTORY);
    expect(long.index).toBe(MAX_NAVIGATION_HISTORY - 1);
  });
});

describe('Phase 6 bookmarks persistence & store', () => {
  it('toggles, renames, sorts by page number, and deletes bookmarks', async () => {
    const store = createBookmarkStore();
    await store.openDocument('doc-1');
    const b8 = await store.togglePage('doc-1', 8, 'Page 8');
    const b2 = await store.togglePage('doc-1', 2, 'Intro');
    expect(b8).toBeDefined();
    expect(b2).toBeDefined();
    expect(store.getSnapshot().bookmarks.map((b) => b.pageNumber)).toEqual([2, 8]);

    await store.rename(b8!, 'Results & Discussion');
    expect(store.getSnapshot().bookmarks[1].title).toBe('Results & Discussion');
    expect((await bookmarkStorage.list('doc-1'))[1].title).toBe('Results & Discussion');

    // Toggling existing page removes it.
    await store.togglePage('doc-1', 2, 'Intro');
    expect(store.getSnapshot().bookmarks.map((b) => b.pageNumber)).toEqual([8]);
  });
});
