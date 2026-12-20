// @vitest-environment jsdom
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, expect, it, vi } from 'vitest';
import { forgetGeometry, readCachedGeometry } from '../src/core/pdf/geometryCache';

function fixture(numPages = 500) {
  const getPage = vi.fn(async (n: number) => ({
    getViewport: () => ({ width: n, height: 700, rotation: n % 2 ? 90 : 0 }),
  }));
  return { numPages, getPage } as unknown as PDFDocumentProxy;
}
const signal = new AbortController().signal;
afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

it('reuses complete geometry only for the matching hash and page count, and forgets deleted documents', async () => {
  const doc = fixture();
  const pages = await readCachedGeometry(doc, signal, 'a');
  expect(await readCachedGeometry(doc, signal, 'a')).toEqual(pages);
  expect(doc.getPage).toHaveBeenCalledTimes(500);
  await readCachedGeometry(doc, signal, 'b');
  expect(doc.getPage).toHaveBeenCalledTimes(1000);
  const other = fixture(501);
  await readCachedGeometry(other, signal, 'b');
  forgetGeometry('a');
  await readCachedGeometry(other, signal, 'b');
  expect(other.getPage).toHaveBeenCalledTimes(501);
  forgetGeometry('b');
  await readCachedGeometry(other, signal, 'b');
  expect(other.getPage).toHaveBeenCalledTimes(1002);
});

it('rebuilds damaged and obsolete records and respects cancellation even on hits', async () => {
  const doc = fixture();
  await readCachedGeometry(doc, signal, 'a');
  const key = sessionStorage.key(0)!;
  const value = JSON.parse(sessionStorage.getItem(key)!);
  for (const invalid of ['{', JSON.stringify({...value,version:0}), JSON.stringify(value).replace('"width":1,','"width":0,')]) {
    sessionStorage.setItem(key, invalid);
    await readCachedGeometry(doc, signal, 'a');
  }
  expect(doc.getPage).toHaveBeenCalledTimes(2000);
  await expect(readCachedGeometry(doc, AbortSignal.abort(), 'a')).rejects.toMatchObject({name:'AbortError'});
});

it('does not block opening on quota failure or cache small documents', async () => {
  const store = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
  expect(await readCachedGeometry(fixture(1), signal, 'a')).toHaveLength(1);
  expect(store).not.toHaveBeenCalled();
  expect(await readCachedGeometry(fixture(), signal, 'a')).toHaveLength(500);
  expect(store).toHaveBeenCalledOnce();
});
