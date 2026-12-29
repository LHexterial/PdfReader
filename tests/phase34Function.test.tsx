// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { Profiler, useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DURATION } from '../src/utils/motionTokens';
import { plateExamples } from '../src/core/plates/instructions';
import { withPositions } from '../src/core/plates/schema';
import { textBlock, visible } from '../src/core/notebook/model';
import { flushSheets, loadSheets } from '../src/core/sheet/storage';
import { sheetSession } from '../src/store/sheetSession';
import { getDatabase } from '../src/core/storage/db';
import { PlateHostContext, type PlateHost } from '../src/components/plates/host';
import { StudyResponse } from '../src/components/translation/StudyResult';
import { BlockList, retype } from '../src/components/notebook/BlockList';

const source = JSON.stringify(plateExamples.function);
const fence = (s: string) => '```plate\n' + s + '\n```';
const moved = withPositions(source, { n: 50 });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

async function prepare(id: string) {
  await (await getDatabase()).put('documents', { id, name: 'A.pdf' } as never);
  const session = sheetSession(id);
  const begin = (messageId: string, instead?: string) => session.begin({
    messageId, instead, name: 'A.pdf', question: '', cutoff: 0, stop() {}, onStart() {},
  });
  const items = () => visible(session.getSnapshot().sheet!);
  const first = await begin('first');
  first.write([{ op: 'add', text: 'Before', done: true }], []);
  first.end('done');
  const second = await begin('second');
  second.write([{ op: 'add', text: fence(source), done: true }], []);
  second.end('done');
  const block = items()[1];
  return { session, items, begin, block, tune: () => session.tune(block.id, fence(moved)) };
}

it('carries Undo change through a saved move without taking authorship', async () => {
  const { session, items, block, tune } = await prepare('tune-undo');
  tune();
  const { revised, sheet } = session.getSnapshot();
  expect(revised).toBe(sheet!.updatedAt);
  expect(items()[1]).toEqual({ ...block, text: fence(moved), updatedAt: expect.any(Number) });
  await flushSheets();
  expect(visible((await loadSheets('tune-undo'))[0])[1].text).toBe(fence(moved));
  session.step(true);
  expect(items().map(b => b.text)).toEqual(['Before']);
});

it('retries the same reply after moving', async () => {
  const { items, begin, tune } = await prepare('tune-retry');
  tune();
  const retry = await begin('third', 'second');
  retry.write([{ op: 'add', text: 'Again', done: true }], []);
  retry.end('done');
  expect(items().map(b => b.text)).toEqual(['Before', 'Again']);
});

it('keeps a move while the next reply writes another block', async () => {
  const { items, begin, tune } = await prepare('tune-live');
  const live = await begin('third');
  live.write([{ op: 'add', text: 'Oth', done: false }], []);
  tune();
  live.write([{ op: 'add', text: 'Other', done: true }], []);
  live.end('done');
  expect(items().map(b => b.text)).toEqual(['Before', fence(moved), 'Other']);
});

function measure() {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(480);
}

it('updates both paths and the active probe directly, then commits the table once on release', async () => {
  measure();
  const onMove = vi.fn(), renderCount = vi.fn();
  const show = (text: string, host: PlateHost = { onMove }) =>
    <Profiler id="figure" onRender={renderCount}><PlateHostContext value={host}>
      <StudyResponse content={fence(text)} />
    </PlateHostContext></Profiler>;
  const { container, rerender } = render(show(source));
  const slider = await screen.findByLabelText('sample size');
  const probe = screen.getByLabelText('Read values');
  slider.focus();
  fireEvent.input(probe, { target: { value: '80' } });
  const reading = probe.getAttribute('aria-valuetext');
  const lines = () => Array.from(container.querySelectorAll('.plate-marks .plate-line'), path => path.getAttribute('d'));
  const axes = () => Array.from(container.querySelectorAll('.plate-grid, .plate-art text'), node => node.outerHTML);
  const table = () => container.querySelector('table')!.textContent;
  const before = lines(), grid = axes(), values = table();
  renderCount.mockClear();
  for (let i = 0; i < 60; i++) fireEvent.input(slider, { target: { value: String(21 + i % 30) } });
  expect(renderCount).not.toHaveBeenCalled();
  expect(onMove).not.toHaveBeenCalled();
  expect(table()).toBe(values);
  expect(probe.getAttribute('aria-valuetext')).not.toBe(reading);
  expect(container.querySelector('output')).toHaveTextContent('50');
  expect(axes()).toEqual(grid);
  lines().forEach((d, i) => expect(d).not.toBe(before[i]));
  const after = lines();
  rerender(show(source, { onMove, live: true }));
  expect(lines()).toEqual(after);
  fireEvent.change(slider);
  expect(onMove).toHaveBeenCalledExactlyOnceWith(0, { n: 50 });
  expect(table()).not.toBe(values);
  rerender(show(moved));
  expect(slider).toHaveFocus();
  expect(lines()).toEqual(after);
  expect(container.querySelector('.plate')).not.toHaveAttribute('data-print');
  rerender(show(source));
  expect(slider).toHaveValue('12');
  expect(lines()).toEqual(before);
});

it('restores memory positions, interrupts a glide and commits Reset once', async () => {
  measure();
  const onMove = vi.fn();
  render(<PlateHostContext value={{ positions: () => ({ n: 50 }), onMove }}>
    <StudyResponse content={fence(source)} />
  </PlateHostContext>);
  const slider = await screen.findByLabelText('sample size');
  expect(slider).toHaveValue('50');
  const button = screen.getByLabelText('Reset values');
  button.style.setProperty('--dur-3', DURATION[3] + 'ms');
  fireEvent.click(button);
  fireEvent.input(slider, { target: { value: '41' } });
  fireEvent.change(slider);
  expect(onMove).toHaveBeenCalledExactlyOnceWith(0, { n: 41 });
  fireEvent.click(button);
  await waitFor(() => expect(onMove).toHaveBeenLastCalledWith(0, { n: 12 }));
  expect(button).toHaveAttribute('data-idle');
  expect(onMove).toHaveBeenCalledTimes(2);
  expect(slider).toHaveValue('12');
});

function Row({ initial = fence(source), locked = false, save = vi.fn() }) {
  const [b, set] = useState({ ...textBlock(initial), assistantAdded: true });
  return <BlockList items={[b]} locked={locked} onJump={vi.fn()} onFocus={vi.fn()} onChange={vi.fn()} onType={vi.fn()}
    onPlate={(block, text, how) => {
      save(text, how);
      set(how === 'move' ? { ...b, text } : { ...retype(block, text), assistantAdded: false });
    }} />;
}

it('keeps a single figure in its row, preserves the AI mark on moves, and accepts unfinished edits', async () => {
  measure();
  const save = vi.fn();
  const { container } = render(<Row save={save} />);
  const slider = await screen.findByLabelText('sample size');
  expect(container.querySelector('textarea')).toBeNull();
  fireEvent.input(slider, { target: { value: '50' } });
  fireEvent.change(slider);
  expect(save).toHaveBeenCalledExactlyOnceWith(fence(moved), 'move');
  expect(container.querySelector('.nb-ai')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('Show source'));
  fireEvent.click(screen.getByLabelText('Show drawing'));
  expect(save).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByLabelText('Show source'));
  const field = screen.getByLabelText('Plate source');
  field.focus();
  fireEvent.change(field, { target: { value: '{' } });
  expect(save).toHaveBeenLastCalledWith(fence('{'), 'edit');
  expect(field).toHaveFocus();
  expect(screen.getByText('plate: not valid JSON')).toBeVisible();
  expect(container.querySelector('.nb-ai')).toBeNull();
  expect(screen.getByText(/Edited by you/)).toBeVisible();
  fireEvent.change(field, { target: { value: source } });
  fireEvent.click(screen.getByLabelText('Show drawing'));
  expect(screen.getByLabelText('sample size')).toHaveValue('12');
});

it('leaves mixed prose editable and keeps a locked sheet’s slider local', async () => {
  measure();
  const save = vi.fn();
  const { container, rerender } = render(<Row initial={'Hello\n' + fence(source)} save={save} />);
  fireEvent.click(await screen.findByLabelText('sample size'));
  expect(container.querySelector('.nb-text > textarea')).not.toHaveFocus();
  rerender(<Row key="locked" locked save={save} />);
  const slider = await screen.findByLabelText('sample size');
  fireEvent.input(slider, { target: { value: '50' } });
  fireEvent.change(slider);
  fireEvent.click(screen.getByLabelText('Show source'));
  expect(screen.getByLabelText('Plate source').tagName).toBe('PRE');
  expect(screen.getByLabelText('Plate source').textContent).toContain('"at": 50');
  expect(save).not.toHaveBeenCalled();
});

it('reopens the tuned sheet, persists Reset without at and ignores further writes once kept', async () => {
  const { items, session, block, tune } = await prepare('tune-reopen');
  tune();
  const id = session.close()!;
  await session.load(true);
  expect(await session.show(id)).toBe(true);
  expect(items()[1].text).toBe(fence(moved));
  session.tune(block.id, fence(withPositions(moved, { n: 12 })));
  await flushSheets();
  const saved = (await loadSheets('tune-reopen')).find(sheet => sheet.id === id)!;
  expect(visible(saved)[1].text).toBe(fence(source));
  await session.keep();
  tune();
  expect(items()[1].text).toBe(fence(source));
});
