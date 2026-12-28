import { createHash } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { requestReply, type Exchange } from '../src/core/assistant/chat';
import type { Reading } from '../src/core/assistant/document';
import type { ViewAccess } from '../src/core/assistant/tools/view';

afterEach(() => vi.unstubAllGlobals());

// Captured on WP4 before extracting the builder. Hash the actual serialized body,
// including field order, escaping, tool definitions and the model options.
it('preserves the wire format of representative short B5 requests', async () => {
  const config = { enabled: true, baseUrl: 'https://fixture.invalid', apiKey: '', model: 'fixture', visionModel: 'vision' };
  const doc = { instance: 1, docMeta: { id: 'fixture' }, pdfDoc: { numPages: 6 } } as Reading['doc'];
  const view: ViewAccess = { pages: 6, desktop: false, locale: 'en', askForPdf: true, isCurrent: () => true,
    control: () => ({ text: 'Page 2' }) };
  const reading = { doc, current: 2, lazy: true, jump: vi.fn() };
  const history: Exchange[] = [{ question: '为什么？', answer: 'A "quote".', state: 'complete',
    instance: 1, sources: [{ page: 2, paragraph: 0, text: 'A passage.' }] }];
  const bodies: string[] = [];
  let lookup = false;
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
    const body = String(init.body);
    bodies.push(Buffer.byteLength(body) + ' ' + createHash('sha256').update(body).digest('hex'));
    const message = lookup ? { tool_calls: [{ id: 'lookup', function: { name: 'get_view_state', arguments: '{}' } }] }
      : { content: 'OK' };
    lookup = false;
    return Response.json({ choices: [{ message }] });
  });
  const send = (question: string, paper?: Reading, controls?: ViewAccess, extra?: Partial<Exchange>) =>
    requestReply(config, history, { question, answer: '', state: 'pending', ...extra },
      new AbortController().signal, vi.fn(), paper, doc, undefined, controls);
  await send('Hello');
  await send('Explain those passages', reading, view);
  await send('Describe', undefined, view, { attachment: { page: 2, text: 'crop', image: 'data:image/png;base64,AA==' } });
  await send('跳到第3页', { ...reading, navigationOnly: true });
  lookup = true;
  await send('Where am I?', undefined, view);
  expect(bodies).toHaveLength(6);
  expect(bodies).toMatchInlineSnapshot(`
    [
      "361 a5c2f925d271d9ce559a503a6da49fbae0ce48d07e4f34428ee3a0c1740da328",
      "9499 4e4b4bdc1d1fdce6b5a45a824f30e8c6965d93da2adf81b309180709acabe613",
      "8694 879b66f08e552f7b2514a65b128046efc984618fbf8ed83802d0edc6dd03ab61",
      "484 ccf708ccd82153c6e52378ed8b8d762ab38476eec80d35f14fbc182216d9579f",
      "5788 0a590bfaefed4a60504899620548e9758ae07dd714d5852e4611039a098c4aef",
      "6012 2a375fdc6ef57df6ac0ba0d62f0c35d70485c1ad428ab5f91b8b528b8c45b164",
    ]
  `);
});
