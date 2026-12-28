import type { NormalizedRect } from '../../types';
import { createId } from '../../utils/id';

export interface Anchor {
  documentId: string;
  name: string;
  page: number;
  rect?: NormalizedRect;
  rotation?: number;
  /** The exact words cited. Versions before Phase 33 drop it and keep the page. */
  quote?: string;
}
export const QUOTE_LIMIT = 1400;

export interface Content {
  assistantAdded?: boolean;
  kind: 'paragraph' | 'heading' | 'list' | 'quote' | 'answer' | 'word';
  text: string;
  detail?: string;
  annotationId?: string;
  vocabId?: string;
  messageId?: string;
  origin?: string;
  anchors?: Anchor[];
}
export interface Block extends Content {
  id: string;
  order: number;
  updatedAt: number;
  deleted?: boolean;
}
export interface NotebookPage {
  id: string;
  title: string;
  documentId?: string;
  updatedAt: number;
  titleAt: number;
  deletedAt?: number;
  blocks: Block[];
}

export function newPage(title: string, documentId?: string): NotebookPage {
  const now = Date.now();
  return { id: documentId ? 'pdf-' + documentId : createId(), title, documentId, titleAt: now, updatedAt: now, blocks: [] };
}

export function block(content: Content): Block {
  return { ...content, id: createId(), updatedAt: Date.now(), order: 0 };
}

export function textBlock(text: string) {
  if (/^#{1,2} /.test(text)) return block({ kind: 'heading', text: text.replace(/^#+ /, '') });
  if (/^[-*] /.test(text)) return block({ kind: 'list', text: text.slice(2) });
  if (/^> /.test(text)) return block({ kind: 'quote', text: text.slice(2) });
  return block({ kind: 'paragraph', text });
}

const compare = (a: Block, b: Block) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
export function visible<B extends Block>(page: { blocks: B[] }) {
  return page.blocks.filter(b => !b.deleted).sort(compare);
}

// Unchanged blocks keep their own clocks. Deletions travel with the page, including through old backups.
export function revise<P extends NotebookPage>(page: P, items: P['blocks'], title = page.title): P {
  if (items.length > 2000) throw new RangeError('Notebook page full');
  const now = Math.max(Date.now(), page.updatedAt + 1);
  const old = new Map(page.blocks.map(b => [b.id, b]));
  const blocks = items.map((item, i) => {
    const prior = old.get(item.id);
    old.delete(item.id);
    if (item === prior && item.order === i) return item;
    return { ...item, order: i, updatedAt: now, deleted: false };
  });
  for (const prior of old.values()) blocks.push(prior.deleted ? prior :
    { kind: 'paragraph', text: '', id: prior.id, updatedAt: now, deleted: true, order: prior.order });
  return { ...page, title, titleAt: title === page.title ? page.titleAt : now, updatedAt: now, blocks };
}

export function removePage(page: NotebookPage): NotebookPage {
  const now = Math.max(Date.now(), page.updatedAt + 1);
  return { ...page, title: '', updatedAt: now, deletedAt: now, blocks: [] };
}

const str = (x: unknown): x is string => typeof x === 'string';
const stamp = (x: unknown): x is number => Number.isSafeInteger(x) && Number(x) >= 0 && Number(x) < Number.MAX_SAFE_INTEGER;

function anchors(raw: unknown): Anchor[] | undefined {
  if (!Array.isArray(raw)) return;
  return raw.slice(0, 64).flatMap(a => {
    if (!a || !str(a.documentId) || !str(a.name) || !Number.isSafeInteger(a.page) || a.page < 1) return [];
    const r = a.rect;
    const rect = r && [r.x, r.y, r.width, r.height].every(v => Number.isFinite(v) && v >= 0 && v <= 1)
      ? { x: r.x, y: r.y, width: r.width, height: r.height } : undefined;
    // The quote comes first: between equal clocks mergeBlocks keeps the greater JSON, so a copy that lost it never wins.
    const quote = str(a.quote) ? a.quote.slice(0, QUOTE_LIMIT).replace(/[\uD800-\uDBFF]$/, '') : '';
    return [{ ...(quote && { quote }), documentId: a.documentId, name: a.name, page: a.page, rect,
      rotation: [0, 90, 180, 270].includes(a.rotation) ? a.rotation : undefined }];
  });
}

// Allowlist backup fields. Never pass chat payloads, tool calls or image attachments through sync.
export function cleanPages(raw: unknown): NotebookPage[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap(p => {
    if (!p || !str(p.id) || !p.id || !str(p.title) || !stamp(p.updatedAt) || !stamp(p.titleAt) || !Array.isArray(p.blocks)) return [];
    const blocks: Block[] = p.blocks.flatMap((b: Block) => {
      if (!b || !str(b.id) || !b.id || !str(b.text) || !Number.isFinite(b.order) || !stamp(b.updatedAt)
        || !['heading', 'paragraph', 'quote', 'word', 'answer', 'list'].includes(b.kind)) return [];
      const result: Block = { id: b.id, text: b.text, kind: b.kind, order: b.order, updatedAt: b.updatedAt,
        deleted: b.deleted === true, anchors: anchors(b.anchors) };
      for (const key of ['detail', 'annotationId', 'vocabId', 'messageId', 'origin'] as const)
        if (str(b[key])) result[key] = b[key];
      if (b.assistantAdded === true) result.assistantAdded = true;
      return [result];
    });
    return [{ id: p.id, title: p.title, documentId: str(p.documentId) ? p.documentId : undefined,
      titleAt: p.titleAt, updatedAt: p.updatedAt, deletedAt: stamp(p.deletedAt) ? p.deletedAt : undefined, blocks }];
  });
}

/** The latest version of each block, in order. */
export function mergeBlocks<B extends Block>(items: B[]): B[] {
  const blocks = new Map<string, B>();
  for (const item of items) {
    const prev = blocks.get(item.id);
    if (!prev || item.updatedAt > prev.updatedAt || (item.updatedAt === prev.updatedAt &&
      (item.deleted !== prev.deleted ? item.deleted : JSON.stringify(item) > JSON.stringify(prev)))) blocks.set(item.id, item);
  }
  return [...blocks.values()].sort(compare);
}

export function mergePages(a: NotebookPage[], b: NotebookPage[]) {
  const merged = new Map<string, NotebookPage>();
  for (const page of cleanPages([...a, ...b])) {
    const other = merged.get(page.id);
    const deletedAt = Math.max(page.deletedAt ?? 0, other?.deletedAt ?? 0);
    const blocks = mergeBlocks([...(other?.blocks ?? []), ...page.blocks].filter(item => item.updatedAt > deletedAt));
    const title = other && (other.titleAt > page.titleAt || (other.titleAt === page.titleAt && other.title > page.title)) ? other : page;
    const updatedAt = Math.max(page.updatedAt, other?.updatedAt ?? 0);
    merged.set(page.id, { ...title, title: deletedAt >= updatedAt ? '' : title.title, updatedAt,
      deletedAt: deletedAt || undefined, blocks });
  }
  return [...merged.values()].sort((x, y) => x.id < y.id ? -1 : x.id > y.id ? 1 : 0);
}

export const active = (p: NotebookPage) => !p.deletedAt || p.updatedAt > p.deletedAt;

export function markdown(page: NotebookPage, format: 'markdown' | 'obsidian' | 'outline' = 'markdown') {
  const lines = visible(page).map(b => {
    const refs = (b.anchors ?? []).map(a => '(' + a.name + ', p. ' + a.page + ')').join(' ');
    const text = format === 'obsidian' ? b.text : b.text.replace(/\[\[([^\]]+)\]\]/g, '$1');
    const line = b.kind === 'word' ? '**' + text + '** — ' + (b.detail ?? '')
      : b.kind === 'quote' ? '> ' + text.replaceAll('\n', '\n> ') + (b.detail ? '\n\n' + b.detail : '')
      : b.kind === 'heading' ? '## ' + text : b.kind === 'list' ? '- ' + text
      : b.kind === 'answer' ? '*AI-assisted*\n\n' + text : text;
    const value = line + (refs ? ' ' + refs : '');
    return format === 'outline' ? '- ' + value.replace(/^(## |- )/, '').replaceAll('\n', '\n  ') : value;
  });
  return '# ' + page.title + '\n\n' + lines.join(format === 'outline' ? '\n' : '\n\n') + '\n';
}
