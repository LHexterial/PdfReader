/*
 * The only place where a reply can change a study sheet. Pure: blocks in, blocks out. It is given a temporary sheet's
 * blocks and nothing else, so sheet text has no route to the reader, the notebook, settings or tools. A test fails if
 * this folder imports anything but itself and the notebook's block types.
 * Ported from design/phase32/reference/sheet-apply.mjs; a test compares both.
 */
import { replyContent, SHEET_BLOCK_LIMIT, SHEET_TEXT_LIMIT, sourceText, type SheetBlock } from './model';
import { fenceLine, plateInfo, splitBlocks, type SheetOp } from './stream';

/** A change to the reader's own words, as set text. It waits for a proof sheet; an empty `after` asks to remove the block. */
export interface HeldChange {
  id: string; before: string; after: string;
  /** What the block becomes once the reader approves, with its citations. Without it the block goes. */
  to?: ReplyContent;
}
export type ReplyContent = Pick<SheetBlock, 'kind' | 'text' | 'anchors' | 'sentAt' | 'messageId'>;

export interface ApplyOptions {
  newId: () => string;
  /** When the question was sent. A block the reader edited since is never overwritten. */
  before?: number;
  /** When the question was sent, for the blocks it writes. Without it they never go out again. */
  sentAt?: number;
  /** The message that writes them, so a kept block leads back to its conversation. */
  messageId?: string;
  /** Ties one block's citations to the supplied sources. `over` is the block this text replaces. */
  bind?: (text: string, over?: SheetBlock) => { text: string; anchors: NonNullable<SheetBlock['anchors']> };
  /** The reply goes on where an earlier one stopped, so what it repeats is left out. */
  continuing?: boolean;
  limit?: number;
}

// A fence counts until the line that names its kind is complete.
function figure(block: string) {
  if (block.startsWith('$$')) return true;
  const info = fenceLine.exec(block.split('\n', 1)[0])?.[2].trim();
  return info !== undefined && (!block.includes('\n') || plateInfo.test(info) || /^mermaid$/i.test(info));
}
/** Half a formula or figure isn't one. It appears once it is whole, and never when the reply stops inside it. */
export function withoutHalfFigure(op: SheetOp): SheetOp {
  if (op.op !== 'add' || op.done) return op;
  const { blocks, open } = splitBlocks(op.text);
  return open && figure(blocks.at(-1)!) ? { ...op, text: op.text.slice(0, op.text.lastIndexOf(blocks.at(-1)!)) } : op;
}

const bare = (text: string) => text.replace(/\s*\[(?:s\d|p\.)[^\]]*\]/g, '').replace(/^#+ /, '').trim();

/** New and changed blocks get their place and clock from `revise`, which every change to a sheet goes through. */
export function applySheet(
  sheet: { blocks: SheetBlock[]; kept?: boolean },
  ops: readonly SheetOp[],
  { newId, before = Infinity, sentAt, messageId, bind = text => ({ text, anchors: [] }), continuing, limit = SHEET_BLOCK_LIMIT }: ApplyOptions,
): { blocks: SheetBlock[]; title?: string; held: HeldChange[]; refused?: 'kept'; full?: true } {
  // A kept sheet is a notebook page. Only the reviewed notebook tools may change one.
  if (sheet.kept) return { blocks: sheet.blocks, held: [], refused: 'kept' };
  const blocks = [...sheet.blocks];
  const held: HeldChange[] = [];
  const last = new Map<string, string>();
  const theirs = (block: SheetBlock) => block.author === 'reader' || block.edited > before;
  const content = (text: string, over?: SheetBlock) => {
    const { text: bound, anchors } = bind(text, over);
    return { ...replyContent(bound), anchors, ...(sentAt !== undefined && { sentAt }), ...(messageId && { messageId }) };
  };
  let size = blocks.reduce((n, block) => n + block.text.length, 0);
  let full = false;
  const known = continuing ? sheet.blocks.map(block => bare(sourceText(block))) : [];
  let title: string | undefined;
  for (const op of ops) {
    if (op.op === 'open') { title = op.title; continue; }
    if (op.op === 'add') {
      const added: SheetBlock[] = [];
      const texts = splitBlocks(op.text).blocks;
      for (const [i, text] of texts.entries()) {
        const said = known.length ? bare(text) : '';
        if (said && known.some(old => old === said || (!op.done && i === texts.length - 1 && old.startsWith(said)))) continue;
        const end = blocks.at(-1);
        // The paragraph the last reply was cut off in, now whole.
        if (said && end && !op.after && !added.length && end === sheet.blocks.at(-1) && !theirs(end)
          && end.kind !== 'heading' && known.at(-1) && said.startsWith(known.at(-1)!)) {
          size += text.length - end.text.length;
          if (full ||= size > SHEET_TEXT_LIMIT) break;
          blocks[blocks.length - 1] = { ...end, ...content(text, end) };
          continue;
        }
        size += text.length;
        // Said, never silent. Nothing after it goes on either, or the sheet would have a gap in it.
        if (full ||= blocks.length + added.length >= limit || size > SHEET_TEXT_LIMIT) break;
        added.push({ ...content(text), id: newId(), author: 'ai', edited: 0, order: 0, updatedAt: 0 });
      }
      // Several additions after one block keep the order they were written in.
      const anchor = op.after && (last.get(op.after) ?? op.after);
      const spot = anchor ? blocks.findIndex(block => block.id === anchor) : -1;
      blocks.splice(spot < 0 ? blocks.length : spot + 1, 0, ...added);
      if (op.after && added.length) last.set(op.after, added.at(-1)!.id);
      continue;
    }
    const at = blocks.findIndex(block => block.id === op.id);
    const text = op.op === 'replace' ? op.text.trim() : '';
    if (at < 0 || (op.op === 'replace' && !text)) continue;
    const block = blocks[at];
    if (theirs(block)) {
      const to = text ? content(text, block) : undefined;
      held.push({ id: op.id, before: sourceText(block), after: to ? sourceText(to) : '', ...(to && { to }) });
    }
    else if (op.op === 'remove') blocks.splice(at, 1);
    else if ((size += text.length - block.text.length) > SHEET_TEXT_LIMIT) full = true;
    else blocks[at] = { ...block, ...content(text, block) };
  }
  return { blocks, title, held, ...(full && { full }) };
}

/**
 * What happens to sheet text written in a round that also called tools. A lookup is followed by another round, so its
 * text was a draft. After a reader change or a proposal no round follows, so its text is the answer.
 */
export function roundText(kind: 'none' | 'read' | 'view' | 'propose', more: boolean) {
  return kind === 'none' || !more ? 'commit' : 'draft';
}

/** What of the sheet may go out. Blocks from before a cutoff stay on the device until the reader shares them again. */
export function shareable<T extends Pick<SheetBlock, 'author' | 'edited' | 'sentAt'>>(sheet: { blocks: T[] }, cutoff: number) {
  return sheet.blocks.filter(block => block.sentAt === undefined
    ? block.author === 'reader' && block.edited > cutoff : block.sentAt > cutoff);
}
