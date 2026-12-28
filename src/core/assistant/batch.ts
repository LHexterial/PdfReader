import type { OpenDocument } from '../../store/readerState';
import { createId } from '../../utils/id';
import type { Source } from './document';
import type { Miss } from './grounding';
import { preview, resolveCall, type Proposal } from './proposal';

export interface BatchItem {
  id: string;
  source: Source;
  kind: 'annotation' | 'bookmark' | 'paragraph' | 'list' | 'heading' | 'quote';
  text: string;
  mark?: Proposal;
}

export interface Batch {
  id: string;
  instance: number;
  documentId: string;
  items: (BatchItem | null)[];
}

// What the model may be told about its own suggestions: they came from it, so nothing new leaves.
export function outline(batch: Batch, ids?: ReadonlySet<string>) {
  return batch.items.flatMap(item => !item || (ids && !ids.has(item.id)) ? []
    : [(item.kind === 'annotation' ? item.text ? 'comment' : 'highlight' : item.kind) + (item.mark ? ' (' + item.mark.draft.color + ')' : '')
      + ' p.' + item.source.page + ': ' + [item.mark?.draft.quote, item.kind === 'quote' ? '' : item.text].filter(Boolean).join(' / ').slice(0, 160)]);
}

const sameMark = ({ source, mark }: BatchItem) => mark && JSON.stringify([source.page, mark.draft.rects, mark.draft.quote]);

/** Keeps what already matched and adds the corrected items. Slots that never matched stay visible as skipped. */
export function mergeBatches(first: Batch, second: Batch): Batch {
  const kept = first.items.filter(item => !!item);
  const added = second.items.filter(item => !item || !kept.some(k => k.kind === item.kind
    && (item.mark ? sameMark(k) === sameMark(item) : k.source.page === item.source.page && k.text === item.text)));
  return { ...first, items: [...kept, ...added] };
}

/** An item that could not be used, for the model to correct. */
export interface Problem { name: string; item: number; reason: Miss | 'invalid'; quote?: string; source?: Source }

const limits = { propose_highlights: 20, propose_notes: 10, propose_bookmarks: 10, propose_reading_notes: 40 };

export async function resolveBatch(doc: OpenDocument, sources: Source[], calls: { name: string; arguments: string }[],
  onValidated?: (accepted: number, total: number) => void, onProblem?: (problem: Problem) => void): Promise<Batch | undefined> {
  const items: Batch['items'] = [];
  const remaining = { ...limits };
  const marks = new Map<string, BatchItem>();
  const bookmarks = new Set<number>();
  for (const call of calls) {
    if (!Object.hasOwn(limits, call.name)) return;
    const name = call.name as keyof typeof limits;
    let args;
    try { args = JSON.parse(call.arguments); } catch { return; }
    if (!args || Object.keys(args).join() !== 'items' || !Array.isArray(args.items)
      || !args.items.length || (remaining[name] -= args.items.length) < 0) return;
    const start = items.length;
    let merged = 0;
    for (const [n, data] of args.items.entries()) {
      let reason: Problem['reason'] = 'invalid';
      const source = sources.find((_, i) => data?.sourceId === 's' + (i + 1));
      const item = source && await resolveItem(doc, sources, source, name, data, bookmarks, miss => { reason = miss; });
      if (!item) {
        items.push(null);
        const quote = name === 'propose_reading_notes' ? data?.text : data?.quote;
        onProblem?.({ name, item: n + 1, reason, source, quote: typeof quote === 'string' ? quote : undefined });
        continue;
      }
      const key = item.kind === 'annotation' && sameMark(item);
      const existing = key ? marks.get(key) : undefined;
      if (existing) {
        // One passage, two instructions that disagree: nothing here can be trusted.
        if (existing.mark?.draft.color !== item.mark?.draft.color || (existing.text && item.text && existing.text !== item.text)) return;
        if (item.text) Object.assign(existing, { mark: item.mark, text: item.text });
        merged++;
        continue;
      }
      if (key) marks.set(key, item);
      items.push(item);
    }
    onValidated?.(items.slice(start).filter(Boolean).length + merged, args.items.length);
  }
  if (items.length) return { id: createId(), documentId: doc.docMeta.id, instance: doc.instance, items };
}

async function resolveItem(doc: OpenDocument, sources: Source[], source: Source, name: keyof typeof limits, data: Record<string, unknown>,
  bookmarks: Set<number>, onMiss: (reason: Miss) => void): Promise<BatchItem | undefined> {
  if (!Number.isInteger(source.page) || source.page < 1 || source.page > doc.pdfDoc.numPages) return;
  const keys = Object.keys(data).sort().join();
  const id = createId();
  if (name === 'propose_bookmarks') {
    const { title } = data;
    if (keys !== 'sourceId,title' || typeof title !== 'string' || !title.trim()
      || title.length > 200 || bookmarks.has(source.page)) return;
    bookmarks.add(source.page);
    return { id, source, kind: 'bookmark', text: title.trim() };
  }
  if (name === 'propose_reading_notes') {
    const { kind, text } = data;
    if (keys !== 'kind,sourceId,text' || (kind !== 'heading' && kind !== 'paragraph' && kind !== 'list' && kind !== 'quote')
      || typeof text !== 'string' || !text.trim() || text.length > 2000) return;
    if (kind !== 'quote') return { id, source, kind, text };
    const mark = await preview(doc, source, text, '', 'amber', sources, onMiss);
    return mark && { id, source: mark.source, kind, text: mark.draft.quote, mark };
  }
  const mark = await resolveCall(doc, sources, name, JSON.stringify(data), onMiss);
  if (!mark || (name === 'propose_highlights' && mark.draft.comment)) return;
  return { id, source: mark.source, kind: 'annotation', text: mark.draft.comment, mark };
}
