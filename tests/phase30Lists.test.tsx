// @vitest-environment jsdom

import { cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ListMotion, MAX_MOVING_CHANGES } from '../src/utils/listMotion';
import { setMotionPreference } from '../src/utils/motion';

const ROW = 32;
const VIEW = 320;
interface Played { id: string; frames: Keyframe[]; animation: { playState: string; cancel: ReturnType<typeof vi.fn> }; end: () => Promise<void> }
let played: Played[] = [];
/** Where a moving row is drawn, on top of its place in the layout. */
let drawn: Record<string, number> = {};
/** Set for lists whose rows hold other rows: every row's own top. */
let tops: Record<string, number> | undefined;
let heights: Record<string, number> = {};

const nameOf = (node: Element) => node.getAttribute('data-row') ?? node.textContent!;
const rows = () => [...document.querySelectorAll<HTMLElement>('[data-row]')];
const leaving = () => [...document.querySelectorAll<HTMLElement>('li[inert]')];
const scroller = () => document.querySelector<HTMLElement>('.scroll-area')!;

beforeEach(() => {
  played = [];
  drawn = {};
  tops = undefined;
  heights = {};
  setMotionPreference('full');
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const box = (top: number, height: number) => ({ top, left: 0, width: 200, height, bottom: top + height, right: 200, x: 0, y: top }) as DOMRect;
    if (this.classList.contains('scroll-area')) return box(0, VIEW);
    if (tops) return box(tops[nameOf(this)] ?? 0, heights[nameOf(this)] ?? ROW);
    const index = rows().indexOf(this as HTMLElement);
    return index < 0 ? box(0, ROW) : box(index * ROW - scroller().scrollTop + (drawn[nameOf(this)] ?? 0), ROW);
  });
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    value(this: HTMLElement, frames: Keyframe[]) {
      let finish = () => {};
      let fail = (_: unknown) => {};
      const finished = new Promise<void>((resolve, reject) => { finish = resolve; fail = reject; });
      const animation = {
        playState: 'running', finished,
        cancel: vi.fn(() => { animation.playState = 'idle'; fail(new DOMException('', 'AbortError')); }),
      };
      finished.catch(() => undefined);
      played.push({ id: nameOf(this), frames, animation, end: async () => { animation.playState = 'finished'; finish(); await finished; await Promise.resolve(); } });
      return animation;
    },
  });
});
afterEach(() => {
  cleanup();
  Reflect.deleteProperty(Element.prototype, 'animate');
  setMotionPreference('system');
  vi.restoreAllMocks();
});

function List({ ids, view = 'a' }: { ids: string[]; view?: string }) {
  const root = useRef<HTMLDivElement>(null);
  return <div className="scroll-area"><div ref={root}>
    <ListMotion root={root} order={ids} view={view} />
    {ids.length > 0 && <ul>{ids.map((id) => <li key={id} data-row={id}><span id={`name-${id}`}>{id}</span></li>)}</ul>}
  </div></div>;
}
const show = (ids: string[], view?: string) => {
  const shown = render(<List ids={ids} view={view} />);
  return (next: string[], nextView = view) => shown.rerender(<List ids={next} view={nextView} />);
};
const from = (id: string) => played.find((item) => item.id === id)?.frames[0];

it('slides the rows below up while the row that went fades over its old place', async () => {
  const update = show(['a', 'b', 'c', 'd']);
  update(['a', 'c', 'd']);
  expect(rows().map(nameOf)).toEqual(['a', 'c', 'd']);
  expect(played.map(({ id }) => id)).toEqual(['c', 'd', 'b']);
  expect(from('c')).toMatchObject({ transform: 'translate3d(0px, 32px, 0)' });
  const [ghost] = leaving();
  expect(ghost).toHaveAttribute('aria-hidden', 'true');
  expect(ghost).toHaveStyle({ position: 'absolute', top: '32px', pointerEvents: 'none' });
  expect(ghost.querySelector('[id]')).toBeNull();
  expect(played.at(-1)!.frames.at(-1)).toMatchObject({ opacity: 0 });
  await played.at(-1)!.end();
  expect(leaving()).toHaveLength(0);
});

it('opens the gap again when a row comes back', () => {
  const update = show(['a', 'c', 'd']);
  update(['a', 'b', 'c', 'd']);
  expect(from('c')).toMatchObject({ transform: 'translate3d(0px, -32px, 0)' });
  expect(from('b')).toMatchObject({ opacity: 0, transform: 'translate3d(0px, 4px, 0)' });
  expect(from('a')).toBeUndefined();
});

it('goes on from where the rows are when a second change comes mid-way', () => {
  const update = show(['a', 'b', 'c', 'd']);
  update(['a', 'c', 'd']);
  const first = played.find(({ id }) => id === 'd')!;
  played = [];
  drawn = { d: 20 };
  const cancel = first.animation.cancel;
  cancel.mockImplementation(() => { drawn = {}; });
  update(['a', 'd']);
  expect(cancel).toHaveBeenCalled();
  // One row's height, and the 20px the first change still had to go.
  expect(from('d')).toMatchObject({ transform: 'translate3d(0px, 52px, 0)' });
  expect(leaving().map(nameOf).sort()).toEqual(['b', 'c']);
});

it('takes the fading row back when it is undone at once', () => {
  const update = show(['a', 'b', 'c']);
  update(['a', 'c']);
  expect(leaving()).toHaveLength(1);
  update(['a', 'b', 'c']);
  expect(leaving()).toHaveLength(0);
  expect(rows().map(nameOf)).toEqual(['a', 'b', 'c']);
});

it('plays nothing for another view, a first load, an emptied list, another list or a crowd', () => {
  const update = show([]);
  update(['a', 'b', 'c']);
  update(['a', 'c'], 'filtered');
  update(['x', 'y'], 'filtered');
  update(['x', 'y', ...Array.from({ length: MAX_MOVING_CHANGES + 1 }, (_, i) => `n${i}`)], 'filtered');
  update(['x'], 'other');
  update([], 'other');
  expect(played).toHaveLength(0);
  expect(leaving()).toHaveLength(0);
});

it('animates only the rows in view, and keeps the place when the change is above it', () => {
  const ids = Array.from({ length: 60 }, (_, i) => `r${i}`);
  const update = show(ids);
  update(ids.filter((id) => id !== 'r1'));
  // Ten rows fit; one more slides in from below the edge.
  expect(played.length).toBeLessThanOrEqual(11);
  played = [];
  scroller().scrollTop = 640;
  update(ids.filter((id) => id !== 'r1' && id !== 'r2'));
  expect(played).toHaveLength(0);
  expect(scroller().scrollTop).toBe(640 - ROW);
});

/** Cards that hold rows of their own, as a word holds its contexts. */
function Cards({ cards }: { cards: [string, string[]][] }) {
  const root = useRef<HTMLDivElement>(null);
  return <div className="scroll-area"><div ref={root}>
    <ListMotion root={root} order={cards.flatMap(([id, held]) => [id, ...held])} view="" />
    <ul>{cards.map(([id, held]) => <li key={id} data-row={id}><div>{held.map((row) => <p key={row} data-row={row} />)}</div></li>)}</ul>
  </div></div>;
}

it('moves a row by what its card does not already move it, and the card’s lower edge with them', async () => {
  tops = { w1: 0, a: 10, b: 20, w2: 60, c: 70 };
  const shown = render(<Cards cards={[['w1', ['a', 'b']], ['w2', ['c']]]} />);
  tops = { ...tops, b: 10, w2: 50, c: 60 };
  // jsdom reads the new places after the update and the old ones before it.
  const before = { w1: 0, a: 10, b: 20, w2: 60, c: 70 };
  const after = tops;
  tops = before;
  const read = vi.mocked(Element.prototype.getBoundingClientRect).getMockImplementation()!;
  vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(function (this: Element) {
    const gone = !document.querySelector('[data-row="a"]');
    tops = gone ? after : before;
    heights = { w1: gone ? 50 : 60 };
    return read.call(this);
  });
  shown.rerender(<Cards cards={[['w1', ['b']], ['w2', ['c']]]} />);
  expect(from('b')).toMatchObject({ transform: 'translate3d(0px, 10px, 0)' });
  expect(from('w2')).toMatchObject({ transform: 'translate3d(0px, 10px, 0)' });
  // Its card carries it.
  expect(from('c')).toBeUndefined();
  expect(document.querySelector('[data-row="w1"] [inert]')).not.toBeNull();
  const edge = document.querySelector('[data-row="w1"]')!.lastElementChild!;
  expect(edge).toHaveAttribute('aria-hidden', 'true');
  const follow = played.find(({ frames }) => frames[0].transform === 'translate3d(0px, 10px, 0)' && frames[0].opacity === undefined)!;
  await follow.end();
  expect(edge.isConnected).toBe(false);
});

it('counts a card with its rows as one change, and plays nothing for a new order alone', () => {
  const many = Array.from({ length: MAX_MOVING_CHANGES + 2 }, (_, i) => `c${i}`);
  const shown = render(<Cards cards={[['w1', many], ['w2', []]]} />);
  shown.rerender(<Cards cards={[['w2', []], ['w1', many]]} />);
  expect(played).toHaveLength(0);
  shown.rerender(<Cards cards={[['w2', []]]} />);
  const ghosts = document.querySelectorAll('[inert]');
  expect(ghosts).toHaveLength(1);
  expect(ghosts[0].querySelector('[data-row]')).toBeNull();
});

it('turns the browser’s own scroll correction off for the change only', async () => {
  const update = show(['a', 'b', 'c']);
  update(['a', 'c']);
  expect(scroller().style.overflowAnchor).toBe('none');
  await new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))); });
  expect(scroller().style.overflowAnchor).toBe('');
});

it('keeps the place under reduced motion too', () => {
  setMotionPreference('reduced');
  const ids = Array.from({ length: 60 }, (_, i) => `r${i}`);
  const update = show(ids);
  scroller().scrollTop = 640;
  update(ids.slice(1));
  expect(scroller().scrollTop).toBe(640 - ROW);
  expect(played).toHaveLength(0);
});

it('changes at once under reduced motion', () => {
  setMotionPreference('reduced');
  const update = show(['a', 'b', 'c']);
  update(['a', 'c']);
  expect(rows().map(nameOf)).toEqual(['a', 'c']);
  expect(played).toHaveLength(0);
  expect(leaving()).toHaveLength(0);
});
