import type { SpanRects } from '../phase24Contracts';

function compact(text: string) {
  return text.normalize('NFKC').replace(/[\s\u00ad‐‑–—-]/g, '').replace(/[‘’‛]/g, "'").replace(/[“”‟]/g, '"');
}

// Locate the printed character containing a compact offset. Only partial
// lines need this walk. A ligature can cover several comparison characters.
function boundary(text: string, offset: number, end: boolean) {
  let i = 0;
  for (const char of text) {
    const length = compact(char).length;
    if (offset < length) return end ? i + char.length : i;
    offset -= length;
    i += char.length;
  }
  return i;
}

export const spanRects: SpanRects = ({ text, rect }, start, end, lines) => {
  if (!(start >= 0 && start < end && end <= text.length)) return [];
  const target = compact(text);
  const from = compact(text.slice(0, start)).length;
  const to = from + compact(text.slice(start, end)).length;
  if (from === to) return [];
  const result = [];
  let cursor = 0;
  for (const { text: printed, rect: line } of lines) {
    const x = line.x + line.width / 2;
    const y = line.y + line.height / 2;
    if (x < rect.x - .002 || x > rect.x + rect.width + .002 ||
        y < rect.y - .002 || y > rect.y + rect.height + .002) continue;
    const part = compact(printed);
    if (!part.length) continue;
    // Overlapping paragraph boxes may admit a neighbouring column line.
    if (!target.startsWith(part, cursor)) continue;
    const next = cursor + part.length;
    if (from < next && to > cursor) {
      const left = from <= cursor ? 0 : boundary(printed, from - cursor, false);
      const right = to >= next ? printed.length : boundary(printed, to - cursor - 1, true);
      result.push({ ...line, x: line.x + line.width * left / printed.length,
        width: line.width * ((right - left) / printed.length) });
    }
    cursor = next;
  }
  return cursor === target.length ? result : [];
};
