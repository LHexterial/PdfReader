import { expect, it, vi } from 'vitest';
import { buildReferenceIndex, getReferenceIndex, subscribeReferenceProgress } from '../src/core/pdf/referenceIndex';
import { expectedFigures, indexPages } from './fixtures/paperLayout';

it('collects complete captions in document order and bibliography text', () => {
  // The fixture's visual line crosses the gutter on p4. Use the three
  // separate raw PDF.js lines and heights observed in the generated PDF.
  const pages = indexPages.slice();
  const lines = [...pages[3].lines];
  const i = lines.findIndex(line => line.text.startsWith('Figure 2:'));
  const [caption, prose] = lines[i].text.split(' Label smoothing');
  lines[i] = { text: caption, top: 303 / 792, fontSize: 9 / 792 };
  lines.splice(lines.findIndex(line => line.text.startsWith('calibration improves')), 0,
    { text: 'Label smoothing' + prose, top: 298 / 792, fontSize: 10 / 792 });
  pages[3] = { pageNumber: 4, lines };
  const index = buildReferenceIndex(pages);
  expect(index.figures).toMatchObject(expectedFigures);
  expect(index.entries.get('reference:1')?.text).toContain('10.');
});

it('joins hyphenated entries, stops at appendix and bounds both fields', () => {
  const lines = ['Algorithm 7: A', 'method', 'Table 2: ' + 'x'.repeat(400), 'References',
    '[1] algo-', 'rithm', '[2] ' + 'x'.repeat(700), '[3] Last', 'Appendix'].map((text, i) =>
    ({ text, top: i * .012, fontSize: .01 }));
  const index = buildReferenceIndex([{ pageNumber: 1, lines }]);
  expect(index.figures[0].caption).toBe('Algorithm 7: A method');
  expect(index.figures[1].caption).toHaveLength(300);
  expect(index.entries.get('reference:1')?.text).toBe('[1] algorithm');
  expect(index.entries.get('reference:2')?.text).toHaveLength(600);
  expect(index.entries.get('reference:3')?.text).toBe('[3] Last');
});

it('reports completion once and replays to late subscribers', async () => {
  const listener = vi.fn();
  const stop = subscribeReferenceProgress(34, listener);
  await getReferenceIndex({ numPages: 1, getPage: async () => { throw Error(); } } as never, 34);
  stop();
  expect(listener.mock.calls).toEqual([[1, 1]]);
  subscribeReferenceProgress(34, listener)();
  expect(listener.mock.calls).toEqual([[1, 1], [1, 1]]);
});
