// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { chatMessages } from '../src/core/assistant/chat';
import { createChatSession } from '../src/store/chatSession';

const config = { enabled: true, baseUrl: 'https://example.org/v1', model: 'reader', apiKey: 'first' };

afterEach(() => vi.unstubAllGlobals());

it('never forwards older sessions across an account change, including retries', async () => {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () =>
    Response.json({ choices: [{ message: { content: 'previous answer' } }] }));
  vi.stubGlobal('fetch', fetcher);
  const chat = createChatSession();
  chat.setDraft('first question');
  await chat.send(config);
  chat.open();
  chat.setDraft('second question');
  await chat.send(config);
  const next = { ...config, apiKey: 'second' };
  chat.configure(config, next);
  chat.open(0);
  expect(chat.getSnapshot().turns[0].question).toBe('first question');
  await chat.send(next, true);
  expect(fetcher).toHaveBeenCalledTimes(2);
  chat.setDraft('third question');
  await chat.send(next);
  expect(JSON.parse(String(fetcher.mock.calls[2][1]?.body)).messages.slice(1)).toEqual([
    { role: 'user', content: 'third question' },
  ]);
});

it('bounds history at complete exchanges and excludes stopped or failed answers', () => {
  const turn = { question: 'earlier', answer: 'old', state: 'complete' } as const;
  const messages = chatMessages([turn, { ...turn, answer: 'x'.repeat(24000) },
    { ...turn, state: 'stopped' }, { ...turn, state: 'error' }, turn], 'next');
  expect(messages.slice(1).map(m => m.content)).toEqual(['earlier', 'old', 'next']);
});
