import type { OpenDocument } from '../../store/readerState';
import type { AnnotationColor, AnnotationRecord, NormalizedRect } from '../../types';
import { createId } from '../../utils/id';
import { annotationColorOptions } from '../pdf/annotationStyles';
import { getDatabase, isAnnotationRecord } from '../storage/db';
import type { Source } from './document';
import { groundQuote, type Miss } from './grounding';

export interface Proposal {
  id: string;
  instance: number;
  source: Source;
  draft: Omit<AnnotationRecord, 'id' | 'createdAt' | 'updatedAt'>;
}

export function wantsMark(text: string) {
  return !/(不要|不用|别|无需|do not|don't|how (do|can)|what (?:does|is)|如何|怎么|什么是)/i.test(text)
    && /(?:加|做|创建|添加|保存|整理|生成|写|记).{0,8}(?:书签|笔记)|\b(?:bookmark|(?:add|create|write|take|make|save) (?:some |a )?(?:reading notes|notes|bookmarks?))\b|标黄|标亮|高亮|(?:加|写|做|创建|添加|保存为).{0,4}(?:批注|注释|评论|标注)|标注(?:一下|这|第|刚才|当前页|本页|重点|全文|整篇|整份|所有|全部|选文|$)|用.{1,3}色标|\b(highlight|annotate|add (?:a )?(?:note|comment))\b/i.test(text);
}

const string = { type: 'string' };
const markFields = { sourceId: string, quote: string, comment: string, color: { type: 'string', enum: annotationColorOptions } };

function tool(name: string, maxItems: number, properties: Record<string, unknown>, description: string) {
  return { type: 'function', function: {
    name, description: description + ' Only when the user asks for it. Use only sourceIds already returned to you. The user reviews every item before it is saved.',
    parameters: { type: 'object', additionalProperties: false, required: ['items'], properties: {
      items: { type: 'array', minItems: 1, maxItems, items: {
        type: 'object', additionalProperties: false, properties, required: Object.keys(properties),
      } },
    } },
  } };
}

export const proposalTools = [
  tool('propose_highlights', 20, markFields, 'Suggest highlights. Copy each quote exactly from its excerpt, long enough to be unique there, or use the entire selection. Leave comment empty.'),
  tool('propose_notes', 10, markFields, 'Suggest comments on exact quotes, entire selections or images (empty quote for an image).'),
  tool('propose_bookmarks', 10, { sourceId: string, title: string }, 'Suggest bookmarks for distinct source pages, with short titles.'),
  tool('propose_reading_notes', 40, { sourceId: string, kind: { type: 'string', enum: ['heading', 'paragraph', 'list', 'quote'] }, text: string },
    'Suggest blocks for this PDF’s notebook. For quote blocks copy a unique exact quote or entire selection.'),
];

function valid(rect: NormalizedRect) {
  return rect.x >= 0 && rect.y >= 0 && rect.width > 0 && rect.height > 0
    && rect.x + rect.width <= 1.000001 && rect.y + rect.height <= 1.000001;
}

export async function preview(doc: OpenDocument, source: Source, quote: string, comment: string, color: AnnotationColor,
  others?: readonly Source[], onMiss?: (reason: Miss) => void) {
  const found = await groundQuote(doc, source, quote, others);
  if (typeof found === 'string') { onMiss?.(found); return; }
  if (!found.rects.every(valid)) { onMiss?.('unplaced'); return; }
  if (!source.text && !comment.trim()) return;
  return { id: createId(), instance: doc.instance, source: found.source, draft: {
    assistantAdded: true, documentId: doc.docMeta.id, pageNumber: found.source.page, kind: source.text ? 'highlight' : 'area',
    rects: found.rects, quote: found.quote, comment, color,
  } } satisfies Proposal;
}

export async function resolveCall(doc: OpenDocument, sources: Source[], name: string, raw: string, onMiss?: (reason: Miss) => void) {
  if (name !== 'propose_highlights' && name !== 'propose_notes') return;
  let args;
  try { args = JSON.parse(raw); } catch { return; }
  if (!args || Object.keys(args).sort().join() !== 'color,comment,quote,sourceId') return;
  const { sourceId, quote, comment, color } = args;
  const source = sources.find((_, i) => sourceId === 's' + (i + 1));
  if (!source || typeof quote !== 'string' || typeof comment !== 'string' || comment.length > 1200
    || !annotationColorOptions.includes(color) || (name === 'propose_notes' ? !comment.trim() : !source.text)) return;
  return preview(doc, source, quote, comment.trim(), color, sources, onMiss);
}

// The PDF id is its content hash. Only a live preview for the same instance can commit.
export async function commitProposal(proposal: Proposal, record: AnnotationRecord, current: () => OpenDocument | null) {
  const doc = current();
  if (!doc || doc.instance !== proposal.instance || doc.docMeta.id !== record.documentId || !isAnnotationRecord(record)) return;
  const { draft } = proposal;
  if (record.pageNumber !== draft.pageNumber || record.kind !== draft.kind || record.quote !== draft.quote
    || record.color !== draft.color || record.comment !== draft.comment) return;
  const found = await groundQuote(doc, proposal.source, record.quote);
  if (typeof found === 'string' || found.quote !== record.quote || JSON.stringify(found.rects) !== JSON.stringify(record.rects)) return;
  const db = await getDatabase();
  const tx = db.transaction(['documents', 'annotations', 'assistantProposals'], 'readwrite');
  const meta = await tx.objectStore('documents').get(record.documentId);
  if (!meta || meta.numPages !== doc.pdfDoc.numPages || current()?.instance !== doc.instance) return;
  // add (not put) makes a duplicate confirmation abort the entire transaction, including the annotation.
  await Promise.all([
    tx.objectStore('assistantProposals').add({ id: proposal.id, documentId: record.documentId,
      annotationId: record.id, appliedAt: record.createdAt }),
    tx.objectStore('annotations').add(record, record.id),
    tx.done,
  ]);
  return record;
}
