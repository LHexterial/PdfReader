import { afterEach, expect, it, vi } from 'vitest';
import { BitmapWork } from '../src/core/pdf/bitmapWork';

afterEach(() => vi.unstubAllGlobals());

it('accounts for simultaneous scratch and pending bytes, releasing each reservation once', () => {
  const work = new BitmapWork(() => 100);
  const release = work.reserve('scratch', 60)!;
  expect(work.reserve('pending', 41)).toBeUndefined();
  const done = work.reserve('pending', 40)!;
  release();
  release();
  expect(work.reserve('scratch', 61)).toBeUndefined();
  done();
  expect(work.reserve('scratch', 100)).toBeTypeOf('function');
});

it('limits concurrent captures and returns capacity on failure and completion', async () => {
  const work = new BitmapWork(() => 100);
  const image = {} as ImageBitmap;
  const canvas = { width: 2, height: 2 } as HTMLCanvasElement;
  const copy = vi.fn().mockRejectedValueOnce(new Error('copy')).mockResolvedValue(image);
  vi.stubGlobal('createImageBitmap', copy);
  const first = work.copy(canvas);
  const second = work.copy(canvas);
  const third = work.copy(canvas);
  await expect(first).rejects.toThrow('copy');
  expect(await second).toBe(image);
  expect(await third).toBeUndefined();
  expect(copy).toHaveBeenCalledTimes(2);
  expect(await work.copy(canvas)).toBe(image);
  expect(work.reserve('scratch', 100)).toBeTypeOf('function');
});
