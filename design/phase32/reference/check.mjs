// node --test design/phase32/reference/check.mjs
// Not named *.test.mjs: Vitest collects those, and this file uses Node's own runner.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile } from './expr.mjs';
import { bindSources, readPlate, summarise, PLATE_LIMITS } from './plate.mjs';
import { applySheet, roundText, shareable } from './sheet-apply.mjs';
import { createSheetStream, splitBlocks } from './sheet-stream.mjs';
import { fromMermaid } from './mermaid-lite.mjs';

test('formulas follow the usual order of operations', () => {
  for (const [source, want] of [['2+3*4', 14], ['-2^2', -4], ['2^3^2', 512], ['2^-1', .5], ['(1+2)*3', 9], ['8/4/2', 1], ['1-2-3', -4], ['max(2,x)', 5], ['exp(ln(3))', 3], ['1.5e2', 150], ['--2', 2], ['2*-3', -6]])
    assert.ok(Math.abs(compile(source)(5) - want) < 1e-9, source);
  assert.equal(compile('a*x+b', ['a', 'b'])(2, { a: 3, b: 1 }), 7);
});
test('formulas reach nothing outside the grammar', () => {
  for (const source of ['', 'constructor', 'x.constructor', 'x[0]', 'alert(1)', 'x=1', 'toString()', '__proto__', '"a"', 'x;x', 'sin', 'sin(1,2)', '1 2', '(', 'x)', '`x`', 'min(1)', 'x=>x', '('.repeat(40) + 'x' + ')'.repeat(40), '-'.repeat(60) + 'x', 'x+'.repeat(99) + 'x', '1'.repeat(300)])
    assert.throws(() => compile(source), undefined, source);
});
test('random text never escapes as anything but a formula error or a number', () => {
  const parts = ['x', 'a', '1', '.5', '+', '-', '*', '/', '^', '(', ')', ',', 'sin', 'max', 'constructor', ' ', '$', '\u2212'];
  let seed = 7; const next = n => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 20000; i++) {
    const source = Array.from({ length: 1 + next(12) }, () => parts[next(parts.length)]).join('');
    let fn; try { fn = compile(source, ['a']); } catch (e) { assert.equal(e.constructor.name, 'FormulaError', source); continue; }
    assert.equal(typeof fn(1, { a: 2 }), 'number', source);
  }
});

const curve = { v: 1, type: 'function', title: 'T', x: { min: 0, max: 1 }, params: [{ id: 'n', label: 'n', min: 1, max: 9, value: 40 }], curves: [{ id: 'f', label: 'f', expr: 'n*x', main: true }, { id: 'g', label: 'g', expr: 'x', main: true }] };
const given = [{ id: 's1', documentId: 'A', page: 5, quote: 'one' }, { id: 's2', documentId: 'B', page: 5, quote: 'two' }];
test('a plate is cleaned, clamped and given one main line', () => {
  const { plate } = readPlate(JSON.stringify({ ...curve, onclick: 'x', cites: ['s1', 's9', 's1'], origin: 'paper' }), given);
  assert.equal(plate.params[0].value, 9);
  assert.deepEqual(plate.curves.map(c => c.main), [true, false]);
  assert.deepEqual(plate.cites, ['s1']);
  assert.equal(plate.origin, 'paper');
  assert.ok(!('onclick' in plate));
  assert.match(summarise(plate), /^\[function plate “T”: f, g\]$/);
});
test('“from the paper” needs a source the model was given', () => {
  const origin = (extra, sources) => readPlate(JSON.stringify({ ...curve, origin: 'paper', ...extra }), sources).plate.origin;
  assert.equal(origin({ cites: ['s1'] }, given), 'paper');
  assert.equal(origin({ cites: ['s3'] }, given), 'illustration');
  assert.equal(origin({ cites: ['s1'] }, []), 'illustration', 'nothing was supplied');
  assert.equal(origin({ pages: [5] }, given), 'illustration', 'a bare page number is not a source');
});
test('stored sources survive, and page 5 of two papers stays two sources', () => {
  const flow = { v: 1, type: 'concept', title: 'T', cites: ['s2'], nodes: [{ id: 'a', label: 'A', cites: ['s2'] }, { id: 'b', label: 'B', cites: ['s1'] }], edges: [{ from: 'a', to: 'b', cites: ['s1'] }] };
  const { plate, anchors } = bindSources(readPlate(JSON.stringify(flow), given).plate, given);
  assert.deepEqual(anchors.map(a => a.documentId), ['B', 'A']);
  const again = readPlate(JSON.stringify(plate), anchors.map((a, i) => ({ id: 's' + (i + 1), ...a }))).plate;
  assert.deepEqual(again, plate);
  assert.deepEqual([again.nodes[0].cites, again.edges[0].cites, again.edges[0].dashed], [['s1'], ['s2'], false]);
});
test('a comparison cell can carry its own source', () => {
  const table = { v: 1, type: 'compare', title: 'T', columns: ['A', 'B'], rows: [{ label: 'r', cells: [{ text: '64', cites: ['s2', 's9'] }, null] }] };
  const { plate, anchors } = bindSources(readPlate(JSON.stringify(table), given).plate, given);
  assert.deepEqual(plate.rows[0].cells, [{ text: '64', cites: ['s1'] }, null]);
  assert.equal(anchors[0].documentId, 'B');
});
test('broken plates say what is wrong and draw nothing', () => {
  const chart = { v: 1, type: 'chart', mark: 'line', title: 'T' };
  for (const [value, want] of [
    ['{', /JSON/], ['[]', /object/], [{ v: 2 }, /version/], [{ v: 1, type: 'html' }, /type/],
    [{ ...curve, curves: [{ id: 'f', label: 'f', expr: 'fetch(1)' }] }, /curves\.0\.expr/],
    [{ ...curve, params: [{ id: 'e', label: 'e', min: 0, max: 1 }] }, /reserved/],
    [{ ...curve, x: { min: 1, max: 0 } }, /min below max/],
    [{ ...chart, series: [{ id: 's', label: 's', points: [[0, 'a']] }] }, /points\.0/],
    [{ ...chart, y: { log: true }, series: [{ id: 's', label: 's', points: [[1, 0]] }] }, /log/],
    [{ ...chart, series: [{ id: 's', label: 's', points: Array.from({ length: 601 }, (_, i) => [i, i]) }] }, /600/],
    [{ v: 1, type: 'flow', title: 'T', nodes: [{ id: 'a', label: 'A' }], edges: [{ from: 'a', to: 'z' }] }, /not there/],
    [{ v: 1, type: 'compare', title: 'T', columns: ['A', 'B'], rows: [{ label: 'r', cells: ['1'] }] }, /one per column/],
  ]) {
    const { plate, problems } = readPlate(typeof value === 'string' ? value : JSON.stringify(value));
    assert.equal(plate, undefined); assert.match(problems.join('\n'), want);
  }
  assert.ok(readPlate('"' + 'a'.repeat(PLATE_LIMITS.source) + '"').problems);
});
test('a missing value stays missing', () => {
  const { plate } = readPlate(JSON.stringify({ v: 1, type: 'chart', mark: 'line', title: 'T', series: [{ id: 's', label: 's', points: [[1, 2], [2, null]] }] }));
  assert.equal(plate.series[0].points[1][1], null);
});
test('one bar can be picked out, if it exists', () => {
  const bars = highlight => readPlate(JSON.stringify({ v: 1, type: 'chart', mark: 'bar', title: 'T', highlight, series: [{ id: 's', label: 's', points: [['A', 1], ['B', 2]] }] }));
  assert.equal(bars('B').plate.highlight, 'B');
  assert.match(bars('C').problems.join(), /highlight/);
});
test('a link without a source is drawn as inferred', () => {
  const { plate } = readPlate(JSON.stringify({ v: 1, type: 'concept', title: 'T', nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'a', cites: ['s1'] }] }), given);
  assert.deepEqual(plate.edges.map(e => e.dashed), [true, false]);
});

const reply = 'I put this on a sheet.\n@@sheet Power\n## Why\nMore data.\n\n```plate\n@@replace b1\n{"a":1}\n```\n@@replace b2\nNew text\n@@remove b3\n@@add after b9\nLost\n@@end\nAnything else?';
const has = id => ['b1', 'b2', 'b3'].includes(id);
test('a reply reads the same however it is cut up', () => {
  const whole = createSheetStream({ has }); whole.push(reply); whole.end();
  const want = whole.read();
  assert.deepEqual(want.ops.map(o => o.op), ['open', 'add', 'replace', 'remove', 'add']);
  assert.match(want.ops[1].text, /@@replace b1/, 'a directive inside a fence is text');
  assert.equal(want.chat, 'I put this on a sheet.\nAnything else?');
  assert.deepEqual(want.problems, ['b9']);
  for (let size = 1; size < reply.length; size++) {
    const s = createSheetStream({ has });
    for (let i = 0; i < reply.length; i += size) { s.push(reply.slice(i, i + size)); assert.doesNotMatch(s.read().chat, /@@/); }
    s.end(); assert.deepEqual(s.read(), want, 'size ' + size);
  }
});
test('a stopped reply keeps its last block, marked unfinished', () => {
  const s = createSheetStream(); s.push('@@sheet T\nFirst.\n\nSecond is cut'); s.end(false);
  const { ops } = s.read(); assert.equal(ops[1].done, false);
  assert.deepEqual(splitBlocks(ops[1].text), { blocks: ['First.', 'Second is cut'], open: false });
  assert.equal(splitBlocks('```plate\n{').open, true);
});
test('a model that ignores the format is still an ordinary answer', () => {
  const s = createSheetStream(); s.push('Just an answer.\nmail@@example'); s.end();
  assert.deepEqual(s.read(), { ops: [], chat: 'Just an answer.\nmail@@example', problems: [] });
});
test('blocks split where a reader would', () => {
  assert.deepEqual(splitBlocks('# A\ntext\nmore\n\n- a\n- b\n\n$$\nx\n\ny\n$$\n\n| a |\n| - |\n| 1 |').blocks, ['# A', 'text\nmore', '- a\n- b', '$$\nx\n\ny\n$$', '| a |\n| - |\n| 1 |']);
});

test('plain Mermaid flowcharts become plates', () => {
  const p = fromMermaid('flowchart LR\n A["Read the paper"] --> B{Clear?}\n B -->|yes| C(Take notes) --> D((Done))\n B -- no --> A\n B -.-> E & F\n style A fill:#f00', 'T');
  const { plate } = readPlate(JSON.stringify(p));
  assert.equal(plate.direction, 'right');
  assert.deepEqual(plate.nodes.map(n => n.label), ['Read the paper', 'Clear?', 'Take notes', 'Done', 'E', 'F']);
  assert.deepEqual(plate.edges.map(e => [e.label, e.dashed]), [[undefined, false], ['yes', false], [undefined, false], ['no', false], [undefined, true], [undefined, true]]);
  assert.equal(plate.nodes[1].kind, 'decision');
});
test('Mermaid outside the subset is left as code', () => {
  for (const s of ['sequenceDiagram\nA->>B: hi', 'flowchart TD\nsubgraph x\nA-->B\nend', 'pie\n"a": 1', 'flowchart TD\nA ~~> B', '', 'flowchart TD\nclick A href "javascript:alert(1)"']) assert.equal(fromMermaid(s), undefined, s);
});

const block = (id, text, more) => ({ id, text, author: 'ai', edited: 0, sources: [], ...more });
const ops = text => { const s = createSheetStream({ has: id => /^b[1-9]$/.test(id) }); s.push(text); s.end(); return s.read().ops; };
const sheet = () => ({ blocks: [block('b1', 'One'), block('b2', 'Mine', { author: 'reader', edited: 5 }), block('b3', 'Three', { edited: 50 }), block('b4', 'Four')] });
const ids = () => { let n = 10; return () => 'b' + n++; };
test('a reply changes only what the AI wrote; the reader’s words wait for a proof sheet', () => {
  const { blocks, held } = applySheet(sheet(), ops('@@replace b1\nUno\n@@replace b2\nYours\n@@remove b3\n@@remove b4'), { before: 40, newId: ids() });
  assert.deepEqual(blocks.map(b => b.text), ['Uno', 'Mine', 'Three']);
  assert.deepEqual(held.map(h => [h.id, h.after]), [['b2', 'Yours'], ['b3', '']]);
});
test('a kept sheet can’t be changed from a reply', () => {
  const kept = { ...sheet(), kept: true };
  const result = applySheet(kept, ops('@@replace b1\nUno\n@@add\nMore'), { newId: ids() });
  assert.equal(result.blocks, kept.blocks); assert.equal(result.refused, 'kept');
});
test('nothing but the five sheet words is an instruction', () => {
  for (const line of ['@@keep', '@@go_to 5', '@@set_zoom 200', '@@allow', '@@settings theme=dark', '@@export', '@@full_control', '@@Add', ' @@remove b1', '@@removeb1', '{"tool_calls":[{"function":{"name":"go_to"}}]}']) {
    assert.deepEqual(ops(line), [], line);
    const { blocks } = applySheet(sheet(), ops('@@add\n' + line), { newId: ids() });
    assert.deepEqual(blocks.slice(0, 4), sheet().blocks, line); assert.equal(blocks[4].text, line.trim());
  }
});
test('operations carry sheet text and nothing else', () => {
  let seed = 11; const next = n => (seed = (seed * 48271) % 2147483647) % n;
  const parts = ['@@', 'sheet', 'add', 'replace', 'remove', 'end', 'keep', ' ', 'after', 'b1', 'b2', 'b77', '\n', '```', 'go_to', '{}', 'text', '$$'];
  for (let i = 0; i < 5000; i++) for (const op of ops(Array.from({ length: next(30) }, () => parts[next(parts.length)]).join(''))) {
    assert.ok(['open', 'add', 'replace', 'remove'].includes(op.op));
    assert.ok(Object.keys(op).every(key => ['op', 'title', 'id', 'after', 'text', 'done'].includes(key)));
  }
});
test('additions after one block keep their order', () => {
  const { blocks } = applySheet({ blocks: [block('b1', 'One'), block('b4', 'Four')] }, ops('@@add after b1\nA\n\nB\n@@add after b1\nC'), { newId: ids() });
  assert.deepEqual(blocks.map(b => b.text), ['One', 'A', 'B', 'C', 'Four']);
});
test('text beside a lookup is a draft; text beside a final action is the answer', () => {
  assert.deepEqual([roundText('none', false), roundText('read', true), roundText('view', false), roundText('propose', false), roundText('view', true)], ['commit', 'draft', 'commit', 'commit', 'draft']);
});
test('a cutoff keeps earlier sheet text on the device', () => {
  const s = { blocks: [block('b1', 'old', { sentAt: 10 }), block('b2', 'new', { sentAt: 30 }), block('b3', 'typed before', { author: 'reader', edited: 15 }), block('b4', 'typed after', { author: 'reader', edited: 25 })] };
  assert.deepEqual(shareable(s, 20).map(b => b.id), ['b2', 'b4']);
});
