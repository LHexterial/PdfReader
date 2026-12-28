/*
 * Phase 33 reference: the only place where a reply can change a sheet. Pure: blocks in, blocks out. It is given a
 * temporary sheet's blocks and nothing else, so sheet text has no route to the reader, the notebook, settings or tools.
 * Port to src/core/sheet/apply.ts, and keep its imports to the sheet's own model.
 */
import { splitBlocks } from './sheet-stream.mjs';

/**
 * sheet: { kept, blocks: [{ id, text, author: 'ai' | 'reader', edited, sources }] }
 * ops: from createSheetStream().read().ops. before: when the question was sent; a block edited since is never overwritten.
 * Returns { blocks, title, held, full }. `full` when text was left out for the limit. `held` are changes to the reader's own words, for a proof sheet.
 */
export function applySheet(sheet, ops, { before = Infinity, newId, sources = [], limit = 300 } = {}) {
  // A kept sheet is a notebook page. Only the reviewed notebook tools may change one.
  if (sheet.kept) return { blocks: sheet.blocks, held: [], refused: 'kept' };
  let blocks = [...sheet.blocks], title, full = false;
  const held = [], last = new Map();
  const own = block => block.author === 'reader' || block.edited > before;
  const make = text => ({ id: newId(), text, author: 'ai', edited: 0, sources });
  for (const op of ops) {
    if (op.op === 'open') { title = op.title; continue; }
    const at = op.id ? blocks.findIndex(block => block.id === op.id) : -1;
    if (op.op === 'add') {
      const texts = splitBlocks(op.text).blocks, room = Math.max(0, limit - blocks.length);
      // Said, never silent: the app shows that the sheet is full.
      if (texts.length > room) full = true;
      const added = texts.slice(0, room).map(make);
      // Several additions after one block keep the order they were written in.
      const anchor = last.get(op.after) ?? op.after, spot = anchor ? blocks.findIndex(block => block.id === anchor) : -1;
      blocks.splice(spot < 0 ? blocks.length : spot + 1, 0, ...added);
      if (op.after && added.length) last.set(op.after, added.at(-1).id);
    } else if (at < 0 || (op.op === 'replace' && !op.text.trim())) continue;
    else if (own(blocks[at])) held.push({ id: op.id, before: blocks[at].text, after: op.op === 'remove' ? '' : op.text.trim() });
    else if (op.op === 'remove') blocks.splice(at, 1);
    else blocks[at] = { ...blocks[at], text: op.text.trim(), sources };
  }
  return { blocks, title, held, ...(full && { full }) };
}

/**
 * What happens to sheet text written in a round that also called tools. A lookup is followed by another round, so its text
 * was a draft. After a reader change or a proposal no round follows, so its text is the answer.
 */
export function roundText(kind, more) {
  return kind === 'none' || !more ? 'commit' : 'draft';
}

/** What of the sheet may go out. Blocks from before a cutoff stay on the device until the reader shares them again. */
export function shareable(sheet, cutoff) {
  return sheet.blocks.filter(block => block.sentAt === undefined ? block.author === 'reader' && block.edited > cutoff : block.sentAt > cutoff);
}
