// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { markdownBlocks } from '../src/core/assistant/setText';
import { PageCiteContext, StudyResponse } from '../src/components/translation/StudyResult';

afterEach(cleanup);

it('recognizes a divider directly below a matching header, keeping CJK, RTL, empty cells and code pipes', () => {
  const content = ['前言', '| 模型 | العدد | 备注 |', '| :--- | ---: | --- |',
    '| `a|b` | −2.5% | |', '| **文** | 1,000 | x\\|y |', '结尾'].join('\r\n');
  expect(markdownBlocks(content)).toEqual([
    { key: 0, kind: 'p', text: '前言' },
    { key: 1, kind: 'table', header: ['模型', 'العدد', '备注'],
      rows: [['`a|b`', '−2.5%', ''], ['**文**', '1,000', 'x\\|y']], numeric: [false, true, false] },
    { key: 5, kind: 'p', text: '结尾' },
  ]);
  render(<StudyResponse content={content} />);
  const table = screen.getByRole('table');
  expect(table.parentElement).toHaveAttribute('tabindex', '0');
  expect(within(table).getAllByRole('columnheader')).toHaveLength(3);
  expect(table.querySelector('code')).toHaveTextContent('a|b');
  expect(table.querySelector('strong')).toHaveTextContent('文');
  expect(within(table).getByText('x|y')).toBeVisible();
  expect([...table.querySelectorAll('.numeric')].map(cell => cell.textContent)).toEqual(['العدد', '−2.5%', '1,000']);
});

it.each(['A | B\n1 | 2', 'A | B\n\n---|---', 'A|B\n---|---|---',
  'A|B\n---|text', 'A|B\n---|', '`A|B`\n---|---', 'x\\|y\n---|---', '```\nA|B\n---|---\n```'])(
  'leaves unrelated pipes and incomplete dividers alone: %s', text => {
    expect(markdownBlocks(text).some(block => block.kind === 'table')).toBe(false);
  });

it('keeps page jumps active, ignores HTML and keeps irregular trailing text outside the table', () => {
  const open = vi.fn();
  render(<PageCiteContext value={open}><StudyResponse content={
    'Name | Value\n---|---\n[p. 7] | 12\n<img src=x> | unknown\nA|B|C'
  } /></PageCiteContext>);
  fireEvent.click(screen.getByRole('button', { name: 'p. 7' }));
  expect(open).toHaveBeenCalledWith(7);
  expect(screen.queryByRole('img')).toBeNull();
  expect(screen.getByText('<img src=x>')).toBeVisible();
  expect(screen.getByText('12')).not.toHaveClass('numeric');
  expect(screen.getByText('A|B|C').tagName).toBe('P');
});

it('nests mixed list types, preserves starting numbers and returns to the right parent', () => {
  const { container } = render(<StudyResponse content={'3. Top\n   - 子项\n     7. **Deep**\n   + 二\n4. Next\n* Last'} />);
  expect(container.querySelector('ol')).toHaveAttribute('start', '3');
  expect(container.querySelector('ol > li > ul > li > ol')).toHaveAttribute('start', '7');
  expect(container.querySelector('ol ol strong')).toHaveTextContent('Deep');
  expect(container.querySelectorAll('.study-response > ol > li')).toHaveLength(2);
  expect(container.querySelector('ol ul > li:nth-child(2)')).toHaveTextContent('二');
  expect(container.querySelector('.study-response > ul')).toHaveTextContent('Last');
});

it('sets h4 through h6 as h3 and renders local references as inert labels outside code', () => {
  render(<StudyResponse content={'#### [分析](#part)\n##### B\n###### C\n####### D\n`[raw](#part)`'} />);
  expect(screen.getAllByRole('heading', { level: 3 }).map(node => node.textContent)).toEqual(['分析', 'B', 'C']);
  expect(screen.queryByRole('link')).toBeNull();
  expect(screen.getByText('[raw](#part)')).toBeVisible();
  expect(screen.getByText(/####### D/).tagName).toBe('P');
});
