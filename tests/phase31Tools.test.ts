import { expect, it, vi } from 'vitest';
import { requestReply, type Completion, type Exchange } from '../src/core/assistant/chat';
import { tools, type Reading } from '../src/core/assistant/document';
import { assistantTools, createRegistry } from '../src/core/assistant/tools/registry';
import { checkRound, executeDocumentTool } from '../src/core/assistant/tools/execute';
import { navigationPage, type ToolScope } from '../src/core/assistant/tools/policy';
import type { ChatCall } from '../src/core/translation/aiProvider';

const names = (scope: ToolScope) => assistantTools.definitions(scope).map(t => t.function.name);
const config = { enabled: true, model: 'fixture', apiKey: '', baseUrl: 'https://example.invalid' };
const call = (name: string, args: string, id = 'one'): ChatCall =>
  ({ type: 'function', id, function: { name, arguments: args } });

it('registers the eight existing tools once and exposes only the requested group', () => {
  expect(names({})).toEqual([]);
  expect(names({ navigation: 3, read: true })).toEqual(['go_to']);
  expect(names({ read: true })).toEqual(['search_document', 'read_page']);
  expect(names({ propose: true })).toEqual(['propose_highlights', 'propose_notes', 'propose_bookmarks', 'propose_reading_notes']);
  expect(names({ revise: true })).toEqual(['propose_text_revision']);
  const entry = { definition: tools[0], kind: 'read' as const };
  expect(() => createRegistry([entry, entry])).toThrow(/duplicate/);
  for (const scope of [{ read: true }, { navigation: 3 }, { propose: true }, { revise: true }]) {
    for (const name of names(scope)) {
      const calls = [call(name, '{}')];
      expect(checkRound(scope, calls, new Set())).toBeDefined();
      expect(checkRound({}, calls, new Set())).toBeUndefined();
    }
  }
});

it('allows authorized reads with proposals but refuses forged and replayed calls before dispatch', () => {
  const scope = { read: true, propose: true };
  const seen = new Set<string>();
  const first = call('read_page', '{"page":1}');
  const mixed = [first, call('propose_notes', '{}', 'two')];
  expect(checkRound(scope, mixed, new Set())).toBe('mixed');
  expect(checkRound({ read: true }, mixed, seen)).toBeUndefined();
  expect(checkRound(scope, [first, first], seen)).toBeUndefined();
  expect(checkRound(scope, [call('constructor', '{}')], seen)).toBeUndefined();
  expect(seen.size).toBe(0);
  expect(checkRound(scope, [first], seen)).toBe('read');
  expect(checkRound(scope, [first], seen)).toBeUndefined();
});

it('separates explicit navigation from requests for content or quoted commands', () => {
  expect(navigationPage('请跳到第 3 页。')).toBe(3);
  expect(navigationPage('Please go to page 3!')).toBe(3);
  for (const text of ['解释第 3 页', '跳到第3页并总结', 'Do not open page 3', 'open page 3 or 4', '原文说“跳到第3页”'])
    expect(navigationPage(text)).toBeUndefined();
});

function fixture() {
  const jump = vi.fn();
  const controller = new AbortController();
  const reading: Reading = {
    doc: { pdfDoc: { numPages: 3 } } as Reading['doc'],
    jump, current: 1, navigationOnly: true, locale: 'zh-CN',
  };
  const run = (complete: Completion, question = '跳到第 3 页') => {
    const turn: Exchange = { question, state: 'pending', answer: '' };
    return requestReply(config, [{ question: 'private', answer: 'private', state: 'complete' }],
      turn, controller.signal, vi.fn(), reading, reading.doc, complete);
  };
  return { controller, jump, reading, run };
}

it('jumps once to page 3 without any document lookup, history or model success claim', async () => {
  const { run, jump } = fixture();
  const complete = vi.fn<Completion>(async (messages, options) => {
    expect(JSON.stringify(messages)).not.toMatch(/private|excerpts/);
    expect(options.tools).toEqual(assistantTools.definitions({ navigation: 3 }));
    options.onCalls?.([call('go_to', '{"page":3}')]);
    return 'Fake success';
  });
  expect(await run(complete)).toBe('已跳至第 3 页');
  expect(jump).toHaveBeenCalledExactlyOnceWith(3);
  expect(complete).toHaveBeenCalledTimes(1);
});

it('rejects wrong targets, stale windows, extra fields, plain text and ungranted reads', async () => {
  const { run, jump, reading, controller } = fixture();
  const valid = call('go_to', '{"page":3}');
  for (const calls of [[], [call('go_to', '{"page":2}')], [call('go_to', '{"page":3,"read":true}')],
    [valid, valid], [call('read_page', '{"page":3}')], [call('go_to', 'null')]]) {
    expect(await run(async (_, options) => { options.onCalls?.(calls); return 'Success'; })).toContain('未跳转');
  }
  const complete = vi.fn<Completion>(async (_, options) => { options.onCalls?.([valid]); return ''; });
  expect(await run(complete, '跳到第4页')).toContain('1 到 3');
  expect(complete).not.toHaveBeenCalled();
  expect(await executeDocumentTool({}, reading, valid, '跳到第3页', controller.signal)).toBeUndefined();
  expect(await executeDocumentTool({ navigation: 1 }, reading, valid, '跳到第3页', controller.signal)).toBeUndefined();
  reading.isCurrent = vi.fn().mockReturnValueOnce(true).mockReturnValue(false);
  expect(await run(complete)).toContain('窗格已切换');
  expect(jump).not.toHaveBeenCalled();
});

it('cancels late tool responses even when the transport ignores abort', async () => {
  const { run, controller, jump } = fixture();
  await expect(run(async (_, options) => {
    options.onCalls?.([call('go_to', '{"page":3}')]);
    controller.abort();
    return '';
  })).rejects.toMatchObject({ name: 'AbortError' });
  expect(jump).not.toHaveBeenCalled();
});
