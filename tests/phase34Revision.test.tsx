// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { BlockList } from '../src/components/notebook/BlockList';
import { SheetProof } from '../src/components/sheet/SheetProof';
import { getDatabase } from '../src/core/storage/db';
import { visible } from '../src/core/notebook/model';
import { plateExamples } from '../src/core/plates/instructions';
import { withPositions } from '../src/core/plates/schema';
import { chatPositions, correctPlate, createChatSession, withChatPositions } from '../src/store/chatSession';
import { sheetSession } from '../src/store/sheetSession';

const original = plateExamples.function;
const half = { ...original, title: 'Half the effect', curves: [...original.curves,
  { id: 'half', label: 'Half', expr: 'sqrt(n/(2*pi))*exp(-n*(x-0.3)^2/2)' }] };
const fence = (s: string) => '```plate\n' + s + '\n```';
const before = fence(withPositions(JSON.stringify(original), { n: 50 }));
const after = fence(withPositions(JSON.stringify(half), { n: 50 }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function paper(id: string) {
  const session = sheetSession(id);
  const items = () => visible(session.getSnapshot().sheet!);
  const begin = (messageId: string, only?: string) => session.begin({
    messageId, only, name: 'A.pdf', question: '', cutoff: 0, stop() {}, onStart() {},
  });
  const first = await begin('one');
  first.write(Array.from({ length: 30 }, (_, i) => ({
    op: 'add' as const, text: i === 14 ? fence(JSON.stringify(original)) : 'Text ' + i, done: true,
  })), []);
  first.end('done');
  const block = items()[14];
  session.tune(block.id, before);
  async function revise(message = 'two', during?: () => void) {
    const next = await begin(message, block.id);
    during?.();
    next.write([{ op: 'replace', id: 'b15', text: fence(JSON.stringify(half)), done: true }], []);
    next.end('done');
  }
  return { session, items, block, revise };
}

it('revises one of 30 blocks, keeping 29 nodes, its slider and a single Undo change', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(420);
  const { session, items, revise } = await paper('revision');
  const rows = () => <BlockList items={items()} margin={false} onChange={vi.fn()} onType={vi.fn()} onFocus={vi.fn()} onJump={vi.fn()} />;
  const { container, rerender } = render(rows());
  const nodes = () => Array.from(container.querySelectorAll('[data-block]'));
  const old = nodes(), texts = items().map(b => b.text);
  expect(old).toHaveLength(30);
  expect(await screen.findByLabelText('sample size')).toHaveValue('50');
  await revise();
  rerender(rows());
  expect(items().map(b => b.text)).toEqual(texts.with(14, after));
  nodes().forEach((node, i) => { if (i !== 14) expect(node).toBe(old[i]); });
  expect(screen.getByLabelText('sample size')).toHaveValue('50');
  await vi.waitFor(() => expect(container.querySelectorAll('.plate-ghost path')).toHaveLength(2));
  expect(session.getSnapshot().held).toEqual([]);
  expect(session.getSnapshot().revised).toBe(session.getSnapshot().sheet!.updatedAt);
  session.step(true);
  rerender(rows());
  expect(container.querySelector('.plate-ghost, .plate[data-print]')).toBeNull();
  expect(screen.getByLabelText('sample size')).toHaveValue('50');
  expect(items().map(b => b.text)).toEqual(texts);
});

it('holds a reader edit for two full drawings and applies only with consent', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(420);
  const { session, items, block, revise } = await paper('proof');
  const edited = before.replace(original.title, 'Mine');
  session.edit(items().with(14, { ...items()[14], text: edited }));
  await revise();
  const proof = () => <SheetProof block={items()[14]} change={session.getSnapshot().held[0]}
    onAnswer={ok => session.answer(block.id, ok)} />;
  const { container, rerender } = render(proof());
  expect(await screen.findByRole('figure', { name: 'Mine' })).toBeVisible();
  expect(screen.getByRole('figure', { name: half.title })).toBeVisible();
  expect(container.querySelectorAll('svg.plate-art')).toHaveLength(2);
  expect(container.querySelector('del, ins, pre, .plate-tools, .plate-controls')).toBeNull();
  fireEvent.click(screen.getByText('Cancel'));
  expect(items()[14].text).toBe(edited);
  await revise('three');
  rerender(proof());
  expect(items()[14].text).toBe(edited);
  fireEvent.click(screen.getByText('Apply'));
  expect(items()[14]).toMatchObject({ text: after, author: 'reader' });
});

it('shows failed and deleted sides without leaking JSON or offering correction', async () => {
  const { items } = await paper('removed');
  const block = { ...items()[14], text: fence('{') };
  const { container } = render(<SheetProof block={block} change={{ id: block.id, before: block.text, after: '' }} onAnswer={vi.fn()} />);
  expect(await screen.findByText('This plate can’t be drawn yet.')).toBeVisible();
  expect(screen.queryByText('After')).toBeNull();
  expect(container.querySelectorAll('button')).toHaveLength(2);
  expect(container.textContent).not.toContain('```');
});

it('retains only the latest 60 moved drawings and keeps their settings out of chat history', () => {
  const text = fence(JSON.stringify(original));
  for (let i = 0; i < 60; i++) chatPositions('answer', i, { n: 50 });
  chatPositions('answer', 0, { n: 30 });
  chatPositions('next', 0, { n: 50 });
  expect(chatPositions('answer', 1)).toBeUndefined();
  expect(chatPositions('answer', 0)).toEqual({ n: 30 });
  expect(withChatPositions('next', text + '\n' + text)).toBe(before + '\n' + text);
  expect(text).not.toContain('"at"');
});

const ai = { enabled: true, baseUrl: 'https://fixture.invalid', model: 'mock', apiKey: '', visionModel: '' };
const failed = { source: '{', problems: ['plate: not valid JSON'] };
const response = (content: string) => Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }] });

it('requests just one correction and saves it as a single undoable sheet change', async () => {
  const { session, items, block } = await paper('repair');
  const broken = fence('{');
  session.edit(items().with(14, { ...items()[14], text: broken }));
  const service = vi.fn(async () => response(after));
  vi.stubGlobal('fetch', service);
  expect(await correctPlate(ai, new AbortController().signal, 0, failed, [], () => items()[14].text,
    text => session.putPlate(block.id, text))).toBe(true);
  expect(service).toHaveBeenCalledTimes(1);
  expect(items()[14]).toMatchObject({ author: 'reader', text: after });
  expect(session.getSnapshot().revised).toBe(session.getSnapshot().sheet!.updatedAt);
  session.step(true);
  expect(items()[14].text).toBe(broken);
});

it('replaces just the selected failed plate in a finished answer', async () => {
  const id = 'corrected-chat';
  await (await getDatabase()).put('documents', { id, name: 'A.pdf' } as never);
  const chat = createChatSession(id);
  await chat.loaded;
  const text = 'Example\n' + fence('{');
  const service = vi.fn().mockResolvedValueOnce(response(text)).mockResolvedValueOnce(response(after));
  vi.stubGlobal('fetch', service);
  chat.setDraft('Draw');
  await chat.send(ai);
  const turn = () => chat.getSnapshot().turns[0];
  expect(turn().answer).toBe(text);
  service.mockClear();
  await correctPlate(ai, new AbortController().signal, 0, failed, [], () => turn().answer,
    answer => chat.putAnswer(turn().messageId!, answer));
  expect(service).toHaveBeenCalledTimes(1);
  expect(turn()).toMatchObject({ answer: 'Example\n' + after, state: 'complete' });
  chatPositions(turn().messageId!, 0, { n: 28 });
  await chat.flush();
  const reopened = createChatSession(id);
  await reopened.loaded;
  expect(reopened.getSnapshot().turns[0].answer).toBe('Example\n' + after);
  expect(withChatPositions(turn().messageId!, turn().answer)).toContain('"at":28');
});

it('lets a later edit win and aborts a pending request on departure', async () => {
  let text = fence('{');
  const put = vi.fn(), controller = new AbortController();
  const fix = () => correctPlate(ai, controller.signal, 0, failed, [], () => text, put);
  vi.stubGlobal('fetch', async () => { text = before; return response(after); });
  expect(await fix()).toBe(false);
  text = fence('{');
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  const waiting = fix();
  controller.abort();
  await expect(waiting).rejects.toMatchObject({ name: 'AbortError' });
  expect(put).not.toHaveBeenCalled();
});

it('carries a position moved while waiting for the revision of that same block', async () => {
  const { session, items, block, revise } = await paper('tune-during-revision');
  await revise('two', () => session.tune(block.id, before.replace('"at":50', '"at":40')));
  expect(items()[14].text).toBe(after.replace('"at":50', '"at":40'));
  expect(session.getSnapshot().held).toEqual([]);
});

it('limits a manual request to 60 seconds and never retries a rejected stream', async () => {
  const fix = () => correctPlate(ai, new AbortController().signal, 0, failed, [], () => fence('{'), vi.fn());
  const service = vi.fn().mockResolvedValueOnce(new Response('streaming unavailable', { status: 405 }))
    .mockImplementation(() => new Promise(() => {}));
  vi.stubGlobal('fetch', service);
  expect(await fix()).toBe(false);
  expect(service).toHaveBeenCalledTimes(1);
  vi.useFakeTimers();
  try {
    const expired = expect(fix()).rejects.toMatchObject({ name: 'TimeoutError' });
    await vi.advanceTimersByTimeAsync(60_000);
    await expired;
    expect(service).toHaveBeenCalledTimes(2);
  } finally { vi.useRealTimers(); }
});
