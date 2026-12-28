// node --test design/phase32/reference/check.mjs
// Not named *.test.mjs: Vitest collects those, and this file uses Node's own runner.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mathWarnings } from '../tools/math-review.mjs';
import { compile } from './expr.mjs';
import { bindSources, checkCorrection, readPlate, summarise, PLATE_LIMITS } from './plate.mjs';
import { applySheet, roundText, shareable } from './sheet-apply.mjs';
import { createSheetStream, splitBlocks } from './sheet-stream.mjs';
import { fromMermaid } from './mermaid-lite.mjs';
import { figureRules, formatInstructions, plateExamples, sheetExamples } from './instructions.mjs';
import { reviewSheet } from './sheet-review.mjs';
import { comparisonStatements, comparisonWarnings, correctionText, evidenceWarnings } from './evidence-review.mjs';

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

test('every example the model is shown is a valid plate, one per type', () => {
  const sources = [{ id: 's1' }, { id: 's2' }];
  for (const [type, example] of Object.entries(plateExamples)) {
    const { plate, problems } = readPlate(JSON.stringify(example), sources);
    assert.deepEqual(problems, undefined, type);
    assert.equal(plate.type, type);
    assert.ok(formatInstructions.includes(JSON.stringify(example)));
  }
  assert.deepEqual(Object.keys(plateExamples).sort(), ['chart', 'compare', 'concept', 'flow', 'function', 'timeline']);
});

test('no text is lost when a model varies the sheet form', () => {
  const read = (text, known = []) => { const s = createSheetStream({ has: id => known.includes(id) }); s.push(text); s.end(); return s.read(); };
  const open = ['b1', 'b2', 'b3'];
  assert.deepEqual(read('@@sheet T\n@@add 一、问题\n@@add • 第一条 [s2]\nmore').ops.slice(1).map(o => o.text), ['一、问题\n', '• 第一条 [s2]\nmore\n']);
  assert.deepEqual(read('@@add after b2 New line', open).ops, [{ op: 'add', after: 'b2', text: 'New line\n', done: true }]);
  assert.equal(read('@@add after the pause, recall rose', open).ops[0].text, 'after the pause, recall rose\n');
  assert.deepEqual(read('@@replace [b2] New', open).ops, [{ op: 'replace', id: 'b2', text: 'New\n', done: true }]);
  assert.equal(read('@@sheet T\n@@add ```plate\n@@remove b1\n```\n@@end', open).ops[1].text, '```plate\n@@remove b1\n```\n');
  assert.equal(read('@@add\nA\n@@end Anything else?').chat, 'Anything else?');
});
test('a bare @@sheet before a change leaves the open sheet and its title alone', () => {
  const text = 'Hi\n@@sheet\n@@replace b1\nUno\n@@end';
  assert.deepEqual(ops(text), [{ op: 'replace', id: 'b1', text: 'Uno\n', done: true }]);
  assert.equal(applySheet(sheet(), ops(text), { newId: ids() }).title, undefined);
});
test('a ```sheet fence around directives is a wrapper; any other fence is text', () => {
  const wrapped = 'Done.\n```sheet\n@@replace b1\nUno\n```plate\n@@remove b4\n```\n@@remove b3\n```\nBye';
  const want = [{ op: 'replace', id: 'b1', text: 'Uno\n```plate\n@@remove b4\n```\n', done: true }, { op: 'remove', id: 'b3', done: true }];
  for (let size = 1; size <= wrapped.length; size++) {
    const s = createSheetStream({ has: id => /^b[1-9]$/.test(id) });
    for (let i = 0; i < wrapped.length; i += size) { s.push(wrapped.slice(i, i + size)); assert.doesNotMatch(s.read().chat, /@@|sheet/); }
    s.end(); assert.deepEqual(s.read(), { ops: want, chat: 'Done.\nBye', problems: [] });
  }
  for (const text of ['```sheet\nA3, 80 g\n```', '```\n@@remove b1\n```', '```text\n@@remove b1\n```', '```sheet']) {
    const s = createSheetStream({ has }); s.push(text); s.end(); assert.deepEqual(s.read(), { ops: [], chat: text, problems: [] });
  }
});
test('an empty replacement removes nothing, and doesn’t offer to delete the reader’s own block', () => {
  for (const id of ['b1', 'b2']) assert.deepEqual(applySheet(sheet(), ops(`@@replace ${id}\n@@end`), { newId: ids() }), { blocks: sheet().blocks, title: undefined, held: [] });
});
test('a reply stopped at any character never acts on half a directive', () => {
  const text = 'Hi\n@@replace b12\nNew\n```\n@@remove b1\n```\n@@add after b12\nMore\n@@remove b12\n@@end\nBye';
  for (let cut = 0; cut <= text.length; cut++) {
    const s = createSheetStream({ has: id => ['b1', 'b12'].includes(id) }); s.push(text.slice(0, cut)); s.end(false);
    const { ops, chat } = s.read();
    assert.ok(ops.every(op => op.op !== 'remove' || op.id === 'b12'), 'removed the wrong block at ' + cut);
    assert.ok(ops.every(op => op.op !== 'replace' || op.id === 'b12' || !op.text), 'replaced the wrong block at ' + cut);
    const shown = [chat, ...ops.map(op => op.text ?? '')].map(part => part.replace(/```[\s\S]*/, ''));
    for (const part of shown) assert.doesNotMatch(part, /@@/, 'half a directive shown at ' + cut);
  }
  const s = createSheetStream(); s.push('@smith'); s.end(false); assert.equal(s.read().chat, '@smith');
});
test('the sheet examples the model is shown do what they say', () => {
  for (const example of Object.values(sheetExamples)) assert.ok(formatInstructions.includes(example));
  assert.deepEqual(ops(sheetExamples.start).map(o => o.op), ['open', 'add']);
  const six = { blocks: [1, 2, 3, 4, 5, 6].map(n => block('b' + n, 'Text ' + n)) };
  const { blocks, title } = applySheet(six, ops(sheetExamples.change), { newId: ids() });
  assert.deepEqual(blocks.map(b => b.id), ['b1', 'b2', 'b3', 'b4', 'b5']);
  assert.deepEqual(blocks.filter((b, i) => b.text !== 'Text ' + (i + 1)).map(b => b.id), ['b2', 'b5']);
  assert.equal(title, undefined);
});
test('erf is accurate enough to draw with', () => {
  const f = compile('erf(x)');
  for (const [x, y] of [[0, 0], [0.5, 0.5204998778], [1, 0.8427007929], [2, 0.9953222650], [-1, -0.8427007929], [30, 1], [-30, -1]]) assert.ok(Math.abs(f(x) - y) < 2e-7, 'erf ' + x);
});
test('a heading over the row labels is dropped only when every row agrees', () => {
  const table = (...rows) => readPlate(JSON.stringify({ v: 1, type: 'compare', title: 'T', columns: ['Group', 'A', 'B'], rows: rows.map((cells, i) => ({ label: 'r' + i, cells })) }));
  assert.deepEqual(table(['1', '2'], ['3', null]).plate.columns, ['A', 'B']);
  assert.match(table(['1', '2'], ['3', '4', '5']).problems.join(), /rows\.0\.cells: expected 3, one per column/);
  assert.ok(table(['1', '2']).problems, 'one row alone is not enough to tell');
});

test('power must enter the frame and the slider must change the result', () => {
  const expr = '0.5*erf((d*sqrt(x)-1.959964-0*alpha)/sqrt(2))+0.5*erf((-d*sqrt(x)-1.959964)/sqrt(2))';
  const power = { ...curve, x: { min: 0, max: 200 }, y: { min: 0, max: 1 },
    params: [{ id: 'd', label: 'effect', min: .05, max: 1, value: .5, step: .05 },
      { id: 'alpha', label: 'significance', min: .01, max: .2, value: .05, step: .01 }],
    curves: [{ id: 'power', label: 'power', expr }] };
  const { problems } = readPlate(JSON.stringify(power));
  assert.equal(problems.length, 2);
  assert.match(problems[0], /curves\.0\.expr.*visible/);
  assert.match(problems[1], /params\.1.*alpha/);
  power.params.pop();
  power.curves[0].expr = '1+' + expr.replace('-0*alpha', '');
  assert.ok(readPlate(JSON.stringify(power)).plate);
  const fn = compile(power.curves[0].expr, ['d']);
  assert.ok(Math.abs(fn(0, { d: .5 }) - .05) < 1e-5);
  assert.ok(fn(100, { d: .5 }) > .99);
});

test('probe each curve and each slider independently with gaps, clipping and log axes', () => {
  const probe = (expr, extra) => readPlate(JSON.stringify({ ...curve, curves: [{ ...curve.curves[0], expr }, curve.curves[1]], ...extra }));
  assert.match(probe('n-n+x').problems[0], /params.0/);
  assert.match(probe('n*x-20', { y: { min: 0 } }).problems[0], /curves.0/);
  assert.match(probe('sqrt(-x-1)').problems[0], /visible/);
  assert.match(probe('n*x', { y: { log: true, min: 0 } }).problems[0], /positive/);
  assert.match(probe('n*x', { y: { min: 2, max: 1 } }).problems[0], /min below max/);
  assert.ok(probe('n*sqrt(x-0.5)', { y: { log: true } }).plate);
  assert.ok(probe('n*x', { x: { min: .001, max: 1e8, log: true }, y: { min: .01, max: .1 } }).plate);
  assert.ok(probe('(n-1)*(n-9)*x').plate);
});

test('the guide example opens a sheet and a chat-only guide remains a preview', () => {
  assert.deepEqual(ops(sheetExamples.guide).map(o => o.op), ['open', 'add']);
  const chat = '# Exam study guide\n\n## Practice\nExplain recall.';
  const parsed = { chat, ops: [], sheet: '' };
  assert.deepEqual(reviewSheet(parsed).preview, { title: 'Exam study guide', text: '## Practice\nExplain recall.' });
  assert.equal(reviewSheet(parsed).chat, chat);
  for (const options of [{ open: [] }, { truncated: true }]) assert.equal(reviewSheet(parsed, options).preview, undefined);
  assert.equal(reviewSheet({ ...parsed, chat: 'Can you write a study guide?' }).preview, undefined);
});

test('a repeated proof can be folded without losing the source caveat or unique text', () => {
  const chat = 'Background only.\n\n$$a = b$$\n$$b = c$$\nExtra note.';
  const result = reviewSheet({ chat, sheet: '$$a=b$$ and $$b=c$$', ops: [] });
  assert.equal(result.chat, 'Background only.');
  assert.equal(result.chat + result.collapsedChat, chat);
  assert.equal(reviewSheet({ chat, sheet: '$$a=b$$', ops: [] }).collapsedChat, undefined);
  assert.ok(reviewSheet({ chat: 'Long paragraph '.repeat(10), sheet: 'Long paragraph '.repeat(10), ops: [] }).collapsedChat);
});

test('an undefined cutoff and unused slider are reported together before the single retry', () => {
  const read = expr => readPlate(JSON.stringify({ ...curve, curves: [{ ...curve.curves[0], expr }] }));
  const { problems } = read('1-(1+erf((z-x)/sqrt(2)))/2');
  assert.match(problems[0], /unknown name z/);
  assert.match(problems[1], /n is unused/);
  assert.match(read('erf^-1(1-n)').problems[0], /inverse erf is unsupported/);
  assert.ok(read('1+0.5*erf((n*sqrt(x\/2)-1.959964)/sqrt(2))+0.5*erf((-n*sqrt(x\/2)-1.959964)/sqrt(2))').plate);
});

// A mathematically suspect result still passes the generic drawing contract.
function reviewPlot(source, sources, explanation) {
  const result = readPlate(source, sources);
  assert.ok(result.plate, result.problems?.join(', '));
  return mathWarnings(result.plate, explanation);
}

test('two-sided normal power distinguishes per-group n from total sample size', () => {
  const power = { ...curve, title: 'Power (two-sided z-test, alpha = 0.05)',
    x: { min: 2, max: 400, label: 'n per group' }, y: { min: 0, max: 1 },
    params: [{ id: 'd', label: 'effect size', min: .1, max: 1, value: .5, step: .05 }] };
  const plot = shift => reviewPlot(JSON.stringify({ ...power, curves: [
    { id: 'ref', label: '80%', expr: '0.8' },
    { id: 'pow', label: 'power', main: true, expr: `(1+erf((${shift}-1.959964)/sqrt(2)))/2+(1+erf((-${shift}-1.959964)/sqrt(2)))/2` },
  ] }));
  assert.match(plot('d*sqrt(x)/2')[0], /curves.1.expr.*0.510/);
  assert.deepEqual(plot('d*sqrt(x/2)'), []);
  power.x.label = 'total N';
  assert.deepEqual(plot('d*sqrt(x)/2'), []);
});

test('power checks follow the plotted range and distinguish text errors from formula errors', () => {
  const plot = { ...curve, title: 'Power for a two-sample z-test',
    x: { min: 12, max: 36, label: 'n per group' }, y: { min: 0, max: 1 },
    params: [{ id: 'd', label: 'effect size', min: .3, max: .45, value: .4, step: .05 }] };
  const read = (shift, prose = '') => reviewPlot(JSON.stringify({ ...plot, curves: [
    { id: 'pow', label: 'power', expr: `1+erf((${shift}-1.959964)/sqrt(2))/2+erf((-${shift}-1.959964)/sqrt(2))/2` },
  ] }), [], 'Two-sided at α = 0.05. ' + prose);
  const wrong = 'The curve moves right as d grows.';
  assert.equal(read('d*sqrt(x)/2', wrong).length, 2);
  assert.match(read('d*sqrt(x/2)', wrong)[0], /threshold moves left/);
  assert.deepEqual(read('d*sqrt(x/2)', 'The curve moves left as d grows.'), []);
  plot.x.label = 'total sample size';
  assert.match(read('d*sqrt(x/2)')[0], /total/);
  assert.deepEqual(read('d*sqrt(x)/2'), []);
  plot.title = 'Power for a paired z-test';
  assert.deepEqual(read('d*sqrt(x)'), []);
});

test('comparison source metadata never deletes a group or replaces a data column', () => {
  const raw = { ...plateExamples.compare, rows: plateExamples.compare.rows.map(row => ({ ...row, cells: [...row.cells, '[s3]'] })) };
  const input = JSON.stringify(raw);
  const sources = [{ id: 's3' }];
  const { plate } = readPlate(input, sources);
  assert.deepEqual(plate.rows.map(r => r.cites), [['s3'], ['s3']]);
  assert.ok(readPlate(input).problems);
  assert.equal(readPlate(JSON.stringify({ ...raw, columns: [...raw.columns, 'Source'] }), sources).plate.rows[0].cells.at(-1), '[s3]');
  const fewer = readPlate(JSON.stringify({ ...raw, rows: raw.rows.slice(1) }), sources);
  assert.match(checkCorrection(input, fewer).problems[0], /dropped/);
});

test('a two-sided normal approximation to a t-test still needs the lower tail', () => {
  const plot = { ...curve, title: 'Power (two-sided t-test, α = 0.05)', x: { min: 2, max: 400, label: 'n per group' },
    y: { min: 0, max: 1 }, params: [{ id: 'd', label: 'effect size', min: .1, max: .8, value: .3, step: .05 }],
    curves: [{ id: 'p', label: 'power', expr: '(1+erf((d*sqrt(x/2)-1.959964)/sqrt(2)))/2' }] };
  assert.match(reviewPlot(JSON.stringify(plot), [], 'A normal approximation')[0], /expected about/);
});

test('check small samples even when the x-axis starts at zero and the main curve is not tagged', () => {
  const plot = { ...curve, title: 'Statistical power', x: { min: 0, max: 400, label: 'n per group' },
    y: { min: 0, max: 1 }, params: [{ id: 'd', label: 'effect size', min: .1, max: 1, value: .5, step: .05 }],
    curves: [{ id: 'pow', label: 'power', expr: '(1+erf(d*sqrt(x/2)/sqrt(2)-1.959964/sqrt(2)))/2' },
      { id: 'ref', label: '80% power', expr: '0.8' }] };
  const prose = 'Two-sided z-test power at significance level 5%';
  assert.match(reviewPlot(JSON.stringify(plot), [], prose)[0], /both tails/);
  plot.curves[0].expr += '+(1+erf((-d*sqrt(x/2)-1.959964)/sqrt(2)))/2';
  assert.deepEqual(reviewPlot(JSON.stringify(plot), [], prose), []);
});

test('flag evidence for review without treating wording similarity as a passing mark', () => {
  const cites = [{ excerpt: 'The procedure requires no external equipment.' }];
  assert.deepEqual(evidenceWarnings({ text: 'It is equipment-free.', cites }), ['verify omitted qualifier']);
  assert.deepEqual(evidenceWarnings({ text: '“The procedure requires no external equipment.”', cites }), []);
  assert.deepEqual(evidenceWarnings({ text: '“The procedure requires no equipment.”', cites }), ['verify quoted wording', 'verify omitted qualifier']);
  assert.deepEqual(evidenceWarnings({ text: 'It is a single sentence.', cites: [{ excerpt: 'One. Two.' }] }), ['verify sentence count']);
  assert.deepEqual(evidenceWarnings({ text: 'There is a single remark on page 2.', cites }), ['verify coverage against all pages']);
});

test('compare the stated group count with rows and flag baseline assignments for review', () => {
  const plate = plateExamples.compare;
  assert.deepEqual(comparisonWarnings(plate, 'There are two groups.'), []);
  assert.equal(comparisonWarnings(plate, 'Three experimental groups.').length, 1);
  assert.equal(comparisonWarnings({ ...plate, rows: [{ label: 'Baseline' }] }, '').length, 1);
});

test('a figure repair can unwrap presentation markers but cannot edit a sheet', () => {
  const plain = 'An illustration.\n```plate\n{}\n```';
  assert.doesNotMatch(figureRules, /@@sheet|@@replace/);
  assert.equal(correctionText('@@sheet Figure\n@@add\n' + plain + '\n@@end'), plain);
  for (const op of ['@@replace b1', '@@remove b1', '@@add after b1', '@@unknown'])
    assert.equal(correctionText('@@sheet Figure\n@@add\n' + op + '\n' + plain + '\n@@end'), undefined);
});

test('include cell-level claims in manual review even when the row label omits the baseline', () => {
  const plate = { type: 'compare', columns: ['Status'], rows: [
    { label: 'Natural pace', cites: ['s2'], cells: ['Described as the strong baseline [s1]'] },
  ] };
  assert.equal(comparisonWarnings(plate, '').length, 1);
  const [claim] = comparisonStatements(plate, [{ page: 1, text: 'Abstract' }, { page: 1, text: 'Method' }]);
  assert.deepEqual(claim.cites.map(c => c.id), ['s1', 's2']);
  assert.match(claim.text, /Natural pace.*baseline/);
});
