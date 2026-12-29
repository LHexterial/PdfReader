// @vitest-environment jsdom
import { Profiler } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BlockList } from '../src/components/notebook/BlockList';
import { SourceCiteContext, StudyResponse } from '../src/components/translation/StudyResult';
import { textBlock, type Block } from '../src/core/notebook/model';
import { plateExamples } from '../src/core/plates/instructions';
import { linkSections, linkWords } from '../src/core/plates/words';

const fence = (value: unknown) => '```plate\n' + JSON.stringify(value) + '\n```';
const flow = (title: string, more = {}) => ({ v: 1, type: 'flow', title, nodes: [{ id: 'a', label: title + ' start', ...more }, { id: 'b', label: title + ' end' }],
  edges: [{ from: 'a', to: 'b' }] });
const timeline = { v: 1, type: 'timeline', title: 'Study', events: [{ at: 7, when: 'Week 7', label: 'Test' }, { at: 1, when: 'Week 1', label: 'Pilot' }] };
const text = (...parts: string[]) => linkWords([parts.join('\n\n')])[0];
const word = (name: string) => screen.getByRole('button', { name });
const lit = () => [...document.querySelectorAll('.plate [data-on]')].map(el =>
  el.closest('.plate')!.getAttribute('aria-label') + ':' + (el as HTMLElement).dataset.part);
const key = (name: string) => fireEvent.keyDown(document.activeElement!, { key: name });

beforeEach(() => { vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(420); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('gives a place only to words whose part is drawn', () => {
  const { text: shown, linked } = text('[true](#treated) [gone](#nobody) [n](#n) `[code](#treated)` [forged](#treated@5.5)', fence(plateExamples.function));
  expect(shown.split('\n')[0]).toBe('[true](#treated@0.0) [gone](#nobody) [n](#n) `[code](#treated)` [forged](#treated-5.5)');
  expect(linked).toBe(' 0:treated ');
  // Still being written, broken, or in the examples of a longer fence.
  for (const plate of [fence(plateExamples.function).slice(0, -3), fence({ v: 1, type: 'function' }), '````md\n' + fence(plateExamples.function) + '\n````'])
    expect(text('[true](#treated)', plate)).toEqual({ text: '[true](#treated)\n\n' + plate, linked: ' ' });
  // Events count from the earliest, as they are drawn.
  expect(text('[pilot](#t0) [none](#t2)', fence(timeline)).text).toContain('[pilot](#t0@0.0) [none](#t2)');
  // Labels inside a plate are never rewritten.
  expect(text('[x](#a)', fence(flow('[y](#a)'))).text.endsWith(fence(flow('[y](#a)')))).toBe(true);
});

it('points to one of two plates with the same id: its own text first, then the next, then the last before', () => {
  const one = fence(flow('One')), two = fence(flow('Two'));
  expect(text('[w](#a)', one, '[x](#a)', two, '[y](#a)').text.match(/@[-\d.]+/g)).toEqual(['@0.0', '@0.1', '@0.1']);
  expect(linkWords([one, '[w](#a)', two, '[x](#a)', '[y](#a)\n\n' + one, two]).map(l => /@[-\d.]+/.exec(l.text)?.[0]))
    .toEqual([undefined, '@1.0', undefined, '@1.0', '@0.0', undefined]);
});

it('keeps to the section and to six words in it', () => {
  const words = (n: number) => Array.from({ length: n }, () => '[w](#a)').join(' ');
  const blocks = [textBlock(words(7)), textBlock(fence(flow('One'))), textBlock('## Next'), textBlock(words(2))];
  const linked = linkSections(blocks).map(l => l.text.match(/@/g)?.length ?? 0);
  expect(linked).toEqual([6, 0, 0, 0]);
  expect(linkSections([...blocks, textBlock(fence(flow('Two')))]).map(l => l.text.match(/@/g)?.length ?? 0)).toEqual([6, 0, 0, 2, 0]);
});

it('previews, holds and releases by pointer and keyboard without drawing anything again', async () => {
  const draws = vi.fn();
  const outer = vi.fn();
  const { container } = render(<div onKeyDown={outer}><Profiler id="answer" onRender={draws}><StudyResponse content={
    'The [true effect](#treated) and [no effect](#none), not [this](#nobody).\n\n' + fence(plateExamples.function)} /></Profiler></div>);
  await screen.findByRole('figure');
  expect(screen.queryByRole('button', { name: 'this' })).toBeNull();
  expect(container.querySelector('p')).toHaveTextContent('not this.');
  const [treated, none] = [container.querySelector<HTMLElement>('[data-word="treated"]')!, container.querySelector<HTMLElement>('[data-word="none"]')!];
  draws.mockClear();
  const on = () => [...new Set(lit())];
  fireEvent.pointerEnter(treated);
  expect(on()).toEqual(['More data, less overlap:treated']);
  expect(treated).toHaveAttribute('aria-pressed', 'false');
  fireEvent.pointerLeave(treated);
  expect(on()).toEqual([]);
  act(() => none.focus());
  expect(on()).toEqual(['More data, less overlap:none']);
  fireEvent.pointerEnter(treated);
  fireEvent.pointerLeave(treated);
  expect(on()).toEqual(['More data, less overlap:none']);
  fireEvent.click(none);
  expect(none).toHaveAttribute('aria-pressed', 'true');
  // Held: passing over another word changes nothing, and neither does leaving.
  fireEvent.pointerEnter(treated);
  act(() => none.blur());
  expect(on()).toEqual(['More data, less overlap:none']);
  fireEvent.click(treated);
  expect([none, treated].map(w => w.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
  act(() => treated.focus());
  key('Escape');
  expect(on()).toEqual([]);
  expect(outer).not.toHaveBeenCalled();
  // With nothing held, Escape belongs to whatever is around the answer.
  key('Escape');
  expect(outer).toHaveBeenCalledOnce();
  fireEvent.click(treated);
  fireEvent.click(treated);
  expect(on()).toEqual([]);
  expect(draws).not.toHaveBeenCalled();
});

it('finds the words from a curve, its name, an event and a step', async () => {
  const { container } = render(<StudyResponse content={['[true effect](#treated)', fence(plateExamples.function),
    '[the pilot](#t0)', fence(timeline), '[first](#a) and [again](#a)', fence(flow('Plan'))].join('\n\n')} />);
  const plan = await screen.findByRole('button', { name: 'Plan start' });
  const curve = container.querySelector('.plate-marks [data-part="treated"] .plate-link-hit')!;
  const treated = container.querySelector('[data-word="treated"]')!;
  fireEvent.click(curve);
  expect(treated).toHaveFocus();
  expect(treated).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(curve);
  expect(lit()).toEqual([]);
  // A curve no word names has nothing to press.
  expect(container.querySelectorAll('.plate-link-hit')).toHaveLength(1);
  fireEvent.click(container.querySelector('[data-part="none"] .plate-line')!);
  expect(lit()).toEqual([]);
  fireEvent.click(container.querySelector('.plate-key button')!);
  expect(treated).toHaveFocus();
  fireEvent.click(word('Pilot'));
  expect(word('the pilot')).toHaveFocus();
  expect(lit()).toEqual(['Study:t0']);
  expect(screen.queryByRole('button', { name: 'Test' })).toBeNull();
  // Both words of the step are marked, and the first takes the focus.
  plan.focus();
  key('Enter');
  expect(word('first')).toHaveFocus();
  expect(word('again')).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('button', { name: 'Plan end' })).toBeNull();
});

it('lights words beside what a part already does', async () => {
  const open = vi.fn();
  render(<SourceCiteContext value={{ sources: [{ page: 4 }], open }}><StudyResponse content={['[rest](#a)',
    fence({ ...flow('Map'), type: 'concept' }), '[step](#b)', fence({ ...flow('Plan'), nodes: [{ id: 'b', label: 'Cited', cites: ['s1'] }], edges: [] })].join('\n\n')} />
  </SourceCiteContext>);
  const node = await screen.findByRole('button', { name: 'Map start' });
  act(() => (node as unknown as SVGElement).focus());
  key(' ');
  expect(node).toHaveFocus();
  expect(node).toHaveAttribute('aria-expanded', 'true');
  expect(word('rest')).toHaveAttribute('aria-pressed', 'true');
  key('Enter');
  expect(node).toHaveAttribute('aria-expanded', 'false');
  expect(lit()).toEqual([]);
  // First what is held, then the details.
  key('Enter');
  key('Escape');
  expect(lit()).toEqual([]);
  expect(node).toHaveAttribute('aria-expanded', 'true');
  key('Escape');
  expect(node).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(word('Cited, p. 4'));
  expect(open).toHaveBeenCalledWith(0);
  expect(word('step')).toHaveAttribute('aria-pressed', 'true');
});

it('links across the blocks of a sheet section, and only the plate a word means', async () => {
  const items = [textBlock('See [one](#a).'), textBlock(fence(flow('One'))), textBlock('## Next'), textBlock('See [two](#a).'), textBlock(fence(flow('Two')))];
  const show = (blocks: Block[]) => <BlockList margin={false} items={blocks} onChange={vi.fn()} onType={vi.fn()} onFocus={vi.fn()} onJump={vi.fn()} />;
  const { rerender } = render(show(items));
  const start = await screen.findByRole('button', { name: 'Two start' });
  fireEvent.click(word('two'));
  expect(lit()).toEqual(['Two:a']);
  expect(word('one')).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(word('one'));
  expect(lit()).toEqual(['One:a']);
  fireEvent.click(start);
  expect(word('two')).toHaveFocus();
  expect(lit()).toEqual(['Two:a']);
  // Its plate gone, the word is plain text again. Without the heading it means the other one.
  rerender(show(items.slice(0, 4)));
  expect(screen.queryByRole('button', { name: 'two' })).toBeNull();
  rerender(show([...items.slice(0, 2), items[3]]));
  fireEvent.click(word('two'));
  expect(lit()).toEqual(['One:a']);
});
