// Pure, and the only thing apply.ts knows about a sheet: from the notebook it takes types and nothing else.
import type { Block, Content, NotebookPage } from '../notebook/model';

export interface SheetBlock extends Block {
  /** 'reader' once the reader has written or edited it. A reply never changes the reader's words. */
  author: 'ai' | 'reader';
  /** When the reader last edited it, or 0. */
  edited: number;
  /** When the question that wrote it was sent. */
  sentAt?: number;
}

/** A temporary sheet. It has a page's clocks and deleted blocks, so two windows can write one sheet and lose nothing. */
export interface Sheet extends Omit<NotebookPage, 'documentId' | 'deletedAt' | 'blocks'> {
  documentId: string;
  conversationId?: string;
  blocks: SheetBlock[];
  state: 'open' | 'aside' | 'closed';
  unfinished?: boolean;
  createdAt: number;
  /** When the reader last had it open. It expires `SHEET_DAYS` later. */
  usedAt: number;
}

export const SHEET_BLOCK_LIMIT = 300;
export const SHEET_TEXT_LIMIT = 200_000;
export const SHEET_DAYS = 30;
export const SHEET_COUNT = 20;

/** Anything the reader or a reply has put on it. A sheet opened and left untouched isn't kept. */
export const written = ({ title, blocks }: Pick<Sheet, 'title' | 'blocks'>) => !!title || blocks.some(b => !b.deleted);

export const isFull = (blocks: readonly Pick<Content, 'text'>[]) =>
  blocks.length > SHEET_BLOCK_LIMIT || blocks.reduce((n, b) => n + b.text.length, 0) > SHEET_TEXT_LIMIT;

export const expiresAt = (sheet: Pick<Sheet, 'usedAt'>) => sheet.usedAt + SHEET_DAYS * 86_400_000;

/**
 * The notebook block for one block of a reply. A lone # or ## line is a heading; anything else, a whole list or table
 * included, stays one block of set text, as an answer kept in the notebook does.
 */
export function replyContent(text: string): Pick<Content, 'kind' | 'text'> {
  const heading = /^#{1,2} ([^\n]+)$/.exec(text);
  return heading ? { kind: 'heading', text: heading[1].trim() } : { kind: 'answer', text };
}

/** A block as set text: what the model reads, and what a proof sheet compares. */
export function sourceText({ kind, text }: Pick<Content, 'kind' | 'text'>) {
  if (kind === 'heading') return '## ' + text;
  if (kind === 'list') return '- ' + text;
  if (kind === 'quote') return '> ' + text.replaceAll('\n', '\n> ');
  return text;
}

/** One block as the notebook keeps it. `origin` is the paper whose conversation wrote it. */
export function toNotebookBlock({ author: _author, edited: _edited, sentAt: _sentAt, ...block }: SheetBlock, documentId: string): Block {
  return block.messageId ? { ...block, origin: block.origin ?? documentId } : block;
}

/** The id a sheet has as a notebook page. */
export const pageIdOf = (sheetId: string) => 'sheet-' + sheetId;

/**
 * The notebook page a kept sheet becomes. Its id and clocks come from the sheet, so keeping it again after a failure
 * finds the same page and never overwrites a later edit there. It has no documentId, because the notebook looks up a
 * paper's own page by that; the paper stays known through each block's anchors and conversation.
 */
export function toNotebookPage(sheet: Sheet): NotebookPage {
  const { id, title, titleAt, updatedAt, documentId } = sheet;
  return { id: pageIdOf(id), title, titleAt, updatedAt,
    blocks: sheet.blocks.filter(b => !b.deleted).map(b => toNotebookBlock(b, documentId)) };
}
