import { expect, it } from 'vitest';
import { entry } from '../src/core/links/normalize';
import { indexedHeading, fallbackStart } from '../src/core/links/linksStage';
import { extractReferences, extractRecord } from '../src/core/links/references';
import { library29 } from './fixtures/library29';

it.each(library29)('splits the whole bibliography of $id, preserving geometry', paper => {
  const refs = extractReferences([...paper.first, ...paper.lines]);
  expect(refs.map(r => r.norm)).toEqual(paper.refs.map(entry));
  for (const [index, ref] of refs.entries()) {
    expect(ref.page).toBe(2);
    expect(ref.top).toBe(paper.lines.find(l => l.text === paper.refs[index].split('\n')[0])?.top);
  }
});

const line = (text: string, top = .1, left = .1) => ({ page: 5, text, top, left, height: .02 });

it('uses the last heading, stops before an appendix, and falls back to the last quarter', async () => {
  expect(await indexedHeading(['References', 'Body', '7. Literature cited', 'Refs'], async () => {})).toBe(3);
  expect(fallbackStart(30)).toBe(23);
  expect(extractReferences([line('References'), line('[1] Old.'), line('Works cited'), line('（2） Li, X. 2020a.'),
    line('Appendix A'), line('3. Not a reference')])).toEqual([
    expect.objectContaining({ label: '2', year: 2020, norm: '2 li x 2020a' }),
  ]);
});

it('splits mixed formats, hanging indents and row-interleaved columns', () => {
  const refs = extractReferences([line('References'), line('[1] Paper.', .2), line('3. Smith.', .2, .54),
    line('doi:10.1010/ABC.', .23, .14), line('arXiv:2401.01234v2', .23, .58),
    line('Doe, J. (2021). A study.', .28), line('of rivers.', .31, .14), line('Another Author (2020).', .34)]);
  expect(refs.map(r => r.label)).toEqual(['1', 'Doe, 2021', undefined, '3']);
  expect(refs[0].doi).toBe('10.1010/abc');
  expect(refs[3].arxiv).toBe('2401.01234');
  expect(refs[3].year).toBeUndefined();
});

it('bounds the serialized result including multibyte text and the identity', () => {
  const lines = Array.from({ length: 460 }, (_, i) => line('[' + (i + 1) + '] ' + '文'.repeat(500)));
  const record = extractRecord({ kind: 'extract', identity: { source: 'name', title: '书' }, lines, documentId: 'doc' });
  expect(record.refs.length).toBeGreaterThan(1);
  expect(Buffer.byteLength(JSON.stringify(record))).toBeLessThanOrEqual(48 * 1024);
  expect(extractReferences(lines.map((l, i) => ({ ...l, text: '[' + i + '] X' })))).toHaveLength(400);
});
