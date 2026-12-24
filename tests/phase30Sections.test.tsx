// @vitest-environment jsdom

import { act, cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useRisingFoot } from '../src/components/layout/useRisingFoot';
import { slideRows } from '../src/utils/listMotion';
import { setMotionPreference } from '../src/utils/motion';

interface Played { node: HTMLElement; frames: Keyframe[]; animation: { playState: string; cancel: () => void }; end: () => Promise<void> }
let played: Played[] = [];
let boxes: Record<string, [top: number, height: number]> = {};
let size = { width: 300, height: 33 };
let resized: () => void = () => {};
const byId = (id: string) => document.getElementById(id)!;
const of = (id: string) => played.find(({ node }) => node.id === id)?.frames;

beforeEach(() => {
  played = [];
  size = { width: 300, height: 33 };
  setMotionPreference('full');
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const [top, height] = boxes[this.id] ?? [0, 0];
    return { top, height, bottom: top + height, left: 0, right: 200, width: 200, x: 0, y: top } as DOMRect;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => size.width);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => size.height);
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resized = callback; }
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal('DOMMatrixReadOnly', class {
    f: number;
    constructor(transform: string) { this.f = Number(/, (-?[\d.]+)px/.exec(transform)?.[1] ?? 0); }
  });
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    value(this: HTMLElement, frames: Keyframe[]) {
      let finish = () => {};
      let fail = (_: unknown) => {};
      const finished = new Promise<void>((resolve, reject) => { finish = resolve; fail = reject; });
      finished.catch(() => undefined);
      const animation = { playState: 'running', finished, cancel() { animation.playState = 'idle'; fail(new Error('cancelled')); } };
      played.push({ node: this, frames, animation, end: async () => { animation.playState = 'finished'; finish(); await finished; await Promise.resolve(); } });
      return animation;
    },
  });
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  Reflect.deleteProperty(Element.prototype, 'animate');
  setMotionPreference('system');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** A branch between two others, in a list that scrolls. */
function branches() {
  document.body.innerHTML = `<div class="scroll-area" id="view"><ul id="list">
    <li id="above"></li><li id="branch"><div id="toggle"></div></li><li id="below"></li><li id="far"></li></ul></div>`;
  boxes = { view: [0, 300], list: [0, 1000], above: [0, 30], branch: [30, 30], toggle: [30, 30], below: [60, 30], far: [500, 30] };
}
const open = () => {
  byId('branch').insertAdjacentHTML('beforeend', '<ul id="kids"></ul>');
  boxes = { ...boxes, branch: [30, 130], kids: [60, 100], below: [160, 30], far: [600, 30] };
};
const close = () => {
  byId('kids').remove();
  boxes = { ...boxes, branch: [30, 30], below: [60, 30], far: [500, 30] };
};

it('uncovers a section while what is below makes room, and closes the gap again', () => {
  branches();
  slideRows(byId('branch'), open);
  expect(of('below')![0].transform).toBe('translate3d(0px, -100px, 0)');
  expect(of('branch')![0]).toEqual({ clipPath: 'inset(-24px -24px 100px)' });
  expect(of('kids')![0]).toEqual({ opacity: 0 });
  // Nothing else is touched: not what's above, nor what's out of view.
  expect(played.map(({ node }) => node.id).sort()).toEqual(['below', 'branch', 'kids']);

  played = [];
  slideRows(byId('branch'), close);
  expect(of('below')![0].transform).toBe('translate3d(0px, 100px, 0)');
  expect(played).toHaveLength(1);
});

it('just makes the change under reduced motion', () => {
  branches();
  setMotionPreference('reduced');
  slideRows(byId('branch'), open);
  expect(byId('kids')).not.toBeNull();
  expect(played).toHaveLength(0);
});

function Panel({ owner = 'a', body }: { owner?: string; body?: string }) {
  const section = useRef<HTMLElement>(null);
  const press = useRisingFoot(section, owner);
  return <aside>
    <div id="above" />
    <section ref={section} id="foot">
      <button type="button" onClick={() => press(body ? document.getElementById('body') : undefined)}>Details</button>
      {body && <div id="body" role="group"><p id="inner">{body}</p></div>}
    </section>
  </aside>;
}
const grow = (height: number) => act(() => { size = { ...size, height }; resized(); });

it('rises once, and goes on upwards when more content arrives late', async () => {
  const shown = render(<Panel />);
  act(() => shown.getByText('Details').click());
  shown.rerender(<Panel body="facts" />);
  grow(159);
  expect(of('foot')![0]).toEqual({ transform: 'translate3d(0, 126px, 0)', clipPath: 'inset(-24px 0 126px)' });
  expect(byId('above').style.marginBottom).toBe('-126px');

  // Half-way, 60px short of its place, the overview arrives.
  const first = played[0].animation;
  byId('foot').style.transform = 'translate3d(0, 60px, 0)';
  grow(438);
  expect(first.playState).toBe('idle');
  expect(played.at(-1)!.frames[0].transform).toBe('translate3d(0, 339px, 0)');
  await act(() => played.at(-1)!.end());
  expect(byId('above').style.marginBottom).toBe('');
});

it('sinks with a picture of what it held, without ids, roles or a way in', async () => {
  size.height = 438;
  const shown = render(<Panel body="overview" />);
  act(() => shown.getByText('Details').click());
  shown.rerender(<Panel />);
  grow(33);
  expect(of('foot')![0].transform).toBe('translate3d(0, -405px, 0)');
  const picture = document.querySelector('#foot > [inert]')!;
  expect(picture).toHaveTextContent('overview');
  expect(picture).toHaveAttribute('aria-hidden', 'true');
  expect(document.querySelector('#body, #inner, #foot [role]')).toBeNull();
  await act(() => played[0].end());
  expect(document.querySelector('#foot > [inert]')).toBeNull();
});

it.each([
  ['the panel is resized', () => { size.width = 280; }],
  ['the window is resized', () => { vi.stubGlobal('innerHeight', 500); }],
  ['another document is shown', undefined],
  ['motion is reduced', () => { act(() => setMotionPreference('reduced')); }],
])('only changes size when %s', (_case, change) => {
  const shown = render(<Panel body="overview" />);
  act(() => shown.getByText('Details').click());
  played = [];
  change?.();
  shown.rerender(<Panel body="overview" owner={change ? 'a' : 'b'} />);
  grow(438);
  expect(played).toHaveLength(0);
  expect(byId('above').style.marginBottom).toBe('');
});
