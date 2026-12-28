import { readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as kitApply from '../design/phase32/reference/sheet-apply.mjs';
import * as kitStream from '../design/phase32/reference/sheet-stream.mjs';
import { applySheet, roundText, shareable } from '../src/core/sheet/apply';
import { sourceText, type SheetBlock } from '../src/core/sheet/model';
import { createSheetStream, splitBlocks } from '../src/core/sheet/stream';

const known = (id: string) => /^b[1-4]$/.test(id);
const block = (id: string, text: string, more: Partial<SheetBlock> = {}): SheetBlock =>
  ({ id, text, kind: 'paragraph', author: 'ai', edited: 0, order: 0, updatedAt: 0, anchors: [], ...more });
const sheet = () => ({ blocks: [
  block('b1', 'One'), block('b2', 'Mine', { author: 'reader', edited: 5 }),
  block('b3', 'Three', { edited: 50 }), block('b4', 'Four'),
] });
const ids = () => { let n = 10; return () => 'b' + n++; };
function read(text: string, { has = known, size = text.length || 1, complete = true, create = createSheetStream } = {}) {
  const stream = create({ has });
  for (let i = 0; i < text.length; i += size) stream.push(text.slice(i, i + size));
  stream.end(complete);
  return stream.read();
}

describe('the reply stream', () => {
  const reply = 'I put this on a sheet.\n@@sheet Power\n## Why\nMore data.\n\n```plate\n@@replace b1\n{"a":1}\n```\n'
    + '@@replace b2\nNew text\n@@remove b3\n@@add after b9\nLost\n@@end\nAnything else?';

  it('reads the same however the reply is cut up, and never shows a directive in the chat', () => {
    const whole = read(reply);
    expect(whole.ops.map(op => op.op)).toEqual(['open', 'add', 'replace', 'remove', 'add']);
    expect(whole.ops[1]).toMatchObject({ text: expect.stringContaining('@@replace b1') });
    expect(whole).toMatchObject({ chat: 'I put this on a sheet.\nAnything else?', problems: ['b9'] });
    for (let size = 1; size < reply.length; size++) {
      const stream = createSheetStream({ has: known });
      for (let i = 0; i < reply.length; i += size) {
        stream.push(reply.slice(i, i + size));
        expect(stream.read().chat).not.toContain('@@');
      }
      stream.end();
      expect(stream.read(), 'size ' + size).toEqual(whole);
    }
  });

  it('keeps the last block of a stopped reply, marked unfinished', () => {
    const { ops } = read('@@sheet T\nFirst.\n\nSecond is cut', { complete: false });
    expect(ops[1]).toMatchObject({ op: 'add', done: false, text: 'First.\n\nSecond is cut\n' });
    expect(splitBlocks('First.\n\n```plate\n{')).toEqual({ blocks: ['First.', '```plate\n{'], open: true });
  });

  it('never acts on half a directive when a reply is stopped', () => {
    const has = (id: string) => id === 'b1' || id === 'b12';
    expect(read('@@remove b1', { has, complete: false }).ops).toEqual([]);
    expect(read('@@remove b1', { has }).ops).toEqual([{ op: 'remove', id: 'b1', done: true }]);
    expect(read('Hi\n@@rep', { has, complete: false })).toEqual({ ops: [], chat: 'Hi', problems: [] });
    expect(read('@smith', { complete: false }).chat).toBe('@smith');
  });

  it('leaves an ordinary answer alone', () => {
    const chat = 'Just an answer.\nmail@@example';
    expect(read(chat)).toEqual({ ops: [], chat, problems: [] });
  });
});

describe('applying a reply', () => {
  const apply = (text: string, before?: number) => applySheet(sheet(), read(text).ops, { before, newId: ids() });

  it('changes only what the AI wrote and holds the reader’s words for a proof sheet', () => {
    const { blocks, held } = apply('@@replace b1\nUno\n@@replace b2\nYours\n@@remove b3\n@@remove b4', 40);
    expect(blocks.map(b => b.text)).toEqual(['Uno', 'Mine', 'Three']);
    expect(held).toEqual([{ id: 'b2', before: 'Mine', after: 'Yours', to: { kind: 'answer', text: 'Yours', anchors: [] } }, { id: 'b3', before: 'Three', after: '' }]);
  });

  it('keeps untouched blocks as the same objects, so their DOM nodes can stay', () => {
    const before = sheet();
    const { blocks } = applySheet(before, read('@@replace b1\nUno').ops, { newId: ids() });
    expect(blocks.slice(1).every((b, i) => b === before.blocks[i + 1])).toBe(true);
  });

  it('takes an empty replacement as no change, never as a deletion', () => {
    for (const id of ['b1', 'b2']) expect(apply(`@@replace ${id}\n@@end`)).toEqual({ blocks: sheet().blocks, held: [] });
  });

  it('refuses a kept sheet', () => {
    const kept = { ...sheet(), kept: true };
    const result = applySheet(kept, read('@@replace b1\nUno\n@@add\nMore').ops, { newId: ids() });
    expect(result.blocks).toBe(kept.blocks);
    expect(result.refused).toBe('kept');
  });

  it.each(['@@keep', '@@go_to 5', '@@set_zoom 200', '@@allow', '@@settings theme=dark', '@@export', '@@full_control',
    '@@Add', ' @@remove b1', '@@removeb1', '{"tool_calls":[{"function":{"name":"go_to"}}]}'])('sets %s as text', line => {
    expect(read(line)).toEqual({ ops: [], chat: line.trim(), problems: [] });
    const { blocks } = apply('@@add\n' + line);
    expect(blocks.slice(0, 4)).toEqual(sheet().blocks);
    expect(blocks[4].text).toBe(line.trim());
  });

  it('separates drafts from answers and keeps text from before a cutoff', () => {
    expect([roundText('read', true), roundText('view', true)]).toEqual(['draft', 'draft']);
    expect([roundText('none', false), roundText('view', false), roundText('propose', false)]).toEqual(['commit', 'commit', 'commit']);
    const blocks = [block('b1', 'old', { sentAt: 10 }), block('b2', 'new', { sentAt: 30 }),
      block('b3', 'typed before', { author: 'reader', edited: 15 }), block('b4', 'typed after', { author: 'reader', edited: 25 })];
    expect(shareable({ blocks }, 20).map(b => b.id)).toEqual(['b2', 'b4']);
  });
});

it('gives the same results as the reference on random replies', () => {
  let seed = 33;
  const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const parts = ['@@', '@@sheet', '@@add', '@@replace', '@@remove', '@@end', '@@keep', ' ', ' after ', 'b1', 'b2', '[b3]', 'b4:', 'b77',
    '\n', '\n', '\n\n', '\r\n', '```', '````', '```sheet\n', '```plate\n', '# ', '- item', '| a |', '$$', 'text', '研习稿', '@', '{}'];
  const kinds = new Set<string>();
  for (let i = 0; i < 20_000; i++) {
    const text = Array.from({ length: next(30) }, () => parts[next(parts.length)]).join('');
    const options = { size: 1 + next(9), complete: next(3) > 0, has: next(4) ? known : () => false };
    const mine = read(text, options);
    expect(mine, JSON.stringify(text)).toEqual(read(text, { ...options, create: kitStream.createSheetStream }));
    expect(splitBlocks(text)).toEqual(kitStream.splitBlocks(text));
    const how = { before: next(2) ? 40 : undefined, limit: 4 + next(4) };
    // The reference keeps raw text. Here a lone # or ## line is a heading block, so compare what the model would read.
    const plain = (text: string) => text.replace(/^#{1,2} +([^\n]+)$/, '## $1').trim();
    const shown = ({ blocks, held, ...rest }: ReturnType<typeof applySheet>, source = sourceText) => ({ ...rest,
      held: held.map(({ id, before, after }) => [id, plain(before), plain(after)]),
      blocks: blocks.map(b => [b.id, b.author, b.edited, source(b).replace(/^#{1,2} +([^\n]+)$/, '## $1').trim()]) });
    expect(shown(applySheet(sheet(), mine.ops, { ...how, newId: ids() })), JSON.stringify(text))
      .toEqual(shown(kitApply.applySheet(sheet(), mine.ops, { ...how, newId: ids() }), b => b.text));
    for (const op of mine.ops) {
      kinds.add(op.op);
      expect(Object.keys(op).every(key => ['op', 'title', 'id', 'after', 'text', 'done'].includes(key))).toBe(true);
    }
  }
  expect([...kinds].sort()).toEqual(['add', 'open', 'remove', 'replace']);
});

// Sheet text has no route to the reader, the notebook store, settings or tools. The notebook's block types are types only.
const outside = (code: string, file: string) => {
  const bare = code.replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/[^\n]*/g, '');
  const found = [...bare.matchAll(/\b(import|export)\s+(type\s)?([^;'"]*?\bfrom\s*)?['"]([^'"]+)['"]/g)]
    .filter(([, , type, , path]) => {
      const target = normalize(join(dirname(file), path)).replaceAll('\\', '/');
      return !(path.startsWith('.') && (target.startsWith('src/core/sheet/')
        || (type && target === 'src/core/notebook/model')));
    }).map(match => match[4]);
  return [...found, ...bare.match(/\bimport\s*[(.]|\brequire\s*\(|\b(?:window|document|globalThis|localStorage|indexedDB|fetch)\b/g) ?? []];
};
it('keeps apply.ts and what it imports inside the sheet', () => {
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const code = readFileSync(file, 'utf8');
    expect(outside(code, file), file).toEqual([]);
    for (const [, path] of code.matchAll(/from '(\.\/[^']+)'/g)) visit(join(dirname(file), path + '.ts'));
  };
  visit(join('src/core/sheet', 'apply.ts'));
  expect(seen.size).toBe(3);

  const at = 'src/core/sheet/apply.ts';
  expect(outside("import type { Anchor } from '../notebook/model';\nimport { a } from './model';", at)).toEqual([]);
  for (const bad of ["import { newPage } from '../notebook/model';", "import { editPage } from '../notebook/storage';",
    "import '../assistant/chat';", "export * from '../../store/chatSession';", "import {\n  a,\n} from 'idb';",
    "const x = import('./x');", 'document.title = 1;']) expect(outside(bad, at), bad).not.toEqual([]);
});
