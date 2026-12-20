import { expect, it, vi } from 'vitest';
import { PdfRenderScheduler, PREDICTED, VISIBLE_AFTER_GAP } from '../src/core/pdf/renderScheduler';
import { RapidScroll } from '../src/components/viewer/forwardPreload';

function setup() {
  const scheduler = new PdfRenderScheduler();
  const starts: string[] = [];
  function add(name: string, pane: string, priority: number) {
    let finish!: () => void;
    const done = new Promise<void>(resolve => { finish = resolve; });
    const handle = scheduler.schedule({
      getPriority: () => priority, pane,
      run() { starts.push(name); return done; },
    });
    return { ...handle, finish };
  }
  return { starts, add };
}

it('gives a waiting visible page the second slot only after an input gap', async () => {
  const trace = vi.fn();
  vi.stubGlobal('__readingTrace', trace);
  try {
    const { starts, add } = setup();
    const a = add('first', 'left', PREDICTED);
    const b = add('second', 'left', PREDICTED);
    expect(starts).toEqual(['first', 'second']);
    const c = add('next', 'left', PREDICTED);
    const d = add('blank', 'left', VISIBLE_AFTER_GAP);
    b.finish();
    await b.promise;
    expect(starts.at(-1)).toBe('blank');
    expect(trace).toHaveBeenCalledWith('slot-yield', undefined, 4);
    a.finish();
    d.finish();
    c.finish();
    await Promise.all([a.promise, c.promise, d.promise]);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('shares across panes and restores normal priority after cancellation', async () => {
  const { starts, add } = setup();
  const left = add('left-1', 'left', PREDICTED);
  const current = add('current', 'left', 0);
  const next = add('left-2', 'left', PREDICTED);
  const other = add('right-1', 'right', PREDICTED);
  const late = add('right gap', 'right', VISIBLE_AFTER_GAP);
  const stationary = add('stationary', 'right', 0);
  current.finish();
  await current.promise;
  expect(starts.at(-1)).toBe('stationary');
  stationary.finish();
  await stationary.promise;
  expect(starts.at(-1)).toBe('right-1');
  left.cancel();
  await expect(left.promise).rejects.toMatchObject({name:'AbortException'});
  expect(starts.at(-1)).toBe('left-2');
  left.finish();
  next.finish();
  other.finish();
  late.finish();
  await Promise.all([next.promise, other.promise, late.promise]);
});

it('preserves predictions during steady motion and isolates timing per pane', () => {
  const fast = new RapidScroll();
  const slow = new RapidScroll();
  for (let i = 0; i <= 3; i++) {
    fast.move(850 * i, i * 25);
    slow.move(850 * i, i * 48);
  }
  expect(fast.direction(108)).toBe(1);
  expect(fast.late(108)).toBe(false);
  expect(fast.late(109)).toBe(true);
  expect(slow.late(178)).toBe(false);
  expect(slow.late(192)).toBe(true);
  expect(slow.direction(200)).toBe(0);
  slow.reset();
  expect(slow.direction(201)).toBe(0);
});
