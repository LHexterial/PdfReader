// Experimental Cairo subset: horizontal Identity-H text with fixed Latin spans, one column, absolute
// baselines or vertical Td moves. No font substitution or synthesized advances.
import { decodePDFRawStream, PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream } from 'pdf-lib';
import { plain, requireValue } from './bodySyntax.ts';

const key = PDFName.of;
const hex = (s: string) => parseInt(s, 16);

function unicodeMap(cmap: string) {
  requireValue(/1 begincodespacerange\s+<0000>\s+<ffff>\s+endcodespacerange/i.test(cmap)
    && !/usecmap|begincid|beginnotdef/.test(cmap));
  const chars = new Map<number, string>();
  const codes = new Map<string, number>();
  const sections = [...cmap.matchAll(/(\d+) beginbf(char|range)\s+([\s\S]*?)\s+endbf\2/g)];
  requireValue(sections.length && sections.length === cmap.split('beginbf').length - 1);
  for (const [, count, kind, body] of sections) {
    const lines = body.split(/\r?\n/);
    requireValue(lines.length === Number(count));
    for (const line of lines) {
      const pair = kind === 'char' ? /^<([\da-f]{4})>\s*<([\da-f]{4})>$/i.exec(line.trim())
        : /^<([\da-f]{4})>\s*<([\da-f]{4})>\s*<([\da-f]{4})>$/i.exec(line.trim());
      requireValue(pair);
      const start = hex(pair[1]), end = kind === 'char' ? start : hex(pair[2]);
      let point = hex(pair[kind === 'char' ? 2 : 3]);
      requireValue(start <= end && (start >> 8) === (end >> 8) && (point & 255) + end - start < 256);
      for (let cid = start; cid <= end; cid++, point++) {
        requireValue(point >= 32 && point < 0xfffd && !(point >= 0xd800 && point <= 0xdfff));
        const char = String.fromCharCode(point);
        requireValue(!chars.has(cid) && !codes.has(char));
        chars.set(cid, char);
        codes.set(char, cid);
      }
    }
  }
  return { chars, codes };
}

// Identity CIDToGIDMap alone does not prove a glyph exists in the embedded subset.
function glyphCheck(stream: unknown) {
  requireValue(stream instanceof PDFRawStream);
  const limit = 4 * 1024 * 1024;
  const data = decodePDFRawStream(stream).getBytes(limit + 1);
  requireValue(data.length <= limit);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const tables = new Map<string, DataView>();
  requireValue(view.getUint32(0) === 0x10000 && view.getUint16(4) <= 128);
  for (let i = 0; i < view.getUint16(4); i++) {
    const pos = 12 + 16 * i;
    const tag = String.fromCharCode(...data.slice(pos, pos + 4));
    const offset = view.getUint32(pos + 8), length = view.getUint32(pos + 12);
    requireValue(offset + length <= data.length && !tables.has(tag));
    tables.set(tag, new DataView(data.buffer, data.byteOffset + offset, length));
  }
  const loca = tables.get('loca'), glyf = tables.get('glyf'), head = tables.get('head');
  const count = tables.get('maxp')?.getUint16(4);
  requireValue(loca && glyf && head && count);
  const units = head.getUint16(18);
  requireValue(units > 0);
  const format = head.getInt16(50);
  requireValue(format === 0 || format === 1);
  const offset = (id: number) => format ? loca.getUint32(4 * id) : 2 * loca.getUint16(2 * id);
  return (cid: number, width: number) => {
    requireValue(cid > 0 && cid < count, 'missing-glyph');
    const start = offset(cid), end = offset(cid + 1);
    requireValue(start + 10 <= end && end <= glyf.byteLength && glyf.getInt16(start) !== 0, 'missing-glyph');
    // Restrict this path to glyphs contained within their advance and a single
    // em vertically. Italic overhangs or unusually tall glyphs need layout work.
    const [xMin, yMin, xMax, yMax] = [2, 4, 6, 8].map(n => glyf.getInt16(start + n) / units);
    requireValue(0 <= xMin && xMin < xMax && xMax <= width / 1000
      && -.15 <= yMin && yMin < yMax && yMax <= .85, 'overflow');
  };
}

function readCidFont(font: PDFDict) {
  requireValue(font.get(key('Subtype')) === key('Type0') && font.get(key('Encoding')) === key('Identity-H'));
  const descendants = font.lookup(key('DescendantFonts'), PDFArray);
  requireValue(descendants.size() === 1);
  const cidFont = descendants.lookup(0, PDFDict);
  const map = cidFont.get(key('CIDToGIDMap'));
  requireValue(cidFont.get(key('Subtype')) === key('CIDFontType2') && (!map || map === key('Identity')));
  const checkGlyph = glyphCheck(cidFont.lookup(key('FontDescriptor'), PDFDict).lookup(key('FontFile2')));
  const { chars, codes } = unicodeMap(plain(font.lookup(key('ToUnicode'))));
  const widths = new Map<number, number>();
  const w = cidFont.lookup(key('W'), PDFArray);
  for (let i = 0; i < w.size();) {
    const start = w.lookup(i++, PDFNumber).asNumber();
    const value = w.lookup(i++);
    requireValue(Number.isInteger(start) && start >= 0 && (value instanceof PDFArray || value instanceof PDFNumber));
    const end = value instanceof PDFArray ? start + value.size() - 1 : value.asNumber();
    const common = value instanceof PDFNumber ? w.lookup(i++, PDFNumber).asNumber() : 0;
    requireValue(Number.isInteger(end) && end >= start && end <= 65535);
    for (let id = start; id <= end; id++) {
      requireValue(!widths.has(id));
      widths.set(id, value instanceof PDFArray ? value.lookup(id - start, PDFNumber).asNumber() : common);
    }
  }
  const seen = new Set<number>();
  return {
    decode(id: number) {
      const char = chars.get(id);
      requireValue(char && (widths.get(id) ?? 0) > 0, 'missing-glyph');
      checkGlyph(id, widths.get(id)!);
      seen.add(id);
      return char;
    },
    encode(char: string) {
      const cid = codes.get(char);
      requireValue(cid && seen.has(cid), 'missing-glyph');
      return cid;
    },
    width(ids: number[]) { return ids.reduce((sum, id) => sum + widths.get(id)!, 0); },
  };
}

interface Run {
  start: number;
  end: number;
  ids: number[];
  spacing: Map<number, number>;
}

// Preserve numeric TJ adjustments only where the unchanged prefix or suffix
// still identifies the boundary. Never guess where a kern inside a rewrite goes.
function replacementRun(run: Run, ids: number[]) {
  const before = run.ids;
  let prefix = 0, suffix = 0;
  while (prefix < ids.length && ids[prefix] === before[prefix]) prefix++;
  while (suffix < Math.min(ids.length, before.length) - prefix
    && ids.at(-suffix - 1) === before.at(-suffix - 1)) suffix++;
  const spacing = new Map<number, number>();
  for (const [i, adjust] of run.spacing) {
    const at = i <= prefix ? i : i >= before.length - suffix ? ids.length - (before.length - i) : -1;
    requireValue(at > 0 && at < ids.length && !spacing.has(at));
    spacing.set(at, adjust);
  }
  const text = ids.map((id, i) => (spacing.has(i) ? '>' + spacing.get(i) + '<' : '') + id.toString(16).padStart(4, '0')).join('');
  return spacing.size ? '[<' + text + '>]TJ' : '<' + text + '>Tj';
}

function appendShow(run: Run, operation: string) {
  const array = operation.startsWith('[');
  const body = (array ? operation.slice(1, operation.lastIndexOf(']')) : operation.slice(0, -2)).trim();
  requireValue(body.length);
  const token = /\s*(?:<([a-f\d\s]+)>|(-?\d+(?:\.\d+)?))/iy;
  let pos = 0, lastWasNumber = false;
  while (pos < body.length) {
    token.lastIndex = pos;
    const part = token.exec(body);
    requireValue(part);
    pos = token.lastIndex;
    if (part[1]) {
      const data = part[1].replace(/\s/g, '');
      requireValue(data.length && data.length % 4 === 0);
      for (let i = 0; i < data.length; i += 4) run.ids.push(hex(data.slice(i, i + 4)));
      lastWasNumber = false;
    } else {
      const adjust = Number(part[2]);
      requireValue(array && !lastWasNumber && run.ids.length && adjust >= -100 && adjust <= 0);
      if (adjust) run.spacing.set(run.ids.length, adjust);
      lastWasNumber = true;
    }
  }
  requireValue(!lastWasNumber && run.ids.length);
}

// The Latin portion is context only. Require an explicit mapping even for ASCII,
// since an embedded subset can encode letters at arbitrary positions.
function fixedLatin(font: PDFDict) {
  requireValue(font.get(key('Subtype')) === key('TrueType') && font.get(key('Encoding')) === key('WinAnsiEncoding'));
  requireValue(font.lookup(key('FontDescriptor'), PDFDict).lookup(key('FontFile2')) instanceof PDFRawStream);
  const cmap = plain(font.lookup(key('ToUnicode')));
  const table = /(\d+) beginbfchar\s+([\s\S]*?)\s+endbfchar/.exec(cmap);
  requireValue(table && cmap.split('beginbf').length === 2 && !/usecmap/.test(cmap));
  const seen = new Set<number>();
  for (const line of table[2].split(/\r?\n/)) {
    const entry = /^<([a-f\d]{2})>\s*<([a-f\d]{4})>$/i.exec(line.trim());
    requireValue(entry && hex(entry[1]) === hex(entry[2]) && !seen.has(hex(entry[1])));
    seen.add(hex(entry[1]));
  }
  requireValue(seen.size === Number(table[1]));
  return (op: string) => {
    const literal = /^\(([A-Za-z0-9 ._-]+)\)\s*Tj$/.exec(op);
    requireValue(literal && Array.from(literal[1]).every(ch => seen.has(ch.charCodeAt(0))));
    return literal[1];
  };
}

type CidFont = ReturnType<typeof readCidFont>;
type Segment = { text: string; editable?: { run: Run; font: CidFont } };

export function rewriteCid(content: string, resources: PDFDict, height: number, original: string, replacement: string) {
  const fonts = resources.lookup(key('Font'), PDFDict);
  const cache = new Map<string, CidFont | ReturnType<typeof fixedLatin>>();
  let font: CidFont | ReturnType<typeof fixedLatin> | undefined;
  const start = /^1 0 0 -1 0 (\d+) cm\s+q\s+/.exec(content);
  requireValue(start && Number(start[1]) === height);
  let pos = start[0].length;
  let inText = false, link = false, closed = false;
  let left: number | undefined;
  let y = 0, size = 0, previousSize = 0;
  let run: Run | undefined;
  const segments: Segment[] = [];
  let target: Segment[] | undefined;
  const flushRun = () => {
    if (!run) return;
    requireValue(font && typeof font !== 'function');
    segments.push({ text: run.ids.map(font.decode).join(''), editable: { run, font } });
    run = undefined;
  };
  const finish = () => {
    flushRun();
    if (segments.map(part => part.text).join('') === original) {
      requireValue(!link);
      requireValue(!target, 'not-unique');
      target = segments.slice();
    }
    segments.length = 0;
  };
  // Match at the cursor only; unrecognized instructions invalidate the entire page.
  const command = /(?:\([A-Za-z0-9 ._-]+\)\s*Tj|<[\da-fA-F\s]+>\s*Tj|\[[\da-fA-F<>.\s-]+\]\s*TJ|[\d.]+ [\d.]+ [\d.]+ rg|\/[\w-]+ gs|BT|ET|Q|\/Link << \/MCID \d+ >> BDC|EMC|\/[\w-]+ 1 Tf|([\d.]+) 0 0 -\1 ([\d.]+) ([\d.]+) Tm|0 -([\d.]+) Td)(?=\s|$)/y;
  while (pos < content.length) {
    command.lastIndex = pos;
    const match = command.exec(content);
    requireValue(match && !closed);
    const [op, scale, x, top, down] = match;
    const end = command.lastIndex;
    pos = end;
    while (pos < content.length && /\s/.test(content[pos])) pos++;
    if (op.endsWith('Tj') || op.endsWith('TJ')) {
      requireValue(inText && font && size > 0);
      if (typeof font === 'function') {
        segments.push({ text: font(op) });
        continue;
      }
      run ??= { start: match.index, end, ids: [], spacing: new Map() };
      appendShow(run, op);
      run.end = end;
    } else if (scale || down) {
      requireValue(inText);
      finish();
      const prevY = y;
      if (scale) {
        left ??= Number(x);
        requireValue(Number(x) === left);
        y = Number(top);
        size = Number(scale);
      } else {
        requireValue(size > 0);
        y += Number(down) * size;
      }
      requireValue(size > 0 && y - prevY >= Math.max(size, previousSize) && y + .15 * size < height);
      previousSize = size;
    } else if (op.endsWith('Tf')) {
      requireValue(inText);
      flushRun();
      const name = op.slice(1, -5);
      font = cache.get(name);
      if (!font) {
        requireValue(cache.size < 4);
        const dict = fonts.lookup(key(name), PDFDict);
        font = dict.get(key('Subtype')) === key('Type0') ? readCidFont(dict) : fixedLatin(dict);
        cache.set(name, font);
      }
    } else if (op === 'ET') {
      requireValue(inText);
      finish();
      size = 0;
      inText = false;
    } else {
      requireValue(!inText);
      if (op === 'BT') inText = true;
      else if (op === 'EMC') { requireValue(link); link = false; }
      else if (op.endsWith('BDC')) { requireValue(!link); link = true; }
      else if (op === 'Q') { requireValue(!link); closed = true; }
      else if (op.endsWith('gs')) {
        const state = resources.lookup(key('ExtGState'), PDFDict).lookup(key(op.slice(1, -3)), PDFDict);
        requireValue(state.keys().every(k => ['/ca', '/CA'].includes(k.toString()) && state.lookup(k, PDFNumber).asNumber() === 1));
      } else requireValue(op.endsWith('rg'));
    }
  }
  requireValue(closed);
  requireValue(target, 'not-unique');
  // Editing across font changes could require new glyphs and reflow. Keep all
  // surrounding segments byte-identical, and accept only one possible edit.
  let offset = 0;
  let candidate: { run: Run; font: CidFont; text: string } | undefined;
  for (const part of target) {
    const start = offset;
    offset += part.text.length;
    if (!part.editable) continue;
    const end = replacement.length - (original.length - offset);
    if (end <= start || !replacement.startsWith(original.slice(0, start)) ||
        !replacement.endsWith(original.slice(offset))) continue;
    requireValue(!candidate, 'not-unique');
    candidate = { ...part.editable, text: replacement.slice(start, end) };
  }
  requireValue(candidate);
  const { run: selected, font: face, text } = candidate;
  const ids = Array.from(text, face.encode);
  requireValue(face.width(ids) <= face.width(selected.ids), 'overflow');
  return { start: selected.start, end: selected.end, value: replacementRun(selected, ids) };
}
