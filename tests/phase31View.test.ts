import { expect, it, vi } from 'vitest';
import { requestReply, type Completion, type Exchange } from '../src/core/assistant/chat';
import type { Reading } from '../src/core/assistant/document';
import { viewPlan } from '../src/core/assistant/tools/view';
import { assistantTransport } from './fixtures/assistantTransport';

const config = { enabled: true, baseUrl: 'https://example.invalid', apiKey: '', model: 'fixture' };
const call = (name: string, args: object) => ({ id: name, function: { name, arguments: JSON.stringify(args) } });
const page = call('go_to', { page: 12 });
const zoom = call('set_zoom', { percent: 125 });
const request = '跳到第 12 页，把当前窗格放大到 125%';

function run(question: string, complete: Completion, current = true) {
  const turn: Exchange = { question, state: 'pending', answer: '' };
  const controlView = vi.fn(() => ({ text: 'local receipt' }));
  const reading: Reading = {
    doc: { pdfDoc: { numPages: 20 } } as Reading['doc'], current: 3, navigationOnly: true,
    jump: vi.fn(), controlView, isCurrent: () => current,
  };
  const result = requestReply(config, [{ question: 'private', answer: 'private', state: 'complete' }],
    turn, new AbortController().signal, vi.fn(), reading, reading.doc, complete);
  return { result, controlView };
}

it('matches explicit view instructions including the milestone example', () => {
  expect(viewPlan(request)).toEqual([{ name: 'go_to', args: { page: 12 } }, { name: 'set_zoom', args: { percent: 125 } }]);
  expect(viewPlan('Go to page 12 and zoom to 125%')).toEqual(viewPlan(request));
  expect(viewPlan('切换到双页模式')).toEqual([{ name: 'set_view_mode', args: { mode: 'double' } }]);
  expect(viewPlan('适合宽度')).toEqual([{ name: 'set_zoom', args: { fit: 'fit-width' } }]);
  for (const s of ['Do not zoom to 200%', '解释“左右分屏”', '切换到第二个标签页并读取全文', '左右分屏并放大到125%', '放大到100%并缩小到50%'])
    expect(viewPlan(s)).toBeUndefined();
});

it('sends only this turn and uses the local result instead of a model claim', async () => {
  const { requests, complete } = assistantTransport({ chunks: [[page, zoom]], text: 'Fake success' });
  const { result, controlView } = run(request, complete);
  await expect(result).resolves.toBe('local receipt');
  expect(controlView).toHaveBeenCalledExactlyOnceWith(viewPlan(request));
  expect(requests).toHaveLength(1);
  expect(requests[0].tools).toHaveLength(2);
  expect(JSON.stringify(requests)).not.toMatch(/private|excerpts|read_page/);
});

it('validates the entire plan before dispatching any action', async () => {
  for (const calls of [[page], [zoom, page], [page, zoom, zoom], [page, call('set_zoom', { percent: 150 })],
    [page, call('set_zoom', { percent: 125, path: 'private' })], [page, call('read_page', { page: 12 })]]) {
    const { result, controlView } = run(request, assistantTransport({ chunks: [calls] }).complete);
    await expect(result).resolves.toContain('unchanged');
    expect(controlView).not.toHaveBeenCalled();
  }
  const stale = run(request, assistantTransport({ chunks: [[page, zoom]] }).complete, false);
  await expect(stale.result).resolves.toContain('changed');
  expect(stale.controlView).not.toHaveBeenCalled();
  for (const invalid of ['Zoom to 501%', '缩小到24%', '跳到第21页，放大到125%']) {
    const { requests, complete } = assistantTransport();
    await run(invalid, complete).result;
    expect(requests).toHaveLength(0);
  }
});

it('limits reader preferences to the exact user request and rejects chained close operations', async () => {
  expect(viewPlan('关闭第 1 个标签页并恢复最近关闭的标签页')).toBeUndefined();
  expect(viewPlan('保存当前布局')).toEqual(viewPlan('Save current layout'));
  expect(viewPlan('界面缩放到 110%')).toEqual([{ name: 'set_reading_preferences', args: { uiPercent: 110 } }]);
  const { complete, requests } = assistantTransport({ chunks: [[call('set_reading_preferences', { theme: 'dark', fullAccess: true })]] });
  await expect(run('界面缩放到 111%', complete).result).resolves.toContain('5%');
  expect(requests).toHaveLength(0);
  const { result, controlView } = run('切换到深色主题', complete);
  await expect(result).resolves.toContain('did not match');
  expect(controlView).not.toHaveBeenCalled();
  expect(requests[0].tools).toHaveLength(1);
});

it('routes polite reader requests to the same scoped tool without treating explanations or negations as commands', async () => {
  const question = '请你帮我切换到浅色主题';
  const plan = [{ name: 'set_reading_preferences', args: { theme: 'light' } }];
  for (const text of [question, '请你切换到浅色主题', '帮我切换到浅色主题。', '麻烦你为我切换到浅色主题'])
    expect(viewPlan(text)).toEqual(plan);
  for (const text of ['请不要切换到浅色主题', '怎么切换到浅色主题？', '请你帮我解释如何切换到浅色主题', '请你帮我切换到浅色主题并关闭第1个标签页'])
    expect(viewPlan(text)).toBeUndefined();
  const { requests, complete } = assistantTransport({ chunks: [[call('set_reading_preferences', { theme: 'light' })]] });
  const { result, controlView } = run(question, complete);
  await expect(result).resolves.toBe('local receipt');
  expect(requests[0].tools).toHaveLength(1);
  expect(controlView).toHaveBeenCalledExactlyOnceWith(plan);
});
