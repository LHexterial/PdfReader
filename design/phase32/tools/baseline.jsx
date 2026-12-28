import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { StudyResponse } from '../../../src/components/translation/StudyResult';
import { requestReply } from '../../../src/core/assistant/chat';
import '../../../src/styles/tokens.css';
import '../../../src/styles/app.css';
import '../../../src/components/layout/RightInspector.css';
import '../../../src/components/assistant/chat.css';

const paragraph = '**Result**: the *second* group scored higher. Compare `n=12` with the original sample size [p. 3].';
const answer = (paragraph.padEnd(98, '.') + '\n\n').repeat(200);
const host = document.querySelector('#root');
const root = createRoot(host);
window.renderedBlocks = 0;
function render(content) {
  flushSync(() => root.render(<StudyResponse content={content} />));
  return host.offsetHeight;
}

function redraw(length) {
  const before = answer.slice(0, length - 32);
  const after = answer.slice(0, length);
  render(before);
  const container = host.firstElementChild;
  const observer = new MutationObserver(() => {});
  observer.observe(container, { subtree: true, childList: true, characterData: true, attributes: true });
  window.renderedBlocks = 0;
  render(after);
  const changed = new Set();
  for (const record of observer.takeRecords()) {
    if (record.target === container) {
      for (const child of [...record.addedNodes, ...record.removedNodes]) changed.add(child);
    } else {
      let node = record.target;
      while (node.parentNode && node.parentNode !== container) node = node.parentNode;
      changed.add(node);
    }
  }
  observer.disconnect();
  return { blockRenders: window.renderedBlocks, domBlocks: changed.size };
}

async function checkFrames() {
  render(answer.slice(0, -320));
  const node = host.querySelector('strong').firstChild;
  const selection = window.getSelection();
  selection.setBaseAndExtent(node, 0, node, 6);
  const frames = [];
  for (let i = 9; i >= 0; i--) {
    await new Promise(requestAnimationFrame);
    const content = answer.slice(0, answer.length - i * 32);
    window.renderedBlocks = 0;
    const start = performance.now();
    render(content);
    const ms = Number((performance.now() - start).toFixed(2));
    if (selection.anchorNode !== node || selection.toString() !== 'Result') throw Error('Selection lost');
    frames.push({ ms, blockRenders: window.renderedBlocks });
  }
  selection.removeAllRanges();
  return frames;
}

function batch(length) {
  const prefix = answer.slice(0, length - 320);
  const updates = Array.from({ length: 10 }, (_, i) => answer.slice(0, prefix.length + 32 * (i + 1)));
  render(prefix);
  const start = performance.now();
  for (const content of updates) render(content);
  return (performance.now() - start) / updates.length;
}

async function requestSize(mode) {
  const question = 'Explain those passages.';
  const config = { enabled: true, baseUrl: 'https://fixture.invalid', model: 'fixture', apiKey: '' };
  const doc = { instance: 1, pdfDoc: { numPages: 20 }, docMeta: { id: 'fixture' } };
  const view = { pages: 20, desktop: false, locale: 'en', isCurrent: () => true, askForPdf: mode === 'ask',
    control: () => { throw Error('Unexpected control'); } };
  const reading = mode === 'ask' ? undefined : { doc, current: 1, lazy: true };
  const history = mode === 'followUp' ? [{ question: 'Summarize.', answer: answer.slice(0, 1000),
    state: 'complete', instance: 1, sources: Array.from({ length: 6 }, (_, paragraph) =>
      ({ page: 1, paragraph, text: answer.slice(0, 500) })) }] : [];
  const original = window.fetch;
  const bodies = [];
  try {
    window.fetch = async (_, init) => {
      bodies.push(init.body);
      return Response.json({ choices: [{ message: { content: 'OK' } }] });
    };
    await requestReply(config, history, { question, state: 'pending', answer: '' },
      new AbortController().signal, () => {}, reading, doc, undefined, view);
  } finally {
    window.fetch = original;
  }
  if (bodies.length !== 1) throw Error('Unexpected request count');
  const { tools, messages } = JSON.parse(bodies[0]);
  const bytes = value => new TextEncoder().encode(JSON.stringify(value)).length;
  const parts = { system: bytes(messages[0].content), tools: bytes(tools),
    history: messages.slice(1, -1).reduce((sum, message) => sum + bytes(message), 0),
    question: bytes(question), sources: bytes(messages.at(-1).content) - bytes(question) };
  if (history.length && JSON.parse(messages.at(-1).content).excerpts.length !== 6) throw Error('Missing sources');
  const total = new TextEncoder().encode(bodies[0]).length;
  return { ...parts, envelope: total - Object.values(parts).reduce((a, b) => a + b), total };
}

window.runBench = async () => {
  const requests = {};
  for (const mode of ['ask', 'granted', 'followUp']) requests[mode] = await requestSize(mode);
  const lengths = [1000, 5000, 10000, 20000];
  const blocks = Object.fromEntries(lengths.map(n => [n, redraw(n)]));
  await document.fonts.ready;
  for (let i = 0; i < 24; i++) lengths.forEach(batch);
  // Interleave the three series so each experiences the same CPU frequency drift.
  const samples = Array.from({ length: 3 }, () => Object.fromEntries(lengths.map(n => [n, []])));
  for (let j = 0; j < 15; j++) {
    for (const times of samples) {
      for (const n of lengths) {
        // Pool short intervals to reduce the effect of Chromium's 0.1 ms clock resolution.
        let sum = 0;
        for (let k = 0; k < 10; k++) sum += batch(n);
        times[n].push(sum / 10);
      }
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }
  const runs = samples.map(times => Object.fromEntries(lengths.map(n =>
    [n, Number(times[n].sort((a, b) => a - b)[7].toFixed(3))])));
  return { requests, blocks, runs, frames: await checkFrames() };
};
