// @vitest-environment jsdom
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it, vi } from 'vitest';
import { requestReply, type Completion, type Exchange } from '../src/core/assistant/chat';
import { invoke, readSources, type Reading, type Source } from '../src/core/assistant/document';
import { findQuote, groundQuote } from '../src/core/assistant/grounding';
import { scanPageLayout } from '../src/core/pdf/paragraphCache';
import type { ChatMessage } from '../src/core/translation/aiProvider';
import { abstractPaper, contributions } from './fixtures/abstractPaper';

// The owner's acceptance prompt, word for word.
const prompt = '请在摘要中找到最能体现论文核心贡献的两句话，并高亮它们。';
const signal = new AbortController().signal;
let instance = 0;
async function open(options?: Parameters<typeof abstractPaper>[0]) {
  const pdfDoc = await getDocument({ data: await abstractPaper(options), verbosity: 0 }).promise;
  const doc = { instance: ++instance, docMeta: { id: 'paper', name: 'paper.pdf' }, pdfDoc, outline: [] } as unknown as Reading['doc'];
  return { doc, current: 1, jump: vi.fn() } satisfies Reading;
}
const text = (sources: Source[] = []) => sources.map(s => s.text).join(' ');
const plain = (s: string) => s.replace(/[\s-]/g, '');

const layouts = [['one column', {}], ['two columns 10 pt apart', { gap: 10 }], ['two columns 12 pt apart', { gap: 12 }], ['two columns 24 pt apart', { gap: 24 }],
  ['a run-in label', { gap: 12, label: 'inline' }], ['no label', { gap: 12, label: 'none' }]] as const;

describe.each(layouts)('an abstract in %s', (_, options) => {
  it('comes first for a Chinese request and for a search by name, without the neighbouring column', async () => {
    const reading = await open(options);
    for (const found of [await readSources(reading, prompt, signal), await invoke(reading, 'search_document', '{"query":"abstract"}', prompt, signal)]) {
      const top = plain(text(found?.slice(0, 4)));
      for (const sentence of contributions) expect(top).toContain(plain(sentence));
      const abstract = found!.filter(s => /contribution|SlowRead/.test(s.text));
      expect(text(abstract)).not.toMatch(/Participants|raters|natural pace/);
    }
  });

  it('gives each quote a place on the page, and never one to a changed quote', async () => {
    const reading = await open(options);
    const sources = await readSources(reading, prompt, signal);
    for (const sentence of contributions) {
      const hit = await groundQuote(reading.doc, sources.find(s => /contribution/.test(s.text))!, sentence, sources);
      expect(hit).toMatchObject({ rects: expect.arrayContaining([expect.objectContaining({ width: expect.any(Number) })]) });
      if (typeof hit !== 'string') expect(plain(hit.quote)).toBe(plain(sentence));
    }
    for (const fake of [contributions[0].replace('41.8', '48.1'), contributions[0].replace('improves', 'reduces'), 'We prove that pauses always work.',
      contributions[1].replace('We also', 'We'), contributions[1].toLowerCase()])
      expect(await groundQuote(reading.doc, sources[0], fake, sources)).toBe('missing');
  });
});

it('reads a two-column page down one column and then the other', async () => {
  const reading = await open({ gap: 10 });
  const page = text(await invoke(reading, 'read_page', '{"page":1}', prompt, signal));
  expect(page.indexOf('rebuild an argument')).toBeLessThan(page.indexOf('Participants'));
  expect((await scanPageLayout(reading.doc.pdfDoc, reading.doc.instance, 1)).columnGutters).toHaveLength(1);
});

it('ignores only what typesetting changes', () => {
  const printed = 'Unlike "speed-first" systems, the efficient model gains -5% on tensecond pauses.';
  const at = (quote: string) => { const hit = findQuote(printed, quote); return typeof hit === 'string' ? hit : printed.slice(hit.start, hit.end); };
  expect(at('Unlike \u201cspeed\u2011first\u201d  systems')).toBe('Unlike "speed-first" systems');
  expect(at('the e\ufb03cient model')).toBe('the efficient model');
  expect(at('ten-second pauses.')).toBe('tensecond pauses.');
  for (const wrong of ['gains 5% on', 'gains -6% on', 'the efficient models', 'unlike "speed-first"', 'icient modelgains-5%', '...', ' '])
    expect(at(wrong)).toBe('missing');
  expect(findQuote('One pause. One pause.', 'One pause.')).toBe('repeated');
  expect(findQuote('One pause. One pause.', 'One  pause.')).toBe('repeated');
});

type Reply = (messages: ChatMessage[]) => { calls?: [string, object][]; text?: string; fail?: boolean };
async function ask(...replies: Reply[]) {
  const reading = await open({ gap: 10 });
  const turn: Exchange = { question: prompt, answer: '', state: 'pending' };
  const seen: { tools?: unknown[]; messages: ChatMessage[] }[] = [];
  let id = 0;
  const complete: Completion = async (messages, options) => {
    seen.push(structuredClone({ messages, tools: options.tools }));
    const { calls, text: answer = '', fail } = replies.shift()!(messages);
    if (fail) throw new Error('offline');
    if (calls) options.onCalls?.(calls.map(([name, args]) => ({ id: 'c' + id++, function: { name, arguments: JSON.stringify(args) } })));
    return answer;
  };
  const answer = await requestReply({ enabled: true, baseUrl: 'https://example.invalid', apiKey: '', model: 'fixture' }, [], turn, signal, vi.fn(), reading, reading.doc, complete);
  return { turn, seen, answer, quotes: turn.batch?.items.map(i => i?.mark?.draft.quote ?? null) };
}
// Finds a passage the way a model would, in whatever it was given last.
function cite(messages: ChatMessage[], words: string) {
  for (const { content } of [...messages].reverse()) {
    try {
      const hit = JSON.parse(String(content)).excerpts?.find((e: { text: string }) => plain(e.text).includes(plain(words)));
      if (hit) return hit.sourceId as string;
    } catch { /* prose */ }
  }
  return 's1';
}
const mark = (sourceId: string, quote: string) => ({ sourceId, quote, comment: '', color: 'amber' });
const highlight = (...items: object[]): [string, object][] => [['propose_highlights', { items }]];

it('highlights both contributions from the first excerpts', async () => {
  const { turn, seen, quotes } = await ask(m => ({ calls: highlight(...contributions.map(c => mark(cite(m, c), c))) }));
  expect(seen).toHaveLength(1);
  expect(quotes?.map(q => plain(q!))).toEqual(contributions.map(plain));
  expect(turn.receipts).toMatchObject([{ name: 'propose_highlights', state: 'validated', count: 2, total: 2 }]);
});

it('keeps the quote that matched and sends the other back with its passage', async () => {
  const { turn, seen, quotes } = await ask(
    m => ({ calls: highlight(mark(cite(m, contributions[0]), contributions[0]), mark(cite(m, contributions[1]), 'They release an open benchmark of 1200 passages for the study of retention.')) }),
    m => ({ calls: highlight(mark(cite(m, contributions[1]), contributions[1])) }));
  expect(seen).toHaveLength(2);
  const result = JSON.parse(String(seen[1].messages.at(-1)!.content));
  expect(result).toMatchObject({ ok: false, kept: 1, problems: [{ item: 2 }] });
  expect(plain(text(result.excerpts))).toContain(plain(contributions[1]));
  expect(quotes?.map(q => plain(q!))).toEqual(contributions.map(plain));
  expect(turn.receipts).toMatchObject([{ state: 'validated', count: 2 }]);
});

it('still allows a correction after two rounds of looking things up, and only one', async () => {
  const wrong = highlight(mark('s1', 'This paper contributes a great deal to everyone.'));
  const { turn, seen, quotes } = await ask(() => ({ calls: [['search_document', { query: 'abstract' }]] }), () => ({ calls: [['read_page', { page: 1 }]] }),
    () => ({ calls: wrong }), m => ({ calls: highlight(mark(cite(m, contributions[0]), contributions[0])) }));
  expect(seen).toHaveLength(4);
  expect(quotes?.map(q => plain(q!))).toEqual([plain(contributions[0])]);
  expect(turn.invalidProposal).toBe(false);
  const failed = await ask(() => ({ calls: wrong }), () => ({ calls: wrong }));
  expect(failed.turn.batch).toBeUndefined();
  expect(failed.turn.invalidProposal).toBe(true);
});

it('shows what matched when the correction fails, stays wrong or never arrives', async () => {
  const first: Reply = m => ({ calls: highlight(mark(cite(m, contributions[0]), contributions[0]), mark('s1', 'Invented by the model entirely.')) });
  expect((await ask(first, () => ({ fail: true }))).quotes?.map(q => plain(q!))).toEqual([plain(contributions[0])]);
  const said = await ask(first, () => ({ text: 'The second sentence is not in the paper.' }));
  expect(said.answer).toBe('The second sentence is not in the paper.');
  expect(said.quotes).toHaveLength(1);
  const again = await ask(first, () => ({ calls: highlight(mark('s1', 'Invented once more by the model.')) }));
  expect(again.quotes?.map(q => q && plain(q))).toEqual([plain(contributions[0]), null]);
});
