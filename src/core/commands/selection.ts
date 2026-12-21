import { selectionSource, stepSelection } from '../../components/viewer/textSelectionManager';
import { loadPageText } from '../pdf/pageText';
import { loadPageLayout } from '../pdf/paragraphCache';
import { textSpan, unitAt } from '../text/selectionUnits';
import { CommandError } from './types';
import type { Command } from './types';

interface SelectionQuery {
  page: number;
  point?: { x: number; y: number };
  /** UTF-16 offset within paragraph, or within paragraphs joined by a newline when paragraph is absent. */
  offset?: number;
  paragraph?: number;
  quote?: string;
}

function read(kind: 'sentence' | 'paragraph' | 'quote'): Command {
  return { async run(args, ctx) {
    if (ctx.signal?.aborted) throw new CommandError('aborted');
    const source = selectionSource(ctx);
    if (!source) throw new CommandError('no-document');
    const { doc, docInstance } = source;
    const { page, point, offset, paragraph, quote } = (args ?? {}) as SelectionQuery;
    if (!Number.isInteger(page) || page < 1 || page > doc.numPages) throw new CommandError('invalid');
    try {
      const [model, layout] = await Promise.all([
        loadPageText(doc, docInstance, page, ctx.signal), loadPageLayout(doc, docInstance, page),
      ]);
      if (ctx.signal?.aborted || selectionSource(ctx)?.doc !== doc) throw new CommandError('aborted');
      const lines = layout.visualLines ?? [];
      if (kind === 'quote') {
        if (typeof quote !== 'string' || !quote.trim()) throw new CommandError('invalid');
        const literal = quote.trim();
        const pattern = new RegExp(literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').split(/\s+/).join('\\s+'));
        for (const exact of [true, false]) {
          for (const p of model.paragraphs) {
            const match = exact ? undefined : pattern.exec(p.text);
            const start = exact ? p.text.indexOf(literal) : match?.index ?? -1;
            if (start < 0) continue;
            const span = textSpan(p, { start, end: start + (match?.[0] ?? literal).length }, lines);
            if (span) return span.rects;
          }
        }
      } else if (point && Number.isFinite(point.x) && Number.isFinite(point.y)) {
        return unitAt(model, layout, point, kind);
      } else if (kind === 'sentence' && offset !== undefined && Number.isInteger(offset) && offset >= 0) {
        let local = offset;
        for (const p of model.paragraphs) {
          if (paragraph !== undefined && p.index !== paragraph) continue;
          if (local < p.text.length) {
            const part = p.sentences.find(s => s.start <= local && local < s.end);
            if (part) return textSpan(p, part, lines);
            break;
          }
          local -= p.text.length + 1;
        }
      } else throw new CommandError('invalid');
      throw new CommandError('not-found');
    } catch (error) {
      if (ctx.signal?.aborted) throw new CommandError('aborted');
      throw error;
    }
  } };
}

export const sentenceAt = read('sentence');
export const paragraphAt = read('paragraph');
export const spanForQuote = read('quote');
export const growSelection: Command = { run: (_, ctx) => stepSelection(true, ctx) };
export const shrinkSelection: Command = { run: (_, ctx) => stepSelection(false, ctx) };
