import type { ExtractAbstract, ExtractedAbstract } from '../phase24Contracts';
import { TextSegmenter } from '../text/segmenter';
import { splitSentences } from '../text/sentences';

export type { ExtractedAbstract } from '../phase24Contracts';

// JS word boundaries are ASCII-only, so check a Chinese label explicitly.
const label = /^\s*(?:abstract\b|摘要(?![\p{L}\p{N}]))[\s:：—–-]*/iu;

const words = new TextSegmenter('en', { granularity: 'word' });

function limit(result: ExtractedAbstract) {
  if (result.text.length <= 1500) return result;
  const last = splitSentences(result.text).findLast(s => s.end <= 1500);
  if (last) return { ...result, text: result.text.slice(0, last.end) };
}

export const extractAbstract: ExtractAbstract = (pages, headings) => {
  const front = pages.filter(p => p.pageNumber === 1 || p.pageNumber === 2)
    .sort((a, b) => a.pageNumber - b.pageNumber);
  const ordered = headings.filter(h => h.pageNumber <= 2)
    .sort((a, b) => a.pageNumber - b.pageNumber || a.top - b.top);
  const start = ordered.find(h => label.test(h.title));
  if (start) {
    const stop = ordered.find(h => h.pageNumber > start.pageNumber ||
      (h.pageNumber === start.pageNumber && h.top > start.top));
    let result: ExtractedAbstract | undefined;
    for (const { pageNumber, paragraphs } of front) {
      if (pageNumber < start.pageNumber || (stop && pageNumber > stop.pageNumber)) continue;
      for (const p of paragraphs) {
        if (pageNumber === start.pageNumber && p.rect.y + p.rect.height <= start.top) continue;
        if (pageNumber === stop?.pageNumber && p.rect.y >= stop.top) continue;
        const text = (!result ? p.text.replace(label, '') : p.text).trim();
        if (!text) continue;
        result ??= { text: '', pageNumber, paragraphs: [] };
        result.text += (result.text ? ' ' : '') + text;
        // The skim anchor describes one page, even when the overview spans two.
        if (pageNumber === result.pageNumber) result.paragraphs.push(p.index);
      }
    }
    if (result) return limit(result);
  }

  const first = front.find(p => p.pageNumber === 1);
  for (const p of first?.paragraphs.slice(1) ?? []) {
    const text = p.text.trim();
    // The extractor can merge the title and author lines. Only treat the
    // next paragraph as prose if it has sentence punctuation.
    if (p === first?.paragraphs[1] && !/[.!?。！？]/u.test(text)) continue;
    let count = 0;
    for (const word of words.segment(text)) if (word.isWordLike && ++count > 400) break;
    if (count >= 60 && count <= 400) return limit({ text, pageNumber: 1, paragraphs: [p.index] });
  }
};
