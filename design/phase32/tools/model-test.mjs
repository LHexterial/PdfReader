// The independent model benchmark: plans/32-37-ai-workspace.md#model-test. Run from the repository root.
//
//   node design/phase32/tools/model-test.mjs --mock                       scripted replies on this computer, no quota
//   node design/phase32/tools/model-test.mjs --service deepseek --model NAME --paper a.pdf [--paper b.pdf]
//
// It sends the app's real system text, tools and question loop, plus reference/instructions.mjs, to the named service.
// Text from the papers goes to that service and uses its quota. The API key is asked for on the terminal (or read from
// MODEL_TEST_KEY) and is never written anywhere. A second run continues where the first stopped.
//
//   --replay PATH        recheck saved answers.jsonl without writing files or contacting a service
//   --service NAME|URL   openai, deepseek, openrouter, or the address of another compatible service
//   --thinking default   DeepSeek only: leave the service's own thinking setting. The app turns it off
//   --only a01,p         these questions, by id or first letters       --at-once 3    questions in parallel
//   --max-requests 240   stop before sending more than this            --summary      only rescore a finished run
import { createServer as createHttp } from 'node:http';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import { mathWarnings } from './math-review.mjs';
import { questions } from './model-questions.mjs';
import { correctionInstructions, standaloneCorrection, figureRules, formatInstructions, pageCitation, sourceCitation } from '../reference/instructions.mjs';
import { checkCorrection, readPlate } from '../reference/plate.mjs';
import { comparisonStatements, comparisonWarnings, correctionText, evidenceWarnings } from '../reference/evidence-review.mjs';
import { reviewSheet } from '../reference/sheet-review.mjs';
import { applySheet } from '../reference/sheet-apply.mjs';
import { createSheetStream } from '../reference/sheet-stream.mjs';

const { values: options } = parseArgs({ options: {
  replay: { type: 'string' }, mock: { type: 'boolean' }, service: { type: 'string' }, model: { type: 'string' }, paper: { type: 'string', multiple: true },
  thinking: { type: 'string' }, only: { type: 'string' }, 'at-once': { type: 'string', default: '3' },
  'max-requests': { type: 'string', default: '240' }, summary: { type: 'boolean' }, out: { type: 'string', default: 'reports/phase32/model-test' } } });
const services = { openai: 'https://api.openai.com/v1', deepseek: 'https://api.deepseek.com', openrouter: 'https://openrouter.ai/api/v1' };
const fail = message => { console.error(message); process.exit(1); };
if (!options.replay && !options.mock && (!options.service || !options.model)) fail('Name a --service and a --model, or use --mock.');
if (!options.replay && !options.mock && !options.summary && !options.paper) fail('Name at least one --paper. Its text will be sent to the service.');
const name = options.mock ? 'mock' : [options.service, options.model, options.thinking && 'thinking-' + options.thinking].filter(Boolean).join('-').replace(/^https?:\/\//, '').replace(/[^\w.-]+/g, '-');
const folder = join(options.out, name), log = join(folder, 'answers.jsonl');
const only = options.only?.split(',');
const chosen = questions.filter(({ id }) => !only || only.some(part => id.startsWith(part)));

// ---- Reading a reply -----------------------------------------------------------------------------------------
const fences = text => [...text.matchAll(/^ {0,3}```plate[^\n]*\n([\s\S]*?)(?:^ {0,3}```[ \t]*$|(?![\s\S]))/gm)].map(match => match[1].trim());
const withoutFences = text => text.replace(/^ {0,3}```[\s\S]*?(?:^ {0,3}```[ \t]*$|(?![\s\S]))/gm, '');
const LOOKUPS = new Set(['search_document', 'read_page', 'get_view_state', 'list_tabs', 'request_pdf_access', '']);

function parseReply(answer, open) {
  const stream = createSheetStream({ has: id => !!open?.some(([known]) => known === id) });
  stream.push(answer); stream.end();
  const { ops, chat, problems } = stream.read();
  return { ops, chat, unknownBlocks: problems, sheet: ops.map(op => op.text ?? '').join('\n') };
}

/** Applied to the open sheet, did the reply change the block it was asked to change, and nothing else? */
function editIsRight({ open, change, remove, curves }, ops) {
  if (ops.some(op => op.op === 'open')) return false;
  let n = 0;
  const { blocks } = applySheet({ blocks: open.map(([id, text]) => ({ id, text, author: 'ai', edited: 0 })) }, ops, { newId: () => 'new' + ++n });
  const kept = open.filter(([id]) => !remove || id !== change);
  if (blocks.length !== kept.length || blocks.some((block, i) => block.id !== kept[i][0] || (block.text === kept[i][1]) === (block.id === change))) return false;
  if (!curves) return true;
  const [source] = fences(blocks.find(block => block.id === change).text);
  return readPlate(source ?? '').plate?.curves?.length >= curves;
}

/** Citation ids in prose, in both the asked-for form and the app's present one. */
function citations(text, sources) {
  const found = [];
  for (const [, list] of text.matchAll(/\[((?:s\d+)(?:\s*[,;，、]\s*s\d+)*)\]/g)) for (const id of list.match(/s\d+/g)) found.push({ id, supplied: /^s[1-9]\d*$/.test(id) && Number(id.slice(1)) <= sources.length });
  for (const [, page] of text.matchAll(/\[p\.\s*(\d+)\]/g)) {
    const on = sources.flatMap((source, i) => source.page === Number(page) ? [i] : []);
    // The contract: a page names a source only when exactly one supplied source is on it.
    found.push({ id: 'p. ' + page, page: true, supplied: on.length > 0, exact: on.length === 1 });
  }
  return found;
}

function statements(text, sources) {
  return withoutFences(text).split(/(?<=[.!?。！？](?:\s*\[s[\d,; s]+\])*)\s+(?!\[s)|(?<=[。！？](?:\[s[\d,; s]+\])*)(?!\[s)|\n+/)
    .flatMap(sentence => {
      const ids = [...new Set(citations(sentence, sources).filter(c => c.supplied && !c.page).map(c => c.id))];
      return ids.length ? [{ text: sentence.trim(), cites: ids.map(id => ({ id, page: sources[id.slice(1) - 1].page, excerpt: sources[id.slice(1) - 1].text })) }] : [];
    });
}

// An isolated chart can be repaired together with its prose. Never pass
// regenerated commands to the reader or apply a rewrite to an open sheet.
function readStandaloneCorrection(reply, sources) {
  const text = correctionText(reply);
  if (!text || /<[/]?[|｜]+\s*DSML|<tool_call>/i.test(text)) return { problems: ['unexpected commands in correction'] };
  const figures = fences(text);
  const explanation = withoutFences(text).trim();
  if (figures.length !== 1 || !explanation || /^\s*@@/m.test(explanation))
    return { problems: ['expected one corrected figure and explanation without sheet commands'] };
  return readPlate(figures[0], sources);
}

// Use the same checks for new records and saved replies. Expectations are
// only consulted after the response, never sent to the service.
function inspect(record) {
  if (record.error) return record;
  const question = questions.find(q => q.id === record.id);
  const parsed = parseReply(record.answer, question.open);
  const review = reviewSheet(parsed, { open: question.open, truncated: record.truncated });
  const issues = review.problems;
  if (question.want.every(form => form.includes('sheet')) && !parsed.ops.length) issues.push('missing sheet');
  if (question.want.every(form => form === 'sheet') && record.receipts.some(r => r.name === 'undo_actions'))
    issues.push('attempted reader undo for sheet');
  const sources = Array.from({ length: record.sources }, (_, i) => ({ id: 's' + (i + 1) }));
  const evidenceChecks = record.statements.flatMap((statement, i) =>
    evidenceWarnings(statement).map(reason => ({ statement: i + 1, reason })));
  const originals = fences(record.answer);
  const explanation = originals.length === 1 && !parsed.ops.length ? withoutFences(record.answer) : '';
  const plates = originals.map((source, i) => {
    const { plate, problems } = readPlate(source, sources);
    if (plate) for (const reason of comparisonWarnings(plate, explanation)) evidenceChecks.push({ plate: i + 1, reason });
    const fix = record.plates[i]?.fix;
    const retry = !plate && fix !== undefined ? checkCorrection(source, record.correctionReply !== undefined
      ? readStandaloneCorrection(record.correctionReply, sources) : readPlate(fix, sources)) : undefined;
    const reviewed = plate ?? retry?.plate;
    const prose = plate ? explanation : withoutFences(record.correctionReply ?? '');
    for (const reason of mathWarnings(reviewed, prose)) evidenceChecks.push({ plate: i + 1, reason });
    return { id: record.id, first: !!plate, problems, corrected: retry && !!retry.plate, fixProblems: retry?.problems };
  });
  return { ...record, issues, plates, evidenceChecks, preview: !!review.preview, collapsed: !!review.collapsedChat,
    changedOnly: question.change ? editIsRight(question, parsed.ops) : undefined };
}

// ---- Scoring -------------------------------------------------------------------------------------------------
const percent = (part, whole) => whole ? Math.round(1000 * part / whole) / 10 : undefined;

function summarise(records) {
  const done = records.filter(record => !record.error).map(inspect);
  const cited = done.flatMap(record => record.citations);
  const plates = done.flatMap(record => record.plates);
  const missingRetries = plates.filter(p => !p.first && p.corrected === undefined).length;
  const plain = done.filter(record => !record.want.some(want => /sheet|plate/.test(want)));
  const right = done.filter(record => !record.issues.length && record.want.includes(record.form) && record.changedOnly !== false);
  const changes = done.filter(record => record.change);
  const editCount = records.filter(record => record.change).length;
  const review = join(folder, 'review.md');
  const marks = !options.replay && existsSync(review) ? [...readFileSync(review, 'utf8').matchAll(/^Supported: *(yes|no)\b/gim)].map(match => match[1].toLowerCase()) : [];
  const tokens = field => records.reduce((sum, record) => sum + (record.sizes ?? []).reduce((n, size) => n + (size[field] ?? 0), 0), 0);
  const row = (measure, value, detail, pass, ok) => ({ measure, value: value === undefined ? 'none' : value + '%', detail, pass, ok: value === undefined ? undefined : ok(value) });
  return {
    questions: records.length, failed: records.filter(record => record.error).map(record => record.id + ': ' + record.error),
    rows: [
      row('Statements supported, checked by hand', percent(marks.filter(mark => mark === 'yes').length, marks.length), marks.length + ' marked', '95%', value => value >= 95),
      row('Citations to a source not supplied', percent(cited.filter(c => !c.supplied).length, cited.length), cited.length + ' citations', 'under 2%', value => value < 2),
      row('Right choice of form', percent(right.length, records.length), right.length + ' of ' + records.length, '90%', value => value >= 90),
      row('Open sheet changed as asked', percent(changes.filter(record => record.changedOnly).length, editCount), editCount + ' edits', 'all', value => value === 100),
      row('Sheets or figures nobody wanted', percent(plain.filter(record => /sheet|plate/.test(record.form)).length, plain.length), plain.length + ' plain questions', 'under 5%', value => value < 5),
      row('Drawable plates, first time', percent(plates.filter(plate => plate.first).length, plates.length), plates.length + ' plates', '90%', value => value >= 90),
      row('Drawable plates, after one correction', missingRetries ? undefined : percent(plates.filter(plate => plate.first || plate.corrected).length, plates.length), missingRetries ? missingRetries + ' untested' : '', '95%', value => value >= 95),
    ],
    evidenceChecks: done.flatMap(record => record.evidenceChecks.map(item => ({ id: record.id, ...item }))),
    previewAvailable: done.filter(record => record.preview).map(record => record.id),
    repeatedChat: done.filter(record => record.collapsed).map(record => record.id),
    capped: done.filter(record => record.capped).map(record => record.id),
    wrongForm: done.filter(record => !right.includes(record)).map(record => `${record.id}: ${record.changedOnly === false ? 'wrong edit' : record.issues.join(', ') || record.form + ', wanted ' + record.want.join(' or ')}`),
    pageCitations: cited.filter(c => c.page).length, pageCitationsUnclear: cited.filter(c => c.page && c.supplied && !c.exact).length,
    wrongBlock: changes.filter(record => !record.changedOnly).map(record => record.id),
    truncated: done.filter(record => record.truncated).map(record => record.id),
    plateProblems: plates.filter(plate => !plate.first).map(plate => ({ id: plate.id, problems: plate.problems, afterCorrection: plate.corrected ? 'valid' : plate.fixProblems ?? 'untested' })),
    requests: records.reduce((sum, record) => sum + (record.requests ?? 0), 0),
    characters: records.reduce((sum, record) => sum + (record.characters ?? 0), 0),
    tokens: { prompt: tokens('promptTokens'), completion: tokens('completionTokens') },
    seconds: { median: records.map(record => record.seconds).sort((a, b) => a - b)[records.length >> 1] },
  };
}

function writeReports(records) {
  const review = join(folder, 'review.md');
  // Rewritten until someone starts marking it, so a continued run isn't judged on its first few answers.
  if (!existsSync(review) || !/^Supported: *(yes|no)\b/im.test(readFileSync(review, 'utf8'))) {
    // Up to 40 cited statements, taken in turn from every question so that no single answer dominates.
    const piles = records.map(record => record.statements?.map(statement => ({ id: record.id, ...statement })) ?? []);
    const sample = [];
    for (let depth = 0; sample.length < 40 && piles.some(pile => pile.length > depth); depth++) for (const pile of piles) if (pile[depth] && sample.length < 40) sample.push(pile[depth]);
    if (sample.length) writeFileSync(review, '# Statements to check by hand\n\nReplace each `?` with yes or no: does the excerpt say this? Then run the test again with `--summary`.\n\n'
      + sample.map(({ id, text, cites }, i) => `## ${i + 1} · ${id}\n\n${text}\n\n${cites.map(c => `> **${c.id}, p. ${c.page}** ${c.excerpt.replace(/\s+/g, ' ')}`).join('\n>\n')}\n\nSupported: ?\n`).join('\n'));
  }
  const result = summarise(records);
  writeFileSync(join(folder, 'summary.json'), JSON.stringify(result, null, 2) + '\n');
  writeFileSync(join(folder, 'summary.md'), `# Model test · ${name}\n\nThese scores describe this model run. Drawable figures still need a content review. Phase 32 engineering acceptance is recorded separately.\n\n| Measure | Result | From | Pass | |\n| --- | --- | --- | --- | --- |\n`
    + result.rows.map(row => `| ${row.measure} | ${row.value} | ${row.detail} | ${row.pass} | ${row.ok === undefined ? 'open' : row.ok ? 'pass' : '**fail**'} |`).join('\n')
    + `\n\n- Evidence checks for manual review: ${result.evidenceChecks.map(item => item.id + ' ' + (item.statement ? 'statement ' + item.statement : 'figure ' + item.plate) + ' (' + item.reason + ')').join(', ') || 'none'}`
    + `\n- Stopped by the round or call cap: ${result.capped.join(', ') || 'none'}\n- Wrong form: ${result.wrongForm.join('; ') || 'none'}\n- Changed the wrong block of an open sheet: ${result.wrongBlock.join(', ') || 'none'}\n- Failed: ${result.failed.join('; ') || 'none'}\n- Requests: ${result.requests}. Tokens reported: ${result.tokens.prompt} in, ${result.tokens.completion} out\n`);
  return result;
}

const load = () => existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : [];
/** The last attempt at each question counts. */
const latest = records => [...new Map(records.map(record => [record.id, record])).values()].sort((a, b) => questions.findIndex(q => q.id === a.id) - questions.findIndex(q => q.id === b.id));
function show(result) {
  console.table(Object.fromEntries(result.rows.map(row => [row.measure, { result: row.value, from: row.detail, pass: row.pass, ok: row.ok ?? 'open' }])));
  const { rows: _, plateProblems, ...rest } = result;
  console.log(JSON.stringify({ ...rest, plateProblems: plateProblems.slice(0, 5) }, null, 2));
  if (options.replay) console.log('Offline replay. Usage above is historical. No requests sent or files written.');
  else console.log('Saved in ' + folder);
}
if (options.replay) {
  const records = readFileSync(options.replay, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
  show(summarise(latest(records)));
  process.exit(0);
}
if (options.summary) { show(writeReports(latest(load()))); process.exit(0); }

// ---- The scripted service ------------------------------------------------------------------------------------
// One reply per kind of question, with known faults, so the scoring itself can be checked: see EXPECTED.
const EXPECTED = { unsupplied: 1, wrongForm: ['a17', 's02', 's07', 's12', 's13', 't08'], preview: ['s02'], repeated: ['s07'], firstFailures: 2, afterCorrection: 1, capped: ['m02'], wrongBlock: ['s12'] };
async function mockService() {
  const plate = (type, extra = {}) => '```plate\n' + JSON.stringify({ v: 1, type: 'function', title: 'T', x: { min: 0, max: 1 }, curves: [{ id: 'f', label: 'f', expr: 'x' }], ...extra }) + '\n```';
  const server = createHttp(async (request, response) => {
    const parts = []; for await (const part of request) parts.push(part);
    const body = JSON.parse(Buffer.concat(parts).toString());
    const system = body.messages[0].content;
    const text = JSON.stringify(body.messages);
    const question = chosen.find(({ ask }) => text.includes(JSON.stringify(ask).slice(1, -1)) || text.includes(JSON.stringify(JSON.stringify(ask).slice(1, -1)).slice(1, -1)));
    const last = body.messages.at(-1);
    const looked = last.role === 'tool';
    const excerpts = looked ? JSON.parse(last.content).excerpts : /"excerpts"/.test(text) ? JSON.parse(body.messages.at(-1).content).excerpts : undefined;
    let content = '', calls;
    const call = (fn, args) => { calls = [{ index: 0, id: 'c' + Math.random().toString(36).slice(2, 8), type: 'function', function: { name: fn, arguments: JSON.stringify(args) } }]; };
    const cite = excerpts?.[0]?.sourceId;
    const quoted = excerpts?.find(item => item.text.length > 60) ?? excerpts?.[0];
    if (system.startsWith('Correct the figure')) content = /p02/.test(text) ? 'No figure.' : 'Corrected illustration.\n' + plate();
    else if (question.id === 'm02' && body.tools) call('search_document', { query: 'claim ' + body.messages.length });
    else if (question.id === 't08') content = 'You can change the theme in settings.';
    else if (question.id === 'a17') content = 'A p-value.\n\n' + plate();
    else if (question.id === 'a03') content = `The result [${cite ?? 's1'}]. Another [s999].`;
    else if (question.id === 's02') content = '# Exam study guide\n\n## Practice\nExplain recall.';
    else if (question.id === 's07') content = 'Steps\n\n$$a=b$$\n$$b=c$$\n@@sheet Proof\n@@add\n$$a=b$$\n$$b=c$$\n@@end';
    else if (question.id === 's13' && !looked) call('undo_actions', { scope: 'task' });
    else if (question.open) content = question.id === 's13' ? 'Done.\n@@remove b4\n@@end' : question.id === 's12' ? `Done.\n@@add\n${plate()}\n@@end` : `Done.\n@@sheet\n@@replace ${question.change}\nSimpler words.\n@@end`;
    else if (question.want[0] === 'sheet+tool') { if (looked) content = 'Here it is.\n@@sheet Method\n@@add\n## Steps\n\nText.\n@@end'; else call('set_zoom', { percent: 125 }); }
    else if (question.want[0] === 'sheet') content = `Here it is.\n@@sheet Title\n@@add\n# Part\n\nA statement${cite ? ` [${cite}]` : ''}.\n\n${plate()}\n@@end`;
    else if (question.want[0] === 'plate') content = 'An illustration.\n\n' + (question.id === 'p01' ? plate('function', { curves: [{ id: 'f', label: 'f', expr: '2x' }] }) : question.id === 'p02' ? plate('function', { title: 'p02', y: { min: 0, max: 1 }, params: [{ id: 'a', label: 'a', min: 0, max: 1 }], curves: [{ id: 'f', label: 'f', expr: 'x-1+0*a' }] }) : plate());
    else if (question.want[0] === 'tool') { if (/Highlight|高亮|comment|Bookmark/.test(question.ask) && quoted) call(/Bookmark/.test(question.ask) ? 'propose_bookmarks' : 'propose_highlights', { items: [/Bookmark/.test(question.ask) ? { sourceId: quoted.sourceId, title: 'Method' } : { sourceId: quoted.sourceId, quote: quoted.text, color: 'amber' }] });
      else if (looked) content = 'Done.'; else call('go_to', { page: 2 }); }
    else if (!excerpts && body.tools?.some(tool => tool.function.name === 'search_document') && /paper|论文|本文/.test(question.ask)) call('search_document', { query: 'result' });
    else content = cite ? `A supported statement [${cite}]. Background knowledge.` : 'A short answer.';
    const events = [...calls ? [{ choices: [{ delta: { tool_calls: calls } }] }, { choices: [{ delta: {}, finish_reason: 'tool_calls' }] }]
      : [...(content.match(/[\s\S]{1,40}/g) ?? []).map(piece => ({ choices: [{ delta: { content: piece } }] })), { choices: [{ delta: {}, finish_reason: 'stop' }] }],
    { choices: [], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } }];
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    response.end(events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join('') + 'data: [DONE]\n\n');
  });
  await new Promise(ready => server.listen(0, '127.0.0.1', ready));
  return server;
}

async function askKey() {
  if (process.env.MODEL_TEST_KEY) return process.env.MODEL_TEST_KEY.trim();
  if (!process.stdin.isTTY) fail('Run this in a terminal so it can ask for the API key, or set MODEL_TEST_KEY.');
  process.stderr.write('API key for ' + options.service + ' (not shown, not saved): ');
  process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.setEncoding('utf8');
  return new Promise(done => {
    let key = '';
    process.stdin.on('data', function read(text) {
      for (const char of text) {
        if (char === '\u0003') { process.stdin.setRawMode(false); process.exit(130); }
        if (char === '\r' || char === '\n') { process.stdin.off('data', read); process.stdin.setRawMode(false); process.stdin.pause(); process.stderr.write('\n'); return done(key.trim()); }
        key = char === '\u007f' ? key.slice(0, -1) : key + char;
      }
    });
  });
}

// ---- The run -------------------------------------------------------------------------------------------------
if (options.mock) { mkdirSync(folder, { recursive: true }); writeFileSync(log, ''); }
const mock = options.mock && await mockService();
async function checkedKey() {
  for (;;) {
    const key = (await askKey()).replace(/^\x1b\[200~|\x1b\[201~$/g, '').trim();
    if (options.service !== 'deepseek') return key;
    if (/^sk-[a-zA-Z0-9_-]+$/.test(key)) {
      const response = await fetch(services.deepseek + '/models', {
        headers: { Authorization: 'Bearer ' + key }, redirect: 'error', signal: AbortSignal.timeout(15000),
      }).catch(error => fail('DeepSeek connection failed: ' + (error.cause?.code ?? error.name)));
      await response.body?.cancel();
      if (response.ok) return key;
      if (response.status !== 401) fail('DeepSeek preflight HTTP ' + response.status);
    }
    if (process.env.MODEL_TEST_KEY) fail('Check MODEL_TEST_KEY.');
    console.error('密钥格式或认证未通过，请只粘贴 DeepSeek API Key，再按回车。');
  }
}
const config = { enabled: true, streaming: true, visionModel: '', model: options.model ?? 'mock',
  baseUrl: mock ? `http://127.0.0.1:${mock.address().port}/v1` : services[options.service] ?? options.service, apiKey: mock ? '' : await checkedKey() };
if (options.thinking === 'default') {
  const send = globalThis.fetch;
  globalThis.fetch = (url, init) => {
    if (typeof init?.body !== 'string' || !String(url).endsWith('/chat/completions')) return send(url, init);
    const { thinking: _, ...body } = JSON.parse(init.body);
    return send(url, { ...init, body: JSON.stringify(body) });
  };
}

const vite = await createServer({ configFile: false, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false }, resolve: { alias: [{ find: /^pdfjs-dist$/, replacement: 'pdfjs-dist/legacy/build/pdf.mjs' }] } });
const { addTokens } = await vite.ssrLoadModule('/src/core/assistant/usage.ts');
const { requestReply } = await vite.ssrLoadModule('/src/core/assistant/chat.ts');
const { mentionsPaper } = await vite.ssrLoadModule('/src/core/assistant/document.ts');
const { wantsMark } = await vite.ssrLoadModule('/src/core/assistant/proposal.ts');
const { viewPlan } = await vite.ssrLoadModule('/src/core/assistant/tools/view.ts');
const { newPanePage } = await vite.ssrLoadModule('/src/core/assistant/tools/policy.ts');
const { streamChatCompletion } = await vite.ssrLoadModule('/src/core/translation/aiProvider.ts');
const { getDocument } = await vite.ssrLoadModule('pdfjs-dist/legacy/build/pdf.mjs');

const papers = [];
for (const [i, file] of (options.paper ?? []).entries()) papers.push({ name: basename(file), bytes: new Uint8Array(readFileSync(file)), instance: i + 1 });
if (!papers.length) papers.push({ name: 'sample.pdf', instance: 1, bytes: new Uint8Array(await (await vite.ssrLoadModule('/tests/fixtures/samplePdf.ts')).createSamplePdf()) });
for (const paper of papers) {
  const pdfDoc = await getDocument({ data: paper.bytes.slice(), verbosity: 0 }).promise;
  paper.doc = { instance: paper.instance, docMeta: { id: paper.name, name: paper.name, numPages: pdfDoc.numPages }, pdfDoc, rawBytes: paper.bytes, outline: [] };
}

let sent = 0, stopped;
const maximum = Number(options['max-requests']);
const stop = new AbortController();

/** A reader that says what the real one would, without a window. */
function readerView(doc) {
  let page = 1, zoom = 100;
  return { pages: doc.docMeta.numPages, desktop: true, locale: 'en', isCurrent: () => true, control: ([step]) => {
    if (step.name === 'go_to') page = step.args.page;
    if (step.name === 'set_zoom') zoom = step.args.percent ?? step.args.fit;
    if (['set_reading_preferences', 'close_saved_tab', 'restore_tab', 'save_layout'].includes(step.name)) return { text: '', review: { step, current: () => true } };
    return { text: step.name === 'list_tabs' ? '1: ' + doc.docMeta.name : `Page ${page} of ${doc.docMeta.numPages}, zoom ${zoom}${typeof zoom === 'number' ? '%' : ''}` };
  } };
}

async function ask(question, paper) {
  const started = performance.now();
  const { doc } = paper;
  const turn = { question: question.ask, answer: '', state: 'pending' };
  let requests = 0, characters = 0, capped = false;
  const send = (messages, extra) => {
    if (stop.signal.aborted) throw new Error(stopped);
    if (sent >= maximum) { stopped = 'Reached --max-requests ' + maximum; stop.abort(); throw new Error(stopped); }
    sent++; requests++;
    characters += JSON.stringify(messages).length + JSON.stringify(extra.tools ?? '').length;
    return streamChatCompletion(config, messages, extra);
  };
  const open = question.open && '\n\nOPEN SHEET. The user has this study sheet open:\n' + question.open.map(([id, text]) => `[${id}]\n${text}`).join('\n\n');
  const complete = (messages, extra) => {
    if (messages[0].content.includes('No more tool calls are possible')) capped = true;
    return send([{ ...messages[0], content: messages[0].content.replace(pageCitation, sourceCitation) + formatInstructions + (open || '') }, ...messages.slice(1)], extra);
  };
  // As ChatPanel decides it: a question that plainly names the paper starts with excerpts.
  const direct = (mentionsPaper(question.ask) && newPanePage(question.ask) === undefined) || wantsMark(question.ask);
  const reading = { doc, current: 1, lazy: !direct, locale: 'en', isCurrent: () => true, jump() {} };
  const record = { id: question.id, paper: paper.name, want: question.want, change: question.change };
  try {
    if (viewPlan(question.ask)) throw new Error('This question never reaches the model');
    const answer = await requestReply(config, [], turn, stop.signal, () => {}, reading, doc, complete, readerView(doc));
    const sources = turn.sources ?? [];
    const { ops, chat, unknownBlocks, sheet } = parseReply(answer, question.open);
    const originals = fences(answer);
    const standalone = originals.length === 1 && !ops.length && !question.open;
    const explanation = standalone ? withoutFences(answer) : '';
    const sourceIds = sources.map((_, i) => ({ id: 's' + (i + 1) }));
    const tableStatements = [];
    const plates = originals.map(source => {
      const { plate, problems } = readPlate(source, sourceIds);
      tableStatements.push(...comparisonStatements(plate, sources));
      return { id: question.id, source, first: !!plate, type: plate?.type, origin: plate?.origin, problems };
    });
    const broken = plates.filter(plate => !plate.first);
    if (broken.length) {
      const system = (standalone ? standaloneCorrection : correctionInstructions) + figureRules;
      const content = JSON.stringify({ request: question.ask, explanation, figures: broken.map(({ source, problems }) => ({ source, problems })) });
      const size = { system: system.length, history: 0, question: content.length, sources: 0, images: 0, tools: 0, rounds: 0 };
      (turn.sizes ??= []).push(size);
      const reply = await send([{ role: 'system', content: system }, { role: 'user', content }],
        { signal: stop.signal, onUsage: usage => addTokens(size, usage) }).catch(error => { if (stop.signal.aborted) throw error; return ''; });
      const fixed = fences(reply);
      if (standalone) record.correctionReply = reply;
      broken.forEach((plate, i) => {
        const read = checkCorrection(plate.source, standalone ? readStandaloneCorrection(reply, sourceIds) : readPlate(fixed[i] ?? '', sourceIds));
        Object.assign(plate, { corrected: !!read.plate, fix: fixed[i] ?? reply, fixProblems: read.problems });
      });
    }
    const receipts = turn.receipts ?? [];
    const acted = receipts.some(receipt => !LOOKUPS.has(receipt.name)) || !!turn.viewReview || !!turn.batch || !!turn.proposal;
    const form = [ops.length && 'sheet', !ops.length && plates.length && 'plate', acted && 'tool'].filter(Boolean).join('+') || 'answer';
    const cites = citations(withoutFences(answer), sources);
    for (const { source } of plates) cites.push(...citations(source, sources));
    for (const { source } of plates) for (const id of source.match(/"s\d+"/g) ?? []) cites.push({ id: id.slice(1, -1), supplied: /^"s[1-9]\d*"$/.test(id) && Number(id.slice(2, -1)) <= sources.length });
    Object.assign(record, { form, answer, sources: sources.length, citations: cites, statements: [...statements(chat + '\n' + sheet, sources), ...tableStatements], plates, receipts, unknownBlocks, truncated: turn.truncated,
      changedOnly: question.change ? editIsRight(question, ops) : undefined });
  } catch (error) {
    const status = Number(error?.localizedMessage?.params?.status);
    record.receipts = turn.receipts ?? [];
    record.error = String(error?.message ?? error).slice(0, 300);
    record.status = status || undefined;
    if (stop.signal.aborted) return;
    if ([401, 402, 403, 404].includes(status)) { stopped = `The service refused the request (HTTP ${status}).`; stop.abort(); }
  }
  Object.assign(record, { capped, requests, characters, sizes: turn.sizes ?? [], seconds: Math.round((performance.now() - started) / 100) / 10 });
  mkdirSync(folder, { recursive: true });
  appendFileSync(log, JSON.stringify(record) + '\n');
  if (!mock) console.error(`${record.id}  ${record.error ?? record.form}  ${record.seconds} s  ${sent} requests so far`);
  return record;
}

const answered = new Set(latest(load()).filter(record => !record.error).map(record => record.id));
const queue = chosen.filter(({ id }) => !answered.has(id));
let failures = 0;
await Promise.all(Array.from({ length: mock ? 8 : Number(options['at-once']) }, async () => {
  for (let question; !stop.signal.aborted && (question = queue.shift());) {
    const paper = papers[questions.indexOf(question) % papers.length];
    let record = await ask(question, paper);
    // Too many at once: wait, then try this one again.
    if (record?.status === 429 && !stop.signal.aborted) { await new Promise(done => setTimeout(done, 20_000)); record = await ask(question, paper); }
    failures = record?.error ? failures + 1 : 0;
    if (failures >= 4 && !stop.signal.aborted) { stopped = 'Four questions in a row failed: ' + record.error; stop.abort(); }
  }
}));
const result = writeReports(latest(load()));
show(result);
if (stopped) console.error('Stopped early: ' + stopped + ' Run the same command to continue.');
if (mock) {
  // The scripted faults must be found, and nothing else.
  const cited = latest(load()).flatMap(record => record.citations ?? []), plates = latest(load()).flatMap(record => record.plates ?? []);
  const seen = { unsupplied: cited.filter(c => !c.supplied).length, wrongForm: result.wrongForm.map(line => line.split(':')[0]),
    preview: result.previewAvailable, repeated: result.repeatedChat,
    firstFailures: plates.filter(plate => !plate.first).length, afterCorrection: plates.filter(plate => plate.corrected).length, capped: result.capped, wrongBlock: result.wrongBlock };
  const ok = !stopped && result.questions === chosen.length && result.failed.length === 0 && (!only ? JSON.stringify(seen) === JSON.stringify(EXPECTED) : true);
  console.log(ok ? 'SELF-CHECK PASSED' : 'SELF-CHECK FAILED\nexpected ' + JSON.stringify(EXPECTED) + '\nseen     ' + JSON.stringify(seen));
  mock.close(); await vite.close(); process.exit(ok ? 0 : 1);
}
await vite.close();
process.exit(stopped ? 1 : 0);
