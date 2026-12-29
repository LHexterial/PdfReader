// Offline. Pass the two public files listed in evidence/WP2/notes.md.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const [html, dataset] = process.argv.slice(2).map(file => readFileSync(file, 'utf8'));
const entities = { gt: '>', lt: '<', quot: '"', amp: '&', '#39': "'" };
const docs = [...html.matchAll(/<code class="editable-code">([\s\S]*?)<\/code>/g)]
  .map(m => m[1].replace(/&(gt|lt|quot|amp|#39);/g, (_, code) => entities[code]));
const rows = JSON.parse(dataset).rows;
const server = await createServer({ configFile: false, appType: 'custom', optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false } });
try {
  const { fromMermaid } = await server.ssrLoadModule('/src/core/plates/mermaid.ts');
  const { readPlate } = await server.ssrLoadModule('/src/core/plates/schema.ts');
  const { flowLayout } = await server.ssrLoadModule('/src/core/plates/flow.ts');
  let drawings = 0, source = 0, arrows = 0;
  function check(name, input, expected) {
    assert.ok(input, name);
    const graph = fromMermaid(input);
    if (expected === null) {
      assert.equal(graph, undefined, name);
      source++;
      return;
    }
    const { plate } = readPlate(JSON.stringify(graph));
    assert.equal(plate?.type, 'flow', name);
    const scene = flowLayout(plate, 420);
    const signature = scene.edges.map(e => [e.from.slice(1) + '>' + e.to.slice(1), e.label, e.dashed ? 'dashed' : ''].filter(Boolean).join(':'));
    assert.deepEqual(signature, expected, name);
    assert.ok(scene.edges.every(e => Number.isFinite(e.angle) && !/NaN|Infinity/.test(e.path)), name);
    drawings++;
    arrows += signature.length;
  }
  // Node numbers follow order of first appearance. A null expectation means show source.
  const examples = new Map([
    [0, ['0>1', '1>2:Yes', '1>3:No']], [2, ['0>1']], [3, []], [5, ['0>1']],
    [7, ['0>1:Link text', '1>2', '2>3:One', '2>4:Two']], [9, []], [11, null], [14, []],
    [70, ['0>1']], [71, null], [74, ['0>1:text']], [75, ['0>1:text']], [76, ['0>1:dashed']],
    [77, ['0>1:text:dashed']], [78, ['0>1']], [81, ['0>1:text', '1>2:text2']],
    [82, ['0>1', '0>2', '1>3', '2>3']], [83, ['0>2', '0>3', '1>2', '1>3']], [88, null], [93, null],
  ]);
  for (const [i, expected] of examples) check('docs ' + i, docs[i], expected);

  // These five dataset rows contain exactly one directed link per nonempty body line.
  // Extract endpoint identifiers independently from the two sides of each arrow.
  for (const i of [0, 1, 2, 3, 4, 5, 8, 9, 13, 16]) {
    const text = rows[i].row.text;
    if (i <= 5 && i !== 3) {
      assert.ok(text.includes('[/'));
      check('paper ' + i, text, null);
      continue;
    }
    const names = new Map();
    function id(key) {
      if (!names.has(key)) names.set(key, String(names.size));
      return names.get(key);
    }
    const expected = text.split('\n').slice(1).filter(s => s.trim()).map(line => {
      const halves = line.split('-->');
      assert.equal(halves.length, 2);
      const from = /^\s*(\w+)/.exec(halves[0])[1];
      const [, label, to] = /^\s*(?:\|([^|]+)\|)?\s*(\w+)/.exec(halves[1]);
      return id(from) + '>' + id(to) + (label ? ':' + label.replaceAll('"', '') : '');
    });
    check('paper ' + i, text, expected);
  }
  console.log({ drawings, source, arrows });
} finally {
  await server.close();
}
