// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { StudyResponse } from '../src/components/translation/StudyResult';
import { markdownBlocks, readBlocks } from '../src/core/assistant/setText';

afterEach(cleanup);

const answer = [
  '# 标题 😀', '', '开头 **重点**', 'A | B', '--- | ---', '`x|y` | 2', '| | −3% |',
  '#### Details', '1. parent', '   + child', '     7. nested', '2. back', '> العربية', '> next',
  '', 'lead $$a', '', '# inside math', 'b$$ tail', 'plain', '```tex', 'x+y', '```',
  '```', 'a | b', '--|--', '```', '文字 [p. 7] [label](#ref)', '$$ unclosed', '', 'after',
  '```js', 'const a = 1;', '```', 'end',
].join('\r\n');

it('agrees with a fresh parse at every prefix of 200 reproducible random chunkings', () => {
  let seed = 31;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
  const expected = Array.from({ length: answer.length + 1 }, (_, i) => JSON.stringify(markdownBlocks(answer.slice(0, i))));
  for (let run = 0; run < 200; run++) {
    let parsed = readBlocks('');
    for (let end = 0; end < answer.length;) {
      end = Math.min(answer.length, end + 1 + random() % 23);
      parsed = readBlocks(answer.slice(0, end), parsed);
      expect(JSON.stringify(parsed.blocks), 'run ' + run + ', end ' + end).toBe(expected[end]);
    }
  }
});

it('handles edits, truncation and replacements without mutating the earlier snapshot', () => {
  const full = readBlocks(answer);
  for (let i = 0; i <= answer.length; i++) {
    const text = answer.slice(0, i) + 'x\n' + answer.slice(i + 3);
    const edited = readBlocks(text, full);
    expect(edited.blocks).toEqual(markdownBlocks(text));
    const cut = readBlocks(text.slice(0, i), edited);
    expect(cut.blocks).toEqual(markdownBlocks(text.slice(0, i)));
    expect(readBlocks(answer, cut).blocks).toEqual(full.blocks);
  }
  expect(readBlocks(answer, full)).toBe(full);
  expect(full.blocks).toEqual(markdownBlocks(answer));
});

it.each([
  ['intro\nA | B\n---|---', 'x'],
  ['intro\nA | B\n---|--', '-'],
  ['intro\nA | B\n---|', '---'],
  ['$$start\n\n# head\n\nend', '$$ tail'],
  ['$$start\n```\n\nend', '$$'],
  ['a\n```tex\nx\n```', 'more'],
  ['# head\r', '\n- new'],
  ['lead $$a$$ tail | b\n--|', '--'],
  ['first\n\n1. one\n   - two\n2.', ' next'],
])('reconsiders a changing boundary after %s', (prefix, delta) => {
  expect(readBlocks(prefix + delta, readBlocks(prefix)).blocks).toEqual(markdownBlocks(prefix + delta));
});

it('retains finished block objects for each 32-character update at 20,000 characters', () => {
  const source = ('x'.repeat(98) + '\n\n').repeat(200);
  let parsed = readBlocks('');
  for (let end = 32; end <= source.length; end += 32) {
    const next = readBlocks(source.slice(0, end), parsed);
    expect(next.blocks.filter((block, i) => block !== parsed.blocks[i]).length).toBeLessThanOrEqual(2);
    parsed = next;
  }
  expect(parsed.blocks).toHaveLength(200);
});

it('keeps a selection and the original text node while the following block streams', () => {
  const prefix = 'Keep **this selection**.\n\n';
  const { container, rerender } = render(<StudyResponse content={prefix + 'A | B'} />);
  const node = container.querySelector('strong')!.firstChild!;
  const selection = window.getSelection()!;
  selection.setBaseAndExtent(node, 0, node, 4);
  for (const suffix of ['A | B\n---|', 'A | B\n---|---\n1|2', 'A | B\n---|---\n1|23']) {
    rerender(<StudyResponse content={prefix + suffix} />);
    expect(container.querySelector('strong')!.firstChild).toBe(node);
    expect(selection.toString()).toBe('this');
  }
  expect(container.querySelector('td:last-child')).toHaveTextContent('23');
  selection.removeAllRanges();
});
