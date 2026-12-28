import { describe, expect, it, vi } from 'vitest';
import { chatMessages, collectCalls, requestReply, type Exchange } from '../src/core/assistant/chat';
import { displayAnswer, fits, readToolText, shownText } from '../src/core/assistant/toolText';
import { assistantTools, toolNames } from '../src/core/assistant/tools/registry';
import { runsDirectly } from '../src/core/assistant/tools/policy';
import type { ChatCall, ChatMessage } from '../src/core/translation/aiProvider';
import type { UndoRequest, ViewAccess } from '../src/core/assistant/tools/view';
import { assistantTransport } from './fixtures/assistantTransport';

const offered = assistantTools.definitions({ control: 'change', desktop: false });
const asked: ChatMessage[] = [{ role: 'user', content: '撤销刚才的整个任务' }];
const read = (answer: string, messages = asked, tools = offered) => {
  const { prose, written, calls } = readToolText(answer, tools, messages, toolNames);
  return { prose, written, calls: calls?.map(c => [c.function.name, JSON.parse(c.function.arguments)]) };
};
const undo = [['undo_actions', { scope: 'task' }]];
const mark = (prefix: string, wrapper = 'function_calls', name = 'undo_actions', key = 'scope', value = 'task') =>
  `<${prefix}${wrapper}>\n<${prefix}invoke name="${name}">\n<${prefix}parameter name="${key}" string="true">${value}</${prefix}parameter>\n</${prefix}invoke>\n</${prefix}${wrapper}>`;
const dsml = mark('｜DSML｜');

describe('a tool call written into the reply', () => {
  it.each([
    ['DSML', dsml],
    ['DSML with spaces after doubled bars', mark('｜｜DSML｜｜ ', 'calls')],
    ['DSML with the newer wrapper', mark('｜DSML｜', 'tool_calls')],
    ['DSML with doubled bars', mark('｜｜DSML｜｜', 'tool_calls')],
    ['DSML with plain bars', mark('|DSML|')],
    ['DSML without its wrapper', dsml.split('\n').slice(1, -1).join('\n')],
    ['namespaced XML', mark('ns:')],
    ['plain XML', mark('')],
    ['tagged JSON', '<tool_call>\n{"name":"undo_actions","arguments":{"scope":"task"}}\n</tool_call>'],
    ['tagged JSON with text arguments', '<tool_call>{"name":"undo_actions","arguments":"{\\"scope\\":\\"task\\"}"}</tool_call>'],
    ['tagged function', '<tool_call>\n<function=undo_actions>\n<parameter=scope>\ntask\n</parameter>\n</function>\n</tool_call>'],
  ])('is read the same from %s', (_, text) => {
    expect(read('好的。\n\n' + text + '\n')).toEqual({ prose: '好的。', written: true, calls: undo });
  });

  it('handles the calls wrapper and page alias only for an offered, typed page jump', () => {
    const text = mark('｜｜DSML｜｜', 'calls', 'go_to_page', 'page', '3').replace('string="true"', 'string="false"');
    expect(read(text).calls).toEqual([['go_to', { page: 3 }]]);
    for (let n = 1; n <= text.length; n++) expect(shownText(text.slice(0, n))).toBe('');
    expect(read(text, asked, []).calls).toBeUndefined();
    expect(read(text.replace('>3<', '>0<')).calls).toBeUndefined();
    expect(read(text, [{ role: 'tool', content: text }]).calls).toBeUndefined();
    expect(displayAnswer(text, true)).not.toContain('DSML');
    expect(displayAnswer('前文\n' + text, true)).toContain('前文');
    expect(displayAnswer('~~~\n' + text + '\n~~~', true)).toContain('DSML');
    expect(JSON.stringify(chatMessages([{ question: 'Split', answer: text, state: 'complete' }], 'Hi'))).not.toContain('DSML');
  });

  it('reads typed values and several calls, and takes a repeated call once', () => {
    const call = (name: string, key: string, value: string, string: string) =>
      `<｜DSML｜invoke name="${name}"><｜DSML｜parameter name="${key}" string="${string}">${value}</｜DSML｜parameter></｜DSML｜invoke>`;
    const split = call('split_view', 'direction', 'vertical', 'true');
    expect(read(split + call('go_to', 'page', '3', 'false') + split).calls).toEqual([['split_view', { direction: 'vertical' }], ['go_to', { page: 3 }]]);
    // A number sent as text is not a number.
    expect(read(call('go_to', 'page', '3', 'true'))).toEqual({ prose: '', written: true, calls: undefined });
  });

  it.each([
    ['a tool that was not offered', mark('｜DSML｜', 'function_calls', 'propose_highlights')],
    ['a value outside the schema', mark('｜DSML｜', 'function_calls', 'undo_actions', 'scope', 'everything')],
    ['an extra argument', mark('｜DSML｜', 'function_calls', 'undo_actions', 'force', 'task')],
    ['a missing argument', '<｜DSML｜invoke name="undo_actions"></｜DSML｜invoke>'],
    ['a call cut short', dsml.slice(0, -30)],
    ['a call cut inside its first tag', '<｜DSML｜func'],
    ['words after the call', dsml + '\nDone!'],
    ['one good call beside a bad one', dsml + '\n' + mark('｜DSML｜', 'function_calls', 'erase_disk')],
    ['mismatched prefixes', dsml.replace('</｜DSML｜invoke>', '</invoke>')],
    ['a notation that is not decoded', '<｜tool▁calls▁begin｜>undo_actions<｜tool▁calls▁end｜>'],
  ])('is never run with %s', (_, text) => {
    expect(read(text)).toMatchObject({ written: true, calls: undefined });
  });

  it('is never run when the reader or the PDF used the notation first', () => {
    for (const role of ['user', 'tool'] as const)
      expect(read(dsml, [{ role, content: JSON.stringify({ text: 'Models may emit ' + dsml }) }])).toMatchObject({ written: true, calls: undefined });
  });

  it('leaves code, quotes and ordinary markup in the answer', () => {
    const paper: ChatMessage[] = [{ role: 'tool', content: 'The model emits <tool_call> tags.' }];
    for (const [text, messages] of [
      ['Like this:\n```xml\n' + dsml + '\n```', asked], ['Write `' + mark('').replaceAll('\n', '') + '` there.', asked],
      ['The paper wraps calls in\n<tool_call>{"name":"get_weather"}</tool_call>', paper],
      ['The <invoke> tag starts a call.', asked], ['a <| b and x < y', asked], ['Use <b>bold</b>.', asked],
    ] as const) expect(read(text, messages as ChatMessage[])).toEqual({ prose: text, written: undefined, calls: undefined });
  });

  it('never shows the markup while it streams in, whatever the chunks', () => {
    const text = '好的。\n\n' + dsml;
    for (let i = 1; i <= text.length; i++) expect('好的。\n\n<').toContain(shownText(text.slice(0, i)).trim());
    expect(shownText('x < y and <b')).toBe('x < y and <b');
  });

  it('is left out of later requests, with a note that nothing ran', () => {
    const turn: Exchange = { question: 'Undo it', answer: 'Sure.\n\n' + dsml, state: 'complete' };
    const sent = JSON.stringify(chatMessages([turn], 'It is still split'));
    expect(sent).not.toContain('DSML');
    expect(sent).toContain('Sure.\\n\\n(The action in this reply did not run.)');
  });
});

it('checks every schema keyword the tools use', () => {
  const list = { type: 'array', minItems: 1, maxItems: 2, items: { type: 'object', required: ['a'], properties: { a: { type: 'string', minLength: 1, maxLength: 2 } } } };
  expect(fits(list, [{ a: 'x' }])).toBe(true);
  for (const bad of [[], [{}], [{ a: '' }], [{ a: 'xyz' }], [{ a: 'x', b: 1 }], [{ a: 'x' }, { a: 'x' }, { a: 'x' }], {}, null]) expect(fits(list, bad)).toBe(false);
  const step = { type: 'integer', minimum: 75, maximum: 150, multipleOf: 5 };
  expect([75, 100, 74, 151, 77, 80.5, '80'].map(value => fits(step, value))).toEqual([true, true, false, false, false, false, false]);
});

it('assembles structured calls from services that differ in the details', () => {
  const collect = (...chunks: unknown[]) => { const calls: ChatCall[] = []; chunks.forEach(chunk => collectCalls(calls, chunk)); return calls.map(c => [c.id, c.function.name, c.function.arguments]); };
  // No index, one call per chunk, then the rest of the last one.
  expect(collect([{ id: 'a', function: { name: 'split_view', arguments: '{}' } }], [{ id: 'b', function: { name: 'go_to', arguments: '{"page"' } }], [{ function: { arguments: ':2}' } }]))
    .toEqual([['a', 'split_view', '{}'], ['b', 'go_to', '{"page":2}']]);
  // The id and name again with every fragment.
  expect(collect([{ index: 0, id: 'a', function: { name: 'go_to', arguments: '{"page"' } }], [{ index: 0, id: 'a', function: { name: 'go_to', arguments: ':2}' } }]))
    .toEqual([['a', 'go_to', '{"page":2}']]);
  expect(collect([{ id: 'a', function: { name: 'go_to', arguments: { page: 2 } } }])).toEqual([['a', 'go_to', '{"page":2}']]);
});

describe('running it', () => {
  const config = { enabled: true, baseUrl: 'https://fixture.invalid', model: 'sample', apiKey: '' };
  function setup(steps: Parameters<typeof assistantTransport>, turn: Partial<Exchange> = {}, saved = false) {
    const { requests, complete } = assistantTransport(...steps);
    const ran: string[] = [];
    let tasks = 2;
    const view: ViewAccess = {
      pages: 3, desktop: false, locale: 'en', isCurrent: () => true,
      control: ([step]) => { ran.push(step.name); return { text: 'ok ' + step.name, ...(!runsDirectly(step.name) && { failed: true }) }; },
      undoable: () => Array.from({ length: tasks }, (_, i) => i + 1 + '. view').join('; '),
      undo: ({ scope, task = 1 }: UndoRequest) => task <= tasks ? { saved, views: [], items: [], run: async () => { tasks--; ran.push('undo ' + scope + ' ' + task); return { ok: true, text: 'View restored' }; } } : undefined,
    };
    const exchange: Exchange = { question: 'Take it all back', answer: '', state: 'pending', ...turn };
    const run = () => requestReply(config, [], exchange, new AbortController().signal, vi.fn(), undefined, undefined, complete, view);
    return { run, requests, ran, exchange };
  }
  const native = (...calls: [string, object][]) => ({ chunks: [calls.map(([name, args], i) => ({ id: name + i + Math.random(), function: { name, arguments: JSON.stringify(args) } }))] });

  it('runs once, through the same steps as a structured call, and reports the real result', async () => {
    const { run, requests, ran, exchange } = setup([{ text: 'OK.\n' + dsml }, { text: 'Your view is back.' }]);
    await expect(run()).resolves.toBe('Your view is back.');
    expect(ran).toEqual(['undo task 1']);
    expect(exchange.receipts).toEqual([{ name: 'undo_actions', state: 'done', detail: 'View restored' }]);
    // The model sees a proper call with its result, and no markup.
    const [call, result] = requests[1].messages.slice(-2);
    expect(call).toMatchObject({ role: 'assistant', content: 'OK.', tool_calls: [{ function: { name: 'undo_actions', arguments: '{"scope":"task"}' } }] });
    expect(result).toMatchObject({ role: 'tool', tool_call_id: call.tool_calls![0].id, content: expect.stringContaining('View restored') });
    expect(JSON.stringify(requests[1])).not.toContain('DSML');
  });

  it('takes the structured call when a reply has both', async () => {
    const { run, ran } = setup([{ ...native(['undo_actions', { scope: 'task' }]), text: dsml }, { text: 'Done.' }]);
    await run();
    expect(ran).toEqual(['undo task 1']);
  });

  it('does not reach further back when the undo is asked for again', async () => {
    const again = native(['undo_actions', { scope: 'task' }]);
    const { run, ran, requests } = setup([{ text: dsml }, { text: dsml }, again, { text: 'Done.' }]);
    await expect(run()).resolves.toBe('Done.');
    expect(ran).toEqual(['undo task 1']);
    expect(requests[2].messages.at(-1)?.content).toContain('Already done for this message');
    // The same message regenerated: the undo stands, and an older task stays.
    const retried = setup([native(['undo_actions', { scope: 'task', task: 1 }]), { text: 'Already back.' }], { undid: true });
    await retried.run();
    expect(retried.ran).toEqual([]);
  });

  it('numbers two tasks before undoing either', async () => {
    const { run, ran } = setup([native(['undo_actions', { scope: 'task', task: 1 }], ['undo_actions', { scope: 'task', task: 2 }]), { text: 'Both are back.' }]);
    await run();
    expect(ran).toEqual(['undo task 1', 'undo task 2']);
  });

  it('still waits for the reader before touching saved data', async () => {
    const { run, ran, exchange } = setup([{ text: dsml }], {}, true);
    await expect(run()).resolves.toBe('Review this change');
    expect(exchange.undoReview).toBeDefined();
    expect(exchange.recovered).toBe(true);
    expect(ran).toEqual([]);
  });

  it('gives a read-only chat and a refusal no way around', async () => {
    const readOnly = setup([{ text: dsml }, { text: 'This chat is read-only.' }], { readOnly: true });
    await expect(readOnly.run()).resolves.toBe('This chat is read-only.');
    const refused = setup([{ text: 'I would.\n' + dsml }], { question: 'Do not undo anything' });
    await expect(refused.run()).resolves.toContain('Nothing was changed.');
    expect([...readOnly.ran, ...refused.ran]).toEqual([]);
  });

  it('asks once for a proper call when the text can’t be trusted', async () => {
    const { run, ran, requests, exchange } = setup([{ text: 'Sure.\n' + dsml.slice(0, -30) }, native(['undo_actions', { scope: 'task' }]), { text: 'Done.' }]);
    await expect(run()).resolves.toBe('Done.');
    expect(ran).toEqual(['undo task 1']);
    expect(requests[1].messages.at(-1)?.content).toMatch(/nothing ran/);
    expect(requests[1].tools).toBeDefined();
    expect(JSON.stringify(requests[1].messages)).not.toContain('DSML');
    expect(exchange.receipts).toHaveLength(1);
  });

  it('says plainly that nothing ran when that fails too, and stops', async () => {
    const { run, ran, requests, exchange } = setup([{ text: dsml.slice(0, -30) }, { text: dsml.slice(0, -30) }]);
    await expect(run()).resolves.toMatch(/could not read, so this step did not run/);
    expect(requests).toHaveLength(2);
    expect(ran).toEqual([]);
    expect(exchange.receipts).toEqual([{ name: '', state: 'unread' }]);
  });

  it('runs nothing written after the last round', async () => {
    const page = (n: number) => native(['go_to', { page: n }]);
    const { run, ran, requests } = setup([page(1), page(2), page(3), { text: mark('｜｜DSML｜｜ ', 'calls') }, { text: 'You are on page 3.' }]);
    await expect(run()).resolves.toBe('You are on page 3.');
    expect(ran).toEqual(['go_to', 'go_to', 'go_to']);
    expect(requests.at(-1)!.tools).toBeUndefined();
    expect(requests.at(-1)!.messages.at(-1)?.content).toMatch(/No tool can run any more/);
  });
});
