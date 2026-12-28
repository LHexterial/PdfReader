/*
 * Phase 33 reference: how a reply edits a study sheet. Directives are lines in ordinary streamed text, so every text
 * model can write them and nothing waits for a closing bracket. Port to src/core/sheet/stream.ts.
 *
 *   @@sheet Title        opens a new sheet, or renames the open one
 *   @@add                adds blocks at the end        @@add after b3
 *   @@replace b3         one block                     @@remove b3
 *   @@end                back to the conversation
 *
 * A directive counts only at the start of a line, outside a code fence. Everything before the first and after @@end is
 * the answer in the chat. An id the sheet doesn't have is reported and skipped; its text goes to the end of the sheet.
 */
const DIRECTIVE = /^@@(sheet|add|replace|remove|end)\b[ \t]*(.*)$/;

/** Splits set text into blocks: a heading, a fence, a display formula, a table, a list or a paragraph each. */
export function splitBlocks(text) {
  const blocks = [];
  let lines = [], fence = '', math = false;
  const close = () => { const block = lines.join('\n').trim(); if (block) blocks.push(block); lines = []; };
  for (const line of text.split('\n')) {
    const mark = /^ {0,3}(`{3,})/.exec(line)?.[1];
    if (fence) { lines.push(line); if (mark && mark.length >= fence.length && !line.trim().slice(mark.length)) { fence = ''; close(); } continue; }
    if (math) { lines.push(line); if (line.includes('$$')) { math = false; close(); } continue; }
    if (mark) { close(); fence = mark; lines.push(line); continue; }
    if (/^\s*\$\$/.test(line) && (line.match(/\$\$/g).length === 1)) { close(); math = true; lines.push(line); continue; }
    if (/^#{1,3} /.test(line)) { close(); lines.push(line); close(); continue; }
    if (!line.trim()) { close(); continue; }
    lines.push(line);
  }
  const open = !!fence || math;
  close();
  return { blocks, open };
}

export function createSheetStream({ has = () => false } = {}) {
  let buffer = '', fence = '', op, chat = '', ended = false;
  const ops = [], problems = [];
  const write = line => {
    const mark = /^ {0,3}(`{3,})(.*)$/.exec(line);
    if (mark) fence = !fence ? mark[1] : mark[1].length >= fence.length && !mark[2].trim() ? '' : fence;
  };
  function line(value) {
    const match = !fence && DIRECTIVE.exec(value);
    if (!match) {
      write(value);
      if (op) op.text += value + '\n'; else chat += value + '\n';
      return;
    }
    const [, name, rest] = match;
    if (op) op.done = true;
    op = undefined;
    if (name === 'end') return;
    if (name === 'sheet') { ops.push({ op: 'open', title: rest.trim().slice(0, 160), done: true }); op = { op: 'add', text: '', done: false }; ops.push(op); return; }
    const id = /\b(b\d+)\b/.exec(rest)?.[1];
    if (id && !has(id)) problems.push(id);
    if (name === 'remove') { if (id && has(id)) ops.push({ op: 'remove', id, done: true }); return; }
    op = name === 'replace' && id && has(id) ? { op: 'replace', id, text: '', done: false }
      : { op: 'add', after: id && has(id) ? id : undefined, text: '', done: false };
    ops.push(op);
  }
  return {
    push(chunk) {
      if (ended) return;
      buffer += chunk;
      let at;
      while ((at = buffer.indexOf('\n')) >= 0) { line(buffer.slice(0, at).replace(/\r$/, '')); buffer = buffer.slice(at + 1); }
    },
    /** `complete` is false when the reply was stopped or cut off: the last block stays, marked unfinished. */
    end(complete = true) {
      if (ended) return;
      if (buffer) line(buffer);
      buffer = '';
      ended = true;
      if (op && complete) op.done = true;
    },
    read() {
      // A half-received line that may still become a directive is never shown.
      const tail = buffer && !(!fence && /^@@?/.test(buffer)) ? buffer : '';
      const live = ops.map(item => item === op ? { ...item, text: item.text + tail } : { ...item });
      return { ops: live.filter(item => item.op !== 'add' || item.text.trim()), chat: (op ? chat : chat + tail).trim(), problems: [...problems] };
    },
  };
}
