import type { Block } from '../notebook/model';

export interface RevisionTarget {
  documentId: string;
  instance: number;
  id: string;
  updatedAt: number;
  text: string;
  notebook?: { pageId: string; documentId?: string; kind: Block['kind'] };
}

export function editableBlock(b: Block) {
  return !b.deleted && !b.annotationId && !b.vocabId && !['quote', 'word'].includes(b.kind);
}

export const revisionTool = {
  type: 'function', function: {
    name: 'propose_text_revision',
    description: 'Suggest replacement text for the supplied text only. Preserve meaning unless asked to change it.',
    parameters: { type: 'object', additionalProperties: false, required: ['replacement'],
      properties: { replacement: { type: 'string', minLength: 1, maxLength: 16000 } } },
  },
};

export function replacementFor(target: RevisionTarget, raw: string) {
  let args;
  try { args = JSON.parse(raw); } catch { return; }
  if (!args || Object.keys(args).join() !== 'replacement') return;
  const text = args.replacement;
  if (typeof text === 'string' && text.trim() && text.length <= 16000 && text !== target.text) return text;
}

// Highlight the changed span without splitting surrogate pairs or allocating a quadratic diff table.
export function changedSpan(before: string, after: string) {
  const a = Array.from(before), b = Array.from(after);
  let start = 0, end = 0;
  const length = Math.min(a.length, b.length);
  while (start < length && a[start] === b[start]) start++;
  while (end < length - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  return { prefix: a.slice(0, start).join(''), suffix: a.slice(a.length - end).join(''),
    removed: a.slice(start, a.length - end).join(''), added: b.slice(start, b.length - end).join('') };
}
