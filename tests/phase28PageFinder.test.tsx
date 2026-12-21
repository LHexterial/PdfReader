// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PageNumber } from '../src/components/layout/TopBar';
import { createTranslator } from '../src/i18n/message';

const { opened, references, empty } = vi.hoisted(() => ({
  opened: { instance: 1, pdfDoc: { getPageLabels: async () => ['i', '1', '2', '3'] }, docMeta: { id: 'd' }, outline: [] },
  references: vi.fn(), empty: [],
}));
vi.mock('../src/core/pdf/referenceIndex', () => ({ getReferenceIndex: references }));
vi.mock('../src/store/useReaderStore', () => ({ useReaderSelector: () => opened }));
vi.mock('../src/store/useBookmarkStore', () => ({ useBookmarkStore: () => ({ bookmarks: empty }) }));
vi.mock('../src/store/placeholdersView', () => ({ usePlaceholders: () => empty }));
vi.mock('../src/i18n', () => ({ useI18n: () => ({ locale: 'en', t: createTranslator('en') }) }));

afterEach(() => { cleanup(); vi.useRealTimers(); });
function setup() {
  const go = vi.fn();
  render(<PageNumber current={2} count={4} go={go} />);
  const input = screen.getByRole('textbox');
  return { go, input, type: (value: string) => fireEvent.change(input, { target: { value } }),
    key: (key: string) => fireEvent.keyDown(input, { key }) };
}

it('keeps focus, completes and follows the active option, and restores on escape', async () => {
  const { input, go, key, type } = setup();
  act(() => input.focus());
  expect(await screen.findByRole('combobox')).toHaveAttribute('aria-expanded', 'true');
  type('3');
  const options = await screen.findAllByRole('option');
  key('ArrowDown');
  expect(input).toHaveAttribute('aria-activedescendant', options[1].id);
  key('ArrowUp');
  key('ArrowDown');
  key('Tab');
  expect(input).toHaveValue('p. 3 (printed)');
  key('Enter');
  expect(go.mock.calls[0][0]).toBe(4);
  act(() => input.focus());
  type('99');
  await screen.findByText('This document has 4 pages', { selector: '[role=status]' });
  key('Enter');
  key('Escape');
  expect(input).toHaveValue('2');
  expect(go).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('listbox')).toBeNull();
});

it('announces indexing and discards an obsolete reference lookup', async () => {
  let resolve!: (value: unknown) => void;
  const pending = new Promise(done => { resolve = done; });
  references.mockReturnValue(pending);
  const { input, type } = setup();
  act(() => input.focus());
  type('图 3');
  await screen.findByText('Looking for Figure 3…', { selector: '[role=status]' });
  type('end');
  await screen.findByText('Last page');
  await act(async () => resolve({ entries: new Map() }));
  expect(screen.getByRole('option')).toHaveTextContent('Last page');
});

it('requires dwell and accumulated motion, throttles steps and disables them while editing', async () => {
  const { input, go } = setup();
  act(() => input.focus());
  await screen.findByRole('listbox');
  act(() => input.blur());
  vi.useFakeTimers();
  const wheel = (deltaY: number, deltaMode = 0) => fireEvent.wheel(input, { deltaY, deltaMode });
  fireEvent.mouseEnter(input);
  wheel(60);
  vi.advanceTimersByTime(300);
  wheel(35);
  expect(go).not.toHaveBeenCalled();
  wheel(25);
  wheel(60);
  expect(go).toHaveBeenCalledTimes(1);
  expect(go.mock.calls[0]).toEqual([3, undefined, false, true, undefined, true]);
  vi.advanceTimersByTime(80);
  wheel(-1, 1);
  expect(go.mock.calls[1][0]).toBe(1);
  vi.advanceTimersByTime(100);
  await act(async () => input.focus());
  wheel(80);
  expect(go).toHaveBeenCalledTimes(2);
});

it('follows a clicked reference and preserves its vertical target', async () => {
  references.mockResolvedValue({ entries: new Map([['figure:3', { pageNumber: 4, top: .35 }]]) });
  const { input, type, go } = setup();
  act(() => input.focus());
  type('fig 3');
  const row = await screen.findByRole('option', { name: /Figure 3/ });
  fireEvent.mouseDown(row);
  fireEvent.click(row);
  expect(go).toHaveBeenCalledWith(4, expect.objectContaining({ y: .35 }), true);
  expect(screen.queryByRole('listbox')).toBeNull();
});
