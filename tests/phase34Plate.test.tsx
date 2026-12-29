// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { plateExamples } from '../src/core/plates/instructions';
import * as schema from '../src/core/plates/schema';
import { readBlocks } from '../src/core/assistant/setText';
import { SourceCiteContext, StudyResponse } from '../src/components/translation/StudyResult';
import { PlateHostContext, type PlateHost } from '../src/components/plates/host';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const start = 'Before\n```plate\n';
const source = JSON.stringify(plateExamples.chart);
const end = '\n```';
const show = (content: string, host: PlateHost = {}, open = vi.fn()) =>
  <PlateHostContext value={host}><SourceCiteContext value={{ sources: [{ page: 2 }, { page: 6 }], open }}>
    <StudyResponse content={content} />
  </SourceCiteContext></PlateHostContext>;

it('keeps the frame and skips all work for a printed plate during 200 later pieces', async () => {
  const parse = vi.spyOn(schema, 'readPlate');
  const { container, rerender } = render(show(start, { live: true }));
  expect(await screen.findByRole('status')).toHaveTextContent('Drawing a plate');
  const frame = container.querySelector('.plate')!;
  rerender(show(start + source, { live: true }));
  expect(parse).not.toHaveBeenCalled();
  const text = start + source + end;
  rerender(show(text, { live: true }));
  expect(screen.getByRole('figure')).toBe(frame);
  expect(frame).toHaveAttribute('data-print');
  expect(parse).toHaveBeenCalledTimes(1);
  const open = vi.fn();
  const readTitle = vi.fn(() => plateExamples.chart.title);
  Object.defineProperty(parse.mock.results[0].value.plate, 'title', { get: readTitle });
  for (let n = 1; n <= 200; n++) rerender(show(text + '\n' + 'a'.repeat(n), { live: true }, open));
  expect(readTitle).not.toHaveBeenCalled();
  expect(parse).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('p. 6'));
  expect(open).toHaveBeenCalledWith(1);
  fireEvent.animationEnd(frame);
  expect(frame).not.toHaveAttribute('data-print');
});

it('resumes longer fences and leaves all other code unchanged', () => {
  const partial = readBlocks('````plate\n{}\n```');
  expect(partial.blocks[0]).toMatchObject({ key: 0, kind: 'plate', closed: false });
  const full = readBlocks(partial.content + '`\n```plates\nx\n```', partial);
  expect(full.blocks).toEqual([{ key: 0, kind: 'plate', text: '{}', closed: true }, { key: 3, kind: 'code', text: 'x' }]);
});

it('shows inert titles, read-only formatted source and a fallback for unknown citations', async () => {
  const title = '<img src=x onerror=alert(1)>';
  const text = JSON.stringify({ ...plateExamples.chart, title, cites: ['s99'] });
  const { container } = render(show(start + text + end));
  expect(await screen.findByRole('figure', { name: title })).not.toHaveAttribute('data-print');
  expect(container.querySelector('img')).toBeNull();
  expect(screen.getByText(/Illustration by AI/)).toBeVisible();
  const button = screen.getByRole('button', { name: 'Show source' });
  button.focus();
  fireEvent.click(button);
  expect(button).toHaveFocus();
  expect(button).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByLabelText('Plate source').textContent).toBe(schema.formatSource(text));
  fireEvent.click(button);
  expect(screen.queryByLabelText('Plate source')).toBeNull();
});

it('distinguishes correcting, failed, edited and unsupported plates and numbers them in order', async () => {
  const content = start + '{"v":2}' + end + '\n' + start + '{' + end;
  const { rerender } = render(show(content, { live: true }));
  expect(await screen.findByText('Made by a newer LexiPDF')).toBeVisible();
  expect(await screen.findByRole('status')).toHaveTextContent('Correcting');
  rerender(show(content, { edited: true }));
  expect(screen.getByText('This plate can’t be drawn yet.')).toBeVisible();
  expect(screen.queryByRole('button')).toBeNull();
  fireEvent.click(screen.getByText('What to fix'));
  expect(screen.getByText('plate: not valid JSON')).toBeVisible();
  const onFix = vi.fn(async () => false);
  rerender(show(content, { onFix }));
  fireEvent.click(screen.getByRole('button', { name: 'Ask for a corrected plate' }));
  expect(onFix).toHaveBeenCalledWith(1, { source: '{', problems: ['plate: not valid JSON'] });
  expect(await screen.findByRole('alert')).toHaveTextContent('could not be corrected');
});

it('draws a fence after a list item and leaves a quoted example as text', async () => {
  const fence = '```plate\n' + source + end;
  const indent = (prefix: string) => fence.split('\n').map(line => prefix + line).join('\n');
  const { container } = render(show('- Example\n' + indent('  ') + '\n\n' + indent('> ')));
  expect(await screen.findAllByRole('figure')).toHaveLength(1);
  expect(container.querySelector('blockquote')).toHaveTextContent(source);
});

it('shows diagnostic strings literally', async () => {
  const reason = '<img src=x onerror=alert(1)>';
  vi.spyOn(schema, 'readPlate').mockReturnValue({ problems: [reason] });
  const { container } = render(show(start + '{' + end));
  fireEvent.click(await screen.findByText('What to fix'));
  expect(screen.getByText(reason)).toBeVisible();
  expect(container.querySelector('img')).toBeNull();
});
