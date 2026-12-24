// @vitest-environment jsdom

import { act, cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { IndexTabs, TextSwitcher } from '../src/components/layout/switchers';
import { setMotionPreference } from '../src/utils/motion';
import { useSlidingIndicator } from '../src/utils/slidingIndicator';

const WIDTH = 80;
const played: { node: HTMLElement; frames: Keyframe[] }[] = [];
let reads = 0;
let resized: (() => void)[] = [];

beforeEach(() => {
  played.length = 0;
  resized = [];
  setMotionPreference('full');
  const size = (value: number) => function (this: HTMLElement) { return this.dataset.gone ? 0 : value; };
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(size(WIDTH));
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(size(32));
  vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function (this: HTMLElement) { return this.parentElement; });
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
    reads++;
    return this.matches('button') ? [...this.parentElement!.children].indexOf(this) * WIDTH : 0;
  });
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resized.push(callback); }
    observe() {}
    disconnect() {}
  });
  Object.defineProperty(HTMLElement.prototype, 'animate', {
    configurable: true,
    value(this: HTMLElement, frames: Keyframe[]) {
      played.push({ node: this, frames });
      return { finished: Promise.resolve(), playState: 'finished', pending: false, cancel() {} };
    },
  });
});
afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  setMotionPreference('system');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const options = ['a', 'b', 'c'].map((id) => ({ id, label: id }));
const line = () => document.querySelector<HTMLElement>('.selection-line')!;

it.each([
  ['tab row', (active: string) => <IndexTabs name="t" ariaLabel="t" tabs={options} active={active} setTab={() => {}} />],
  ['switcher', (active: string) => <TextSwitcher name="s" ariaLabel="s" options={options} active={active} setMode={() => {}} />],
] as const)('has one line per %s, which slides to the new choice', (_name, view) => {
  const shown = render(view('a'));
  expect(document.querySelectorAll('.selection-line')).toHaveLength(1);
  expect(line()).toHaveAttribute('data-ready', 'true');
  expect(line()).toHaveAttribute('aria-hidden', 'true');
  expect(line().style.left).toBe('0px');
  expect(played).toHaveLength(0);

  shown.rerender(view('c'));
  expect(line().style.left).toBe(`${2 * WIDTH}px`);
  expect(played).toHaveLength(1);
  expect(played[0].frames[0].transform).toContain(`translate3d(${-2 * WIDTH}px, 0px, 0)`);

  act(() => setMotionPreference('reduced'));
  shown.rerender(view('b'));
  expect(line().style.left).toBe(`${WIDTH}px`);
  expect(played).toHaveLength(1);
});

it('reads the layout only for a new choice or size, not whenever its panel updates', () => {
  const view = (active: string) => <IndexTabs name="t" ariaLabel="t" tabs={options.map((tab) => ({ ...tab }))} active={active} setTab={() => {}} />;
  const shown = render(view('a'));
  reads = 0;
  shown.rerender(view('a'));
  shown.rerender(view('a'));
  expect(reads).toBe(0);
  resized.at(-1)!();
  expect(reads).toBeGreaterThan(0);
  expect(played).toHaveLength(0);
});

function Rows({ rows, current, slides }: { rows: string[]; current: string; slides: () => boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const marker = useSlidingIndicator(root, '[aria-current]', current, 2, slides);
  return <div ref={root}>
    {rows.map((id) => <button key={id} aria-current={id === current || undefined}>{id}</button>)}
    <span ref={marker} data-testid="marker" />
  </div>;
}

it('fades in where it may not slide, or where the row was not shown until now', () => {
  let slides = false;
  const view = (rows: string[], current: string) => <Rows rows={rows} current={current} slides={() => slides} />;
  const shown = render(view(['a', 'b', 'c'], 'a'));
  expect(played).toHaveLength(0);
  shown.rerender(view(['a', 'b', 'c'], 'c'));
  expect(played.at(-1)!.frames[0]).toEqual({ opacity: 0 });
  slides = true;
  shown.rerender(view(['a', 'b', 'c'], 'b'));
  expect(played.at(-1)!.frames[0].transform).toContain('translate3d(80px');

  // The new heading's branch is still closed: the marker waits for it, then fades in.
  shown.rerender(view(['a', 'b', 'c'], 'd'));
  expect(shown.getByTestId('marker')).not.toHaveAttribute('data-ready');
  expect(played).toHaveLength(2);
  shown.rerender(view(['a', 'b', 'c', 'd'], 'd'));
  expect(played).toHaveLength(3);
  expect(played.at(-1)!.frames[0]).toEqual({ opacity: 0 });

  // Its branch closed and opened by hand: it goes and returns with the row, without motion of its own.
  shown.rerender(view(['a', 'b', 'c'], 'd'));
  expect(shown.getByTestId('marker')).not.toHaveAttribute('data-ready');
  shown.rerender(view(['a', 'b', 'c', 'd'], 'd'));
  expect(shown.getByTestId('marker')).toHaveAttribute('data-ready', 'true');
  expect(played).toHaveLength(3);
});
