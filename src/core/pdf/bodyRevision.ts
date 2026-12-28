import { rewriteCid } from './bodyCid.ts';
import { plain, Refusal, requireValue, type Reason } from './bodySyntax.ts';
// Phase 27-C experiment. Intentionally outside the reader's export path.
// Accept only a narrow, line-oriented PDF subset. An unsupported document yields
// a suggestion, never a partially edited file.
import {
  EncryptedPDFError, PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber,
  PDFRawStream, PDFRef, PDFString,
} from 'pdf-lib';

export type BodyRevision = { kind: 'copy'; bytes: Uint8Array } | { kind: 'suggestion'; reason: Reason; text: string };
const key = PDFName.of;
// Simple embedded TrueType font, one-byte codes, one Unicode scalar per glyph.
// Do not guess a CID from a Unicode code point or fall back to a system font.
function readFont(font: PDFDict) {
  requireValue(font.get(key('Subtype')) === key('TrueType') && !font.has(key('Encoding')));
  const descriptor = font.lookup(key('FontDescriptor'), PDFDict);
  requireValue(descriptor.lookup(key('FontFile2')) instanceof PDFRawStream);
  const first = font.lookup(key('FirstChar'), PDFNumber).asNumber();
  const last = font.lookup(key('LastChar'), PDFNumber).asNumber();
  const widths = font.lookup(key('Widths'), PDFArray);
  requireValue(first === 0 && last < 256 && widths.size() === last + 1);
  const cmap = plain(font.lookup(key('ToUnicode')));
  requireValue(!/bfrange|usecmap/.test(cmap));
  const sections = [...cmap.matchAll(/(\d+) beginbfchar\s+([\s\S]*?)\s+endbfchar/g)];
  requireValue(sections.length === 1 && Number(sections[0][1]) === widths.size());
  const seen = new Set<number>();
  const codes = new Map<string, number>();
  const characters = new Map<number, string>();
  const entries = sections[0][2].split(/\r?\n/);
  requireValue(entries.length === widths.size());
  for (const [i, entry] of entries.entries()) {
    const pair = /^<([\da-f]{2})>\s+<([\da-f]{4})>$/i.exec(entry);
    requireValue(pair && parseInt(pair[1], 16) === i);
    const point = parseInt(pair[2], 16);
    if (point < 32 || point === 0xfffd || (point >= 0xd800 && point <= 0xdfff)) continue;
    const char = String.fromCharCode(point);
    requireValue(!codes.has(char));
    codes.set(char, i);
    characters.set(i, char);
  }
  return {
    decode(bytes: Uint8Array) {
      return Array.from(bytes, byte => {
        const char = characters.get(byte);
        requireValue(char, 'missing-glyph');
        seen.add(byte);
        return char;
      }).join('');
    },
    encode(text: string) {
      return Array.from(text, char => {
        const code = codes.get(char);
        requireValue(code !== undefined && seen.has(code), 'missing-glyph');
        return code;
      });
    },
    width(bytes: number[] | Uint8Array) {
      return Array.from(bytes).reduce((sum, code) => {
        const width = widths.lookup(code, PDFNumber).asNumber();
        requireValue(width > 0, 'missing-glyph');
        return sum + width;
      }, 0);
    },
  };
}

const header = /^1 0 0 1 0 0 cm +BT \/\w+ [\d.]+ Tf [\d.]+ TL ET$/;
const color = /^[\d.]+ [\d.]+ [\d.]+ (?:rg|RG)$/;
const rule = /^n \d+ (\d+) m \d+ \1 l S$/;
// Whole operators only. Reject positioning arrays, clipping, transforms, XObjects,
// nested strings, and all unrecognized syntax instead of scanning arbitrary bytes.
const show = /^BT 1 0 0 1 (\d+) (\d+) Tm \/([\w+]+) (\d+(?:\.\d+)?) Tf [\d.]+ TL (\((?:[^()\\]|\\(?:[0-3][0-7]{2}|[()\\]))*\)|<(?:[\da-fA-F]{2})+>) Tj T\* ET$/;

function rewriteSimple(content: string, fonts: PDFDict, original: string, replacement: string) {
  const lines = content.split('\n');
  requireValue(header.test(lines[0].trim()));
  const cache = new Map<string, ReturnType<typeof readFont>>();
  let previousY = Infinity;
  let left: number | undefined;
  let edited: { index: number; operand: string; font: ReturnType<typeof readFont>; width: number } | undefined;
  for (let index = 1; index < lines.length; index++) {
    const line = lines[index].trim();
    if (!line || color.test(line) || rule.test(line)) continue;
    const match = show.exec(line);
    requireValue(match);
    const [, x, y, name, size, operand] = match;
    left ??= Number(x);
    requireValue(Number(x) === left && Number(size) > 0 && previousY > Number(y));
    previousY = Number(y);
    const font = cache.get(name) ?? readFont(fonts.lookup(key(name), PDFDict));
    cache.set(name, font);
    const body = operand.slice(1, -1);
    const bytes = (operand.startsWith('<') ? PDFHexString.of(body) : PDFString.of(body)).asBytes();
    if (font.decode(bytes) !== original) continue;
    requireValue(!edited, 'not-unique');
    edited = { index, operand, font, width: font.width(bytes) };
  }
  requireValue(edited, 'not-unique');
  const { font, index, operand, width } = edited;
  const encoded = font.encode(replacement);
  requireValue(font.width(encoded) <= width, 'overflow');
  const hex = encoded.map(byte => byte.toString(16).padStart(2, '0')).join('');
  const start = lines.slice(0, index).reduce((n, line) => n + line.length + 1, 0) + lines[index].indexOf(operand);
  return { start, end: start + operand.length, value: '<' + hex + '>' };
}

export async function reviseBodyCopy(source: Uint8Array, pageNumber: number, original: string, replacement: string): Promise<BodyRevision> {
  try {
    requireValue(original.trim() && replacement.trim() && replacement !== original && replacement.length <= 500
      && !/[\r\n]/.test(original + replacement) && source.byteLength <= 16 * 1024 * 1024, 'invalid');
    const doc = await PDFDocument.load(new Uint8Array(source), { updateMetadata: false });
    requireValue(!doc.catalog.has(key('AcroForm')) && !doc.catalog.has(key('Perms')), 'protected');
    for (const [, value] of doc.context.enumerateIndirectObjects()) {
      if (value instanceof PDFDict) requireValue(!value.has(key('ByteRange')) &&
        value.get(key('Type')) !== key('Sig') && value.get(key('FT')) !== key('Sig'), 'protected');
    }
    requireValue(Number.isInteger(pageNumber) && pageNumber >= 1 && pageNumber <= doc.getPageCount(), 'invalid');
    const page = doc.getPage(pageNumber - 1);
    const contents = page.node.Contents();
    requireValue(contents, 'no-text');
    requireValue(page.getRotation().angle === 0 && !page.node.has(key('UserUnit')));
    const refs = contents instanceof PDFArray ? contents.asArray() : [page.node.get(key('Contents'))];
    requireValue(refs.length > 0 && refs.length <= 16 && new Set(refs).size === refs.length);
    for (const other of doc.getPages()) {
      if (other === page) continue;
      const otherContents = other.node.Contents();
      const others = otherContents instanceof PDFArray ? otherContents.asArray() : [other.node.get(key('Contents'))];
      requireValue(!others.some(ref => refs.includes(ref)));
    }
    // Carry graphics/text state across streams but require unambiguous token boundaries.
    const streams = refs.map(ref => {
      requireValue(ref instanceof PDFRef);
      return { ref, text: plain(doc.context.lookup(ref)) };
    });
    let content = '';
    for (const { text } of streams) {
      requireValue(!content || /\s$/.test(content) || /^\s/.test(text));
      content += text;
      requireValue(content.length <= 256 * 1024);
    }
    requireValue(/\bTj\b|\bTJ\b/.test(content), 'no-text');
    const resources = page.node.Resources();
    requireValue(resources);
    const edit = content.startsWith('1 0 0 -1 ')
      ? rewriteCid(content, resources, page.getHeight(), original, replacement)
      : rewriteSimple(content, resources.lookup(key('Font'), PDFDict), original, replacement);
    // Only one indirect object may change. Reject edits straddling a stream boundary.
    let offset = 0;
    const selected = streams.find(({ text }) => {
      if (edit.start < offset + text.length) return true;
      offset += text.length;
      return false;
    });
    requireValue(selected && edit.end <= offset + selected.text.length);
    const changed = selected.text.slice(0, edit.start - offset) + edit.value + selected.text.slice(edit.end - offset);
    doc.context.assign(selected.ref, doc.context.flateStream(changed));
    return { kind: 'copy', bytes: await doc.save({ useObjectStreams: false, updateFieldAppearances: false }) };
  } catch (error) {
    // The ES5 build of pdf-lib can return a plain Error from EncryptedPDFError.
    const encrypted = error instanceof EncryptedPDFError ||
      (error instanceof Error && error.message === new EncryptedPDFError().message);
    const reason = encrypted ? 'protected' : error instanceof Refusal ? error.reason : 'unsupported';
    return { kind: 'suggestion', reason, text: replacement };
  }
}
