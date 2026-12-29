// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SourceCiteContext, StudyResponse } from '../src/components/translation/StudyResult';
import { failedPlates, requestCorrection } from '../src/core/assistant/correction';
import { readPlate, summarise } from '../src/core/plates/schema';
import { bindCites, citePages } from '../src/core/sheet/cites';
import { platesIn } from '../src/core/sheet/fences';
import { plateImage } from '../src/core/plates/image';

const sources = [5, 9].map(page => ({ page, documentId: 'paper', name: 'Study' }));
const compare = { v: 1, type: 'compare', title: 'Comparison', origin: 'paper', columns: ['Fixed', 'Sequential'],
  rows: [{ label: 'Expected readers', cells: [{ text: '64', cites: ['s2', 's9'] }, 0] },
    { label: 'Dropout', cells: ['Yes', null], cites: ['s1'] }] };
const timeline = { v: 1, type: 'timeline', title: 'Study', origin: 'paper', events: [
  { when: 'Week 10', label: 'Analysis', at: 10, main: true }, { when: 'Week 1', at: 1, label: 'Pilot', cites: ['s2'] },
  { when: 'Week 2', at: 2, label: 'Register', main: true }] };
const fence = (p: unknown) => '```plate\n' + JSON.stringify(p) + '\n```';
const read = (p: unknown) => readPlate(JSON.stringify(p), sources);
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('associates cells with native row and column headers and opens the supplied source for each claim', async () => {
  const open = vi.fn();
  render(<SourceCiteContext value={{ sources, open }}><StudyResponse content={fence(compare)} /></SourceCiteContext>);
  const table = within(await screen.findByRole('table', { name: 'Comparison' }));
  expect(table.getAllByRole('columnheader').map(el => el.getAttribute('scope'))).toEqual(['col', 'col']);
  expect(table.getAllByRole('rowheader').map(el => el.getAttribute('scope'))).toEqual(['row', 'row']);
  expect(table.getByRole('cell', { name: 'Not reported' })).toHaveAttribute('data-missing');
  expect(table.getByRole('cell', { name: '0' })).toBeVisible();
  fireEvent.click(within(table.getByText('64')).getByRole('button', { name: 'p. 9' }));
  fireEvent.click(within(table.getByText('Dropout')).getByRole('button', { name: 'p. 5' }));
  expect(open.mock.calls).toEqual([[1], [0]]);
  expect(table.getAllByRole('button')).toHaveLength(2);
});

it('orders events, marks only the first main event and signals uneven spacing', async () => {
  const open = vi.fn();
  render(<SourceCiteContext value={{ sources, open }}><StudyResponse content={fence(timeline)} /></SourceCiteContext>);
  const list = within(await screen.findByRole('list', { name: 'Study' }));
  expect(list.getAllByRole('listitem').map(li => li.firstChild?.textContent)).toEqual(['Week 1', 'Week 2', 'Week 10']);
  expect(list.getAllByRole('listitem').map(li => li.hasAttribute('data-main'))).toEqual([false, true, false]);
  expect(screen.getByText(/Not to scale/)).toBeVisible();
  fireEvent.click(list.getByRole('button'));
  expect(open).toHaveBeenCalledWith(1);
  expect(read({ ...timeline, events: timeline.events.map((e, at) => ({ ...e, at })) }).plate).toMatchObject({ notToScale: false });
  expect(summarise(read(timeline).plate!)).toContain('Pilot, Register, Analysis');
});

it('bounds rows, columns and events and rejects ambiguous widths and invalid dates', () => {
  const rows = Array(12).fill({ label: 'Group', cells: [0, ' ', null, { text: null }, '1', '2'] });
  const full = { ...compare, columns: Array(6).fill('Value'), rows };
  expect(read(full).plate).toMatchObject({ origin: 'illustration' });
  expect(read({ ...full, rows: [...rows, rows[0]] }).problems).toBeDefined();
  expect(read({ ...full, columns: Array(7).fill('Value') }).problems).toBeDefined();
  expect(read({ ...compare, rows: rows.map(r => ({ ...r, cells: ['1'] })) }).problems?.[0]).toContain('one per column');
  expect(read({ ...compare, columns: ['Group', ...compare.columns] }).plate).toMatchObject({ columns: compare.columns });
  const events = Array(24).fill(timeline.events[0]);
  expect(read({ ...timeline, events }).plate).toBeDefined();
  expect(read({ ...timeline, events: [...events, events[0]] }).problems).toBeDefined();
  expect(read({ ...timeline, events: [{ ...events[0], at: 'today' }] }).problems).toBeDefined();
});

it('keeps cell, row and event sources when the notebook renumbers anchors', () => {
  const bound = bindCites(fence(compare) + '\n\n' + fence(timeline), sources);
  expect(bound.anchors).toEqual(sources.toReversed());
  const [a, b] = platesIn(citePages(bound.text, bound.anchors));
  expect(JSON.parse(a.source).rows[0].cells[0].cites).toEqual(['p. 9']);
  expect(JSON.parse(a.source).rows[1].cites).toEqual(['p. 5']);
  expect(JSON.parse(b.source).events[1].cites).toEqual(['p. 9']);
  expect(summarise(read(compare).plate!)).toContain('Expected readers, Dropout');
});

it('refuses corrections that remove groups, fill nulls or change dates', async () => {
  for (const [original, fixed] of [[compare, { ...compare, rows: compare.rows.slice(0, 1) }],
    [compare, { ...compare, rows: [compare.rows[0], { ...compare.rows[1], cells: ['Yes', '0'] }] }],
    [timeline, { ...timeline, events: [{ ...timeline.events[0], at: 11 }] }]]) {
    const failed = failedPlates(fence({ ...original, title: '' }), sources);
    const correct = (value: unknown) => requestCorrection(async () => fence(value), failed, sources, new AbortController().signal);
    expect(await correct(fixed)).toEqual([undefined]);
    expect(await correct(original)).toEqual([JSON.stringify(original)]);
  }
});

it('exports missing values and the supplied page at the point of use', async () => {
  const drawn: string[] = [];
  const ctx = { scale() {}, translate() {}, fillRect() {}, beginPath() {}, arc() {}, fill() {}, stroke() {},
    fillText(s: string) { drawn.push(s); } };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(cb => cb(new Blob(['png'])));
  const fonts = Object.getOwnPropertyDescriptor(document, 'fonts');
  Object.defineProperty(document, 'fonts', { configurable: true, value: { load: async () => [] } });
  try {
    for (const data of [timeline, compare]) await plateImage(read(data).plate!, { sources, foot: 'AI', words: { missing: '未报告' } });
    expect(drawn).toEqual(expect.arrayContaining(['未报告', '64 p. 9', 'Pilot p. 9', 'Dropout p. 5']));
  } finally {
    if (fonts) Object.defineProperty(document, 'fonts', fonts);
    else Reflect.deleteProperty(document, 'fonts');
  }
});

it('binds surplus row references before renumbering without consuming a real source column', () => {
  const extra = { ...compare, rows: [{ label: 'Pilot', cells: ['First', null, '[s2]'] }] };
  const bound = bindCites(fence(extra), sources);
  expect(bound.anchors).toEqual([sources[1]]);
  expect(JSON.parse(platesIn(bound.text)[0].source).rows[0]).toEqual({ label: 'Pilot', cells: ['First', null], cites: ['s1'] });
  const real = { ...extra, columns: [...extra.columns, 'Source'] };
  expect(bindCites(fence(real), sources).text).toBe(fence(real));
  expect(readPlate(JSON.stringify(extra), []).problems).toBeDefined();
});
