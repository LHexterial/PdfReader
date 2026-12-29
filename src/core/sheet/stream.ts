/*
 * How a reply edits a study sheet. Directives are lines in ordinary streamed text, so every text model can write them
 * and nothing waits for a closing bracket. Ported from design/phase32/reference/sheet-stream.mjs; a test compares both.
 *
 *   @@sheet Title        opens a new sheet, or renames the open one
 *   @@add                adds blocks at the end        @@add after b3
 *   @@replace b3         one block                     @@remove b3
 *   @@end                back to the conversation
 *
 * A directive counts only at the start of a line, outside a code fence. Everything before the first and after @@end is
 * the answer in the chat. An id the sheet doesn't have is reported and skipped; its text goes to the end of the sheet.
 *
 * Real models vary the form, and no text of theirs may be lost for it. Text on the same line as a directive is the
 * block's first line. A bare @@sheet before a change to the open sheet changes nothing. A ```sheet fence around the
 * directives is only a wrapper. An empty @@replace is not a removal. A directive cut off by a stop is dropped, because
 * `@@remove b1` may have been `@@remove b12`.
 */
export type SheetOp =
  | { op: 'open'; title: string; done: boolean }
  | { op: 'add'; after?: string; text: string; done: boolean }
  | { op: 'replace'; id: string; text: string; done: boolean }
  | { op: 'remove'; id: string; done: boolean };
type TextOp = Extract<SheetOp, { text: string }>;

const DIRECTIVE = /^@@(sheet|add|replace|remove|end)\b[ \t]*(.*)$/;
const WORDS = ['@@sheet', '@@add', '@@replace', '@@remove', '@@end'];
// Backticks within an info string disqualify the opener. Only the optional JSON
// hint opts a decorated plate fence into drawing and automatic correction.
export const fenceLine = /^ {0,3}(`{3,})([^`]*)$/;
export const plateInfo = /^plate(?:[ \t]+json)?$/i;
const WRAPPER = /^ {0,3}(`{3,})[ \t]*sheet[ \t]*$/i;

const cutOff = (line: string) => /^@@remove\b/.test(line)
  || (line !== '@@end' && WORDS.some(word => word.startsWith(line)));

/** Splits set text into blocks: a heading, a fence, a display formula, a table, a list or a paragraph each. */
export function splitBlocks(text: string) {
  const blocks: string[] = [];
  let lines: string[] = [];
  let fence = '';
  let math = false;
  const close = () => {
    const block = lines.join('\n').trim();
    if (block) blocks.push(block);
    lines = [];
  };
  for (const line of text.split('\n')) {
    const [, mark, rest] = fenceLine.exec(line) ?? [];
    if (fence) {
      lines.push(line);
      if (mark && mark.length >= fence.length && !rest.trim()) { fence = ''; close(); }
    } else if (math) {
      lines.push(line);
      if (line.includes('$$')) { math = false; close(); }
    } else if (mark) {
      close();
      fence = mark;
      lines.push(line);
    } else if (/^\s*\$\$/.test(line) && line.split('$$').length === 2) {
      close();
      math = true;
      lines.push(line);
    } else if (/^#{1,3} /.test(line)) {
      close();
      lines.push(line);
      close();
    } else if (line.trim()) lines.push(line);
    else close();
  }
  const open = !!fence || math;
  close();
  return { blocks, open };
}

/** `has` tells which block ids the open sheet had when the question was sent. */
export function createSheetStream({ has = () => false }: { has?: (id: string) => boolean } = {}) {
  let buffer = '';
  let fence = '';
  let wrapper = '';
  let chat = '';
  let ended = false;
  let op: TextOp | undefined;
  // A ```sheet line waits here until the next line shows whether it wraps directives.
  let held: string | undefined;
  const ops: SheetOp[] = [];
  const problems: string[] = [];

  const text = (value: string) => {
    const [, mark, rest] = fenceLine.exec(value) ?? [];
    if (mark && !fence) fence = mark;
    else if (mark && mark.length >= fence.length && !rest.trim()) fence = '';
    if (op) op.text += value + '\n';
    else chat += value + '\n';
  };
  const begin = (next: TextOp) => { op = next; ops.push(next); };
  const finish = () => { if (op) op.done = true; op = undefined; };

  function line(value: string) {
    const match = fence ? null : DIRECTIVE.exec(value);
    if (held !== undefined) {
      const start = held;
      held = undefined;
      if (match) wrapper = WRAPPER.exec(start)![1];
      else text(start);
    }
    if (!fence && !wrapper && WRAPPER.test(value)) { held = value; return; }
    if (!fence && wrapper && /^ {0,3}`{3,}[ \t]*$/.test(value) && value.trim().length >= wrapper.length) {
      wrapper = '';
      finish();
      return;
    }
    if (!match) { text(value); return; }
    const [, name, tail] = match;
    const rest = tail.trim();
    finish();
    if (name === 'end') { if (rest) text(rest); return; }
    if (name === 'sheet') {
      if (rest || !has('b1')) ops.push({ op: 'open', title: rest.slice(0, 160), done: true });
      begin({ op: 'add', text: '', done: false });
      return;
    }
    // `after b3` and `b3` name a block. Anything behind them, or in their place, is the block's text.
    const named = (name === 'add'
      ? /^(?:after[ \t]+\[?(b\d+)\b\]?[ \t]*:?|\[?(b\d+)\]?[ \t]*$)/
      : /^\[?(b\d+)\b\]?[ \t]*:?/).exec(tail);
    const id = named?.[1] ?? named?.[2];
    const first = tail.slice(named?.[0].length ?? 0).trim();
    const known = id && has(id) ? id : undefined;
    if (id && !known) problems.push(id);
    if (name === 'remove') { if (known) ops.push({ op: 'remove', id: known, done: true }); return; }
    begin(name === 'replace' && known
      ? { op: 'replace', id: known, text: '', done: false }
      : { op: 'add', after: known, text: '', done: false });
    if (first) text(first);
  }

  return {
    push(chunk: string) {
      if (ended) return;
      buffer += chunk;
      let at: number;
      while ((at = buffer.indexOf('\n')) >= 0) {
        const next = buffer.slice(0, at).replace(/\r$/, '');
        buffer = buffer.slice(at + 1);
        line(next);
      }
    },
    /** `complete` is false when the reply was stopped or cut off: the last block stays, marked unfinished. */
    end(complete = true) {
      if (ended) return;
      if (buffer && (complete || fence || !cutOff(buffer))) line(buffer);
      buffer = '';
      if (held !== undefined) { const start = held; held = undefined; text(start); }
      ended = true;
      if (op && complete) op.done = true;
    },
    read() {
      // A half-received line that may still become a directive is never shown.
      const waiting = !fence && /^(?:@@?| {0,3}`{3,}[ \t]*sheet)/i.test(buffer);
      const tail = waiting ? '' : buffer;
      return {
        ops: ops.map(item => item === op ? { ...item, text: op.text + tail } : { ...item })
          .filter(item => item.op !== 'add' || item.text.trim()) as SheetOp[],
        chat: (op ? chat : chat + tail).trim(),
        problems: [...problems],
      };
    },
  };
}
