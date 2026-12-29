// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { requestReply, type Completion, type Exchange } from '../src/core/assistant/chat';
import { chatMessages, ContextLimitError } from '../src/core/assistant/context';
import { failedPlates, requestCorrection } from '../src/core/assistant/correction';
import { sheetPrompt, type SheetSink } from '../src/core/assistant/sheetPrompt';
import { choosePlate, correctionInstructions, figureRules, plateExamples, revisingPlate } from '../src/core/plates/instructions';
import { readPlate } from '../src/core/plates/schema';
import { bindCites, citePages } from '../src/core/sheet/cites';
import { platesIn } from '../src/core/sheet/fences';
import { visible } from '../src/core/notebook/model';
import { createChatSession } from '../src/store/chatSession';
import { sheetSession } from '../src/store/sheetSession';

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); });
const config = { enabled: true, baseUrl: 'https://fixture.invalid', model: 'mock', apiKey: '', visionModel: '' };
const fence = (source: string) => '```plate\n' + source + '\n```';
const good = fence(JSON.stringify(plateExamples.chart));
const bad = fence('{"v":1');
const second = fence('{"v":1,"type":"chart"}');
const both = 'Answer\n' + bad + '\n@@sheet Evidence\n@@add\nDetails\n\n' + second + '\n@@end';
const question = (): Exchange => ({ state: 'pending', question: 'Explain the result', answer: '' });
const sink = () => ({ has: () => false, write: vi.fn<SheetSink['write']>(), round: vi.fn() });
const reply = (complete: Completion, turn = question(), sheet = sink()) =>
  requestReply(config, [], turn, new AbortController().signal, vi.fn(), undefined, undefined, complete, undefined, undefined, sheet);
const evidence = (name: string) => readFileSync('design/phase34/evidence/WP5/' + name + '.txt', 'utf8');

it('only extends the sheet system message and instructs revisions for the named plate alone', async () => {
  await reply(async messages => {
    const prompt = String(messages[0].content);
    expect(prompt).toBe(readFileSync('design/phase36/evidence/WP4/system-after.txt', 'utf8'));
    expect(prompt.replace(choosePlate, '').replace(figureRules, '')).toBe(evidence('system-before'));
    expect(messages.slice(1)).toEqual([{ role: 'user', content: 'Explain the result' }]);
    const examples = platesIn(prompt);
    expect(examples.length).toBe(Object.keys(plateExamples).length);
    for (const { source } of examples) expect(readPlate(source).plate).toBeDefined();
    return 'OK';
  });
  const open = '\n[b1]\nWords\n\n[b2]\n' + good;
  const prompt = (only: string) => sheetPrompt({ ...sink(), open, only }, {}, false);
  expect(prompt('b2').endsWith(revisingPlate)).toBe(true);
  expect(prompt('b1')).not.toContain(revisingPlate);
});

it('binds plate and prose to one anchor, drops unknown ids and preserves other fences', () => {
  const sources = [4, 5, 6].map(page => ({ page, documentId: 'A', name: 'A.pdf' }));
  const code = '```json\n{"cites":["s3"]}\n```';
  const text = 'Text [s1] [s3]\n' + fence('{"cites":["s3","s9"]}') + '\n' + code;
  const bound = bindCites(text, sources);
  expect(bound.anchors).toEqual([sources[2], sources[0]]);
  expect(bound.text).toBe('Text [s2] [s1]\n' + fence('{"cites":["s1"]}') + '\n' + code);
  expect(citePages(bound.text, bound.anchors)).toBe('Text [p. 4] [p. 6]\n' + fence('{"cites":["p. 6"]}') + '\n' + code);
});

it('summarises only older eligible figures before counting the history budget', () => {
  const history = Array.from({ length: 8 }, (_, i): Exchange => ({ question: 'Q' + i, state: 'complete',
    answer: fence(JSON.stringify({ ...plateExamples.chart, extra: 'a'.repeat(9000) })) }));
  const messages = chatMessages([...history, { ...question(), answer: good }], 'Next');
  const text = messages.slice(1).map(m => m.content).join('\n');
  expect(platesIn(text)).toHaveLength(3);
  expect(text.match(/\[line chart/g)).toHaveLength(5);
  expect(text.length).toBeLessThan(48000);
});

it('settles first, then corrects chat and sheet together without leaking context or streaming corrections', async () => {
  const turn = question(), sheet = sink(), update = vi.fn(), settled = vi.fn();
  turn.attachment = { page: 1, text: 'secret passage', image: 'data:image/png;base64,AA==' };
  const complete = vi.fn<Completion>(async (messages, options) => {
    if (messages[0].content !== correctionInstructions) return both;
    expect(settled).toHaveBeenCalledWith('Answer\n' + bad);
    expect(options.tools).toBeUndefined();
    expect(messages).toEqual([{ role: 'system', content: correctionInstructions }, { role: 'user', content: evidence('correction') }]);
    options.onDelta?.('private correction', 'private correction');
    options.onUsage?.({ total_tokens: 23 });
    return good + '\n' + good;
  });
  const result = await requestReply(config, [{ state: 'complete', question: 'secret history', answer: 'private.pdf' }], turn,
    new AbortController().signal, update, undefined, undefined, complete, undefined, undefined, sheet, settled);
  expect(complete).toHaveBeenCalledTimes(2);
  expect(result).toBe('Answer\n' + good);
  expect(update.mock.calls.flat()).not.toContain('private correction');
  expect(sheet.write.mock.calls.at(-1)?.[0]).toContainEqual(expect.objectContaining({ text: 'Details\n\n' + good + '\n' }));
  expect(turn.receipts?.at(-1)).toMatchObject({ state: 'corrected', count: 2, total: 2 });
  expect(turn.sizes?.at(-1)).toMatchObject({ tools: 0, history: 0, sources: 0, images: 0, totalTokens: 23 });
});

it.each(['prose\n' + good, good + '\n' + good, bad, good.slice(0, -1), ''])('keeps the original on malformed correction %#', async answer => {
  const turn = question();
  const complete = vi.fn<Completion>().mockResolvedValueOnce(bad).mockResolvedValueOnce(answer);
  expect(await reply(complete, turn)).toBe(bad);
  expect(turn.receipts?.at(-1)).toMatchObject({ state: 'uncorrected', count: 0, total: 1 });
  expect(complete).toHaveBeenCalledTimes(2);
});

it('checks the fence count before accepting fixes individually', async () => {
  const failed = failedPlates(bad + '\n' + second);
  const correct = (text: string) => requestCorrection(async () => text, failed, [], new AbortController().signal);
  expect(await correct(good)).toEqual([undefined, undefined]);
  expect(await correct(good + '\n' + bad)).toEqual([JSON.stringify(plateExamples.chart), undefined]);
});

it.each([new TypeError('offline'), new DOMException('timeout', 'TimeoutError'), new ContextLimitError()])(
  'keeps the finished reply on %s', async error => {
    const turn = question();
    const complete = vi.fn<Completion>().mockResolvedValueOnce(bad).mockRejectedValueOnce(error);
    expect(await reply(complete, turn)).toBe(bad);
    expect(complete).toHaveBeenCalledTimes(2);
    expect(turn.receipts?.at(-1)?.state).toBe('uncorrected');
  });

it('charges the same ten minutes and starts no extra transport once exhausted', async () => {
  const now = vi.spyOn(performance, 'now').mockReturnValue(0);
  const complete = vi.fn<Completion>(async () => { now.mockReturnValue(600001); return bad; });
  expect(await reply(complete)).toBe(bad);
  expect(complete).toHaveBeenCalledTimes(1);
});

it('removes only the open plate at a cutoff and does not correct failed siblings', async () => {
  const complete = vi.fn<Completion>(async (_, options) => { options.onEnd?.('length'); return bad + '\n```plate\n{'; });
  const turn = question();
  expect(await reply(complete, turn)).toBe(bad);
  expect(turn.truncated).toBe(true);
  expect(complete).toHaveBeenCalledTimes(1);
});

it.each(['batch', 'proposal', 'next', 'viewReview', 'undoReview'])('does not correct beside %s', async key => {
  const complete = vi.fn<Completion>().mockResolvedValue(bad);
  await reply(complete, { ...question(), [key]: {} });
  expect(complete).toHaveBeenCalledTimes(1);
});

it('leaves supported and later plates alone', async () => {
  const complete = vi.fn<Completion>().mockResolvedValue(good + '\n' + fence('{"v":2}'));
  await reply(complete);
  expect(complete).toHaveBeenCalledTimes(1);
});

it.each(['stop', 'correct', 'reject'])('keeps one finished sheet and answer during correction: %s', async how => {
  const id = 'plate-' + how;
  const chat = createChatSession(id), session = sheetSession(id);
  await chat.loaded;
  const response = (content: string) => Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }] });
  const service = vi.fn().mockResolvedValueOnce(response(both)).mockImplementation(async (_: string, init: RequestInit) => {
    if (how === 'stop') return new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(init.signal?.reason)));
    if (how === 'reject') return new Response('streaming unavailable', { status: 405 });
    return response(good + '\n' + good);
  });
  vi.stubGlobal('fetch', service);
  chat.setDraft('Draw');
  const done = chat.send(config, false, undefined, undefined, undefined, false, undefined, { name: 'test.pdf', onStart() {} });
  await vi.waitFor(() => expect(service).toHaveBeenCalledTimes(2));
  if (how === 'stop') chat.stop();
  await done;
  expect(service).toHaveBeenCalledTimes(2);
  expect(chat.getSnapshot().turns.at(-1)).toMatchObject({ state: 'complete', answer: 'Answer\n' + (how === 'correct' ? good : bad) });
  expect(chat.getSnapshot().error).toBeUndefined();
  expect(session.getSnapshot().sheet?.unfinished).toBeFalsy();
  const blocks = () => visible(session.getSnapshot().sheet!).map(b => b.text);
  expect(blocks()).toEqual(['Details', how === 'correct' ? good.replace('["s2"]', '[]') : second]);
  session.step(true);
  expect(blocks()).toEqual([]);
});

it('does not send quoted examples for correction or change their citation arrays', () => {
  const text = '````md\n' + bad + '\n' + good + '\n````';
  expect(failedPlates(text)).toEqual([]);
  expect(bindCites(text, []).text).toBe(text);
  expect(citePages(text, [{ page: 1 }])).toBe(text);
});

it('stops during an open plate without sending a correction or leaving a drafting box', async () => {
  const chat = createChatSession('stopped-plate');
  await chat.loaded;
  const service = vi.fn(async (_url: string, init: RequestInit) => new Response(new ReadableStream({
    start(controller) {
      const data = { choices: [{ delta: { content: 'Intro\n```plate\n{' } }] };
      controller.enqueue(new TextEncoder().encode('data: ' + JSON.stringify(data) + '\n\n'));
      init.signal?.addEventListener('abort', () => controller.error(init.signal?.reason));
    },
  }), { headers: { 'Content-Type': 'text/event-stream' } }));
  vi.stubGlobal('fetch', service);
  chat.setDraft('Draw');
  const done = chat.send(config, false, undefined, undefined, undefined, false, undefined, { name: 'A', onStart() {} });
  await vi.waitFor(() => expect(chat.getSnapshot().turns.at(-1)?.answer).toContain('```plate'));
  chat.stop();
  await done;
  expect(chat.getSnapshot().turns.at(-1)).toMatchObject({ state: 'stopped', answer: 'Intro' });
  expect(service).toHaveBeenCalledTimes(1);
});

it('never fills in missing values or changes observations while repairing a chart', async () => {
  const chart = (points: unknown[], title = 'Groups', label = 'score') => JSON.stringify({
    v: 1, type: 'chart', mark: 'bar', title, y: { label }, series: [{ id: 'g', label: 'groups', points }],
  });
  const correct = async (original: string, fixed: string) => {
    const failed = failedPlates(fence(original));
    expect(failed).toHaveLength(1);
    return (await requestCorrection(async () => fence(fixed), failed, [], new AbortController().signal))[0];
  };
  const gaps = [['A', null], ['B', null]];
  expect(await correct(chart(gaps), chart([['A', 0], ['B', 0]]))).toBeUndefined();
  const partial = [['A', 8], ['B', null]];
  expect(await correct(chart(partial, ''), chart([['A', 9], ['B', null]]))).toBeUndefined();
  expect(await correct(chart(partial, ''), chart([['A', 8]]))).toBeUndefined();
  expect(await correct(chart(partial, ''), chart(partial))).toBe(chart(partial));
  expect(await correct(chart(partial, 'Results', 'mixed units'), chart(partial))).toBeUndefined();
  expect(await correct(chart(partial, '').slice(0, -1), chart([['A', 9]]))).toBeUndefined();
});
