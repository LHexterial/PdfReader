import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFRef } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { expect, it } from 'vitest';
import { reviseBodyCopy } from '../src/core/pdf/bodyRevision';
import { searchDocument } from '../src/core/pdf/search';

const samples = ['en', 'zh', 'cid'] as const;
const read = (name: string) => new Uint8Array(readFileSync('reports/phase27/body/' + name));
const manifest = JSON.parse(new TextDecoder().decode(read('verification.json')));
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const name = PDFName.of;
const streamText = (stream: PDFRawStream) => new TextDecoder().decode(decodePDFRawStream(stream).decode());
const english = 'The survey included twelve sites.';

it.each(samples)('replaces a single operand in %s, preserves links and reopens in reader search', async lang => {
  const { original, replacement, sourceHash, outputHash } = manifest[lang];
  const bytes = read(lang + '-source.pdf');
  const result = await reviseBodyCopy(bytes, 1, original, replacement);
  expect(hash(bytes)).toBe(sourceHash);
  if (result.kind !== 'copy') throw new Error(result.reason);
  expect(hash(result.bytes)).toBe(outputHash);
  expect(hash(read(lang + '-revised.pdf'))).toBe(outputHash);
  const before = await PDFDocument.load(bytes);
  const after = await PDFDocument.load(result.bytes);
  const originalStream = streamText(before.getPage(0).node.Contents() as PDFRawStream);
  const revisedStream = streamText(after.getPage(0).node.Contents() as PDFRawStream);
  const oldLines = originalStream.split('\n'), newLines = revisedStream.split('\n');
  const changes = oldLines.filter((line, i) => line !== newLines[i]);
  expect(changes).toHaveLength(1);
  expect(newLines).toHaveLength(oldLines.length);
  const changed = newLines[oldLines.indexOf(changes[0])];
  if (lang === 'cid') {
    expect(changes[0]).toMatch(/^\[<[0-9a-f]+>-40<[0-9a-f]+>\]TJ$/);
    expect(changed.split('-40')[0]).toBe(changes[0].split('-40')[0]);
    expect(changed).toMatch(/>-40<[0-9a-f]+>\]TJ$/);
  } else expect(changed).toMatch(/<[0-9a-f]+> Tj T\* ET$/);
  // An unreachable old stream would still be recoverable from the saved file.
  for (const [, object] of after.context.enumerateIndirectObjects()) {
    if (object instanceof PDFRawStream) expect(streamText(object).includes(changes[0])).toBe(false);
  }
  const task = getDocument({ data: result.bytes.slice(), verbosity: 0 });
  try {
    const doc = await task.promise;
    expect(doc.numPages).toBe(2);
    expect(await searchDocument(doc as unknown as PDFDocumentProxy, original)).toHaveLength(0);
    expect(await searchDocument(doc as unknown as PDFDocumentProxy, replacement)).toMatchObject([{ pageNumber: 1 }]);
    for (const n of [1, 2]) {
      const page = await doc.getPage(n);
      const annotations = await page.getAnnotations();
      expect(annotations).toMatchObject([{ subtype: 'Link', rect: [40, 45, 205, 70] }]);
      expect(await doc.getPageIndex(annotations[0].dest[0])).toBe(2 - n);
      const { items } = await page.getTextContent();
      const text = items.flatMap(item => 'str' in item ? [item.str] : []).join('');
      expect(text).not.toContain(original);
      if (n === 1) expect(text).toContain(replacement);
    }
  } finally { await task.destroy(); }
  const reverse = await reviseBodyCopy(result.bytes, 1, replacement, lang === 'cid' ? '这项调查覆盖三个站点。' : lang === 'zh' ? '调查站点。' : 'The survey.');
  expect(reverse.kind).toBe('copy');
});

async function modified(transform: (doc: PDFDocument, ref: PDFRef, content: string) => void) {
  const doc = await PDFDocument.load(read('en-source.pdf'));
  const page = doc.getPage(0);
  transform(doc, page.node.get(name('Contents')) as PDFRef, streamText(page.node.Contents() as PDFRawStream));
  return doc.save({ useObjectStreams: false });
}

it.each([
  ['unsupported', (text: string) => text.replace('40 160 Tm', '240 160 Tm')],
  ['unsupported', (text: string) => text.replace('40 160 Tm', '40 193 Tm')],
  ['unsupported', (text: string) => text + '\nq 1 0 0 1 0 0 cm Q'],
  ['no-text', () => 'q 100 0 0 100 0 0 cm /Image1 Do Q'],
  ['not-unique', (text: string) => text.replace('River water quality', english)],
] as const)('falls back without exporting for %s pages', async (reason, transform) => {
  const bytes = await modified((doc, ref, text) => doc.context.assign(ref, doc.context.flateStream(transform(text))));
  expect(await reviseBodyCopy(bytes, 1, english, 'Test')).toEqual({ kind: 'suggestion', reason, text: 'Test' });
});

it('rejects signed, encrypted and shared streams', async () => {
  const signed = await modified(doc => { doc.context.register(doc.context.obj({ Type: 'Sig', ByteRange: [0, 20, 50, 80] })); });
  const encrypted = await modified(doc => {
    doc.context.trailerInfo.Encrypt = doc.context.register(doc.context.obj({ Filter: 'Standard' }));
  });
  for (const bytes of [signed, encrypted]) {
    expect(await reviseBodyCopy(bytes, 1, english, 'Test')).toMatchObject({ kind: 'suggestion', reason: 'protected' });
  }
  const shared = await modified((doc, ref) => doc.getPage(1).node.set(name('Contents'), ref));
  expect(await reviseBodyCopy(shared, 1, english, 'Test')).toMatchObject({ kind: 'suggestion', reason: 'unsupported' });
});

it('rejects missing glyphs, overflow, partial matches, multiline or empty replacements and malformed files', async () => {
  const source = read('en-source.pdf');
  for (const [text, reason] of [['星', 'missing-glyph'], [english.repeat(2), 'overflow'], ['a\nb', 'invalid'], ['', 'invalid']]) {
    expect(await reviseBodyCopy(source, 1, english, text)).toEqual({ kind: 'suggestion', text, reason });
  }
  expect(await reviseBodyCopy(source, 1, 'twelve', 'nine')).toMatchObject({ reason: 'not-unique' });
  expect(await reviseBodyCopy(source.subarray(0, 10), 1, english, 'nine')).toMatchObject({ kind: 'suggestion' });
});

const cidText = '这项调查覆盖十二个站点。';
const cidEdit = '这项调查覆盖九个站点。';

async function editCid(transform: (text: string, font: PDFDict, doc: PDFDocument) => string, replacement = cidEdit) {
  const doc = await PDFDocument.load(read('cid-source.pdf'), { updateMetadata: false });
  const node = doc.getPage(0).node;
  const fonts = node.Resources()!.lookup(name('Font'), PDFDict);
  const text = streamText(node.Contents() as PDFRawStream);
  const edited = transform(text, fonts.lookup(fonts.keys()[0], PDFDict), doc);
  doc.context.assign(node.get(name('Contents')) as PDFRef, doc.context.flateStream(edited));
  return reviseBodyCopy(await doc.save(), 1, cidText, replacement);
}

it('combines adjacent Tj operators and a TJ array before matching a complete sentence', async () => {
  const result = await editCid(text => text.replace(/\[<([a-f0-9]{12})([a-f0-9]+)>-40/, '<$1>Tj\n[<$2>-40'));
  if (result.kind !== 'copy') throw new Error(result.reason);
  const task = getDocument({ data: result.bytes.slice(), verbosity: 0 });
  try {
    const doc = await task.promise;
    const { items } = await (await doc.getPage(1)).getTextContent();
    const text = items.flatMap(item => 'str' in item ? [item.str] : []).join('');
    expect(text).toContain(cidEdit);
    expect(text).not.toContain(cidText);
  } finally { await task.destroy(); }
});

it('supports linear bfrange mappings and explicit ranges of equal widths', async () => {
  const result = await editCid((text, font, doc) => {
    const cmap = streamText(font.lookup(name('ToUnicode')) as PDFRawStream)
      .replace(/(\d+) beginbfchar\n<0001> <6c34>/, (_, n) =>
        '1 beginbfrange\n<0001> <0001> <6c34>\nendbfrange\n' + (Number(n) - 1) + ' beginbfchar');
    font.set(name('ToUnicode'), doc.context.register(doc.context.flateStream(cmap)));
    const child = font.lookup(name('DescendantFonts'), PDFArray).lookup(0, PDFDict);
    child.set(name('W'), doc.context.obj([1, 66, 1200]));
    return text;
  });
  expect(result.kind).toBe('copy');
});

it.each([
  ['a second column', '40 167 Tm', '240 167 Tm'],
  ['an overlapping baseline', '40 167 Tm', '40 121 Tm'],
  ['a rotated line', '15 0 0 -15', '0 15 15 0'],
  ['a horizontal Td move', '0 -2.2 Td', '5 -2.2 Td'],
  ['overlapping advances', '>-40<', '>20<'],
  ['an oversized gap', '>-40<', '>-340<'],
  ['an incomplete glyph code', '>-40<', '>-40<0'],
  ['an unmapped CID', '>-40<0012', '>-40<ffff'],
  ['an extra operation', '>-40<', '>]TJ\n1 0 0 1 1 0 cm\n[<'],
])('rejects %s instead of guessing about layout or encoding', async (_, source, target) => {
  const result = await editCid(text => {
    expect(text).toContain(source);
    return text.replace(source, target);
  });
  expect(result).toMatchObject({ kind: 'suggestion', text: cidEdit });
  expect(result).not.toHaveProperty('bytes');
});

it('does not move an ambiguous adjustment, edit a tagged link or use unseen glyphs', async () => {
  const source = read('cid-source.pdf');
  for (const [from, to, reason] of [
    [cidText, '调查九个站点。', 'unsupported'],
    ['查看采样方法', '查看采样', 'unsupported'],
    [cidText, '这项调查覆盖百个站点。', 'missing-glyph'],
    [cidText, '这项调查覆盖九十九个站点。', 'overflow'],
  ]) expect(await reviseBodyCopy(source, 1, from, to)).toEqual({ kind: 'suggestion', reason, text: to });
});

it('fails closed for vertical fonts, ambiguous codes, remapped GIDs or damaged embedded fonts', async () => {
  for (const mode of ['vertical', 'duplicate', 'remap', 'corrupt']) {
    const result = await editCid((text, font, doc) => {
      const child = font.lookup(name('DescendantFonts'), PDFArray).lookup(0, PDFDict);
      if (mode === 'vertical') font.set(name('Encoding'), name('Identity-V'));
      if (mode === 'remap') child.set(name('CIDToGIDMap'), doc.context.register(doc.context.flateStream('invalid')));
      if (mode === 'corrupt') child.lookup(name('FontDescriptor'), PDFDict)
        .set(name('FontFile2'), doc.context.register(doc.context.flateStream('invalid')));
      if (mode === 'duplicate') {
        const cmap = streamText(font.lookup(name('ToUnicode')) as PDFRawStream).replace('<0002> <6587>', '<0002> <6c34>');
        font.set(name('ToUnicode'), doc.context.register(doc.context.flateStream(cmap)));
      }
      return text;
    });
    expect(result.kind, mode).toBe('suggestion');
  }
});


it('refuses glyphs that overhang their advertised advances', async () => {
  const result = await editCid((text, font, doc) => {
    const child = font.lookup(name('DescendantFonts'), PDFArray).lookup(0, PDFDict);
    child.set(name('W'), doc.context.obj([1, 66, 100]));
    return text;
  });
  expect(result).toEqual({ kind: 'suggestion', reason: 'overflow', text: cidEdit });
});

const mixed = '样区A覆盖十二个站点。';
const mixedEdit = '样区A覆盖九个站点。';

function streams(doc: PDFDocument) {
  const array = doc.getPage(0).node.Contents() as PDFArray;
  return array.asArray().map(ref => doc.context.lookup(ref) as PDFRawStream);
}

it('locates the entire bilingual sentence across three streams and rewrites just the final CID span', async () => {
  const bytes = read('mixed-source.pdf');
  const result = await reviseBodyCopy(bytes, 1, mixed, mixedEdit);
  if (result.kind !== 'copy') throw new Error(result.reason);
  expect(hash(bytes)).toBe(manifest.mixed.sourceHash);
  expect(hash(result.bytes)).toBe(manifest.mixed.outputHash);
  expect(hash(read('mixed-revised.pdf'))).toBe(manifest.mixed.outputHash);
  const original = streams(await PDFDocument.load(bytes));
  const revised = streams(await PDFDocument.load(result.bytes));
  expect(revised).toHaveLength(3);
  for (const i of [0, 1]) expect(revised[i].getContents()).toEqual(original[i].getContents());
  expect(streamText(revised[1])).toContain('(A)Tj');
  expect(streamText(revised[2])).not.toEqual(streamText(original[2]));
  const task = getDocument({ data: result.bytes.slice(), verbosity: 0 });
  try {
    const pdf = await task.promise;
    expect(await searchDocument(pdf as unknown as PDFDocumentProxy, mixedEdit)).toMatchObject([{ pageNumber: 1 }]);
    expect(await searchDocument(pdf as unknown as PDFDocumentProxy, mixed)).toHaveLength(0);
    for (const page of [1, 2]) {
      const [link] = await (await pdf.getPage(page)).getAnnotations();
      expect(await pdf.getPageIndex(link.dest[0])).toBe(2 - page);
    }
  } finally { await task.destroy(); }
});

it('keeps Latin context fixed and rejects partial, cross-font and unseen edits', async () => {
  for (const [from, to] of [[mixed, mixedEdit.replace('A', 'B')], [mixed, '样区覆盖九个站点。'],
    ['覆盖十二个站点。', '覆盖九个站点。'], [mixed, '样区A覆盖八个站点。']]) {
    expect(await reviseBodyCopy(read('mixed-source.pdf'), 1, from, to)).toMatchObject({ kind: 'suggestion', text: to });
  }
});

it.each(['shared', 'duplicate', 'mid-token', 'cross-stream', 'wrong-map'])('refuses %s mixed stream edits', async mode => {
  const pdf = await PDFDocument.load(read('mixed-source.pdf'));
  const node = pdf.getPage(0).node;
  const refs = node.Contents() as PDFArray;
  const [,, last] = streams(pdf);
  if (mode === 'shared') pdf.getPage(1).node.set(name('Contents'), pdf.context.obj([refs.get(2)]));
  if (mode === 'duplicate') refs.push(refs.get(0));
  if (mode === 'wrong-map') {
    const latin = node.Resources()!.lookup(name('Font'), PDFDict).lookup(name('f-1-0'), PDFDict);
    const cmap = streamText(latin.lookup(name('ToUnicode')) as PDFRawStream);
    latin.set(name('ToUnicode'), pdf.context.register(pdf.context.flateStream(cmap.replace('<0041>', '<0042>'))));
  }
  if (mode === 'mid-token' || mode === 'cross-stream') {
    const text = streamText(last);
    const start = text.indexOf('<') + 9;
    const pieces = [text.slice(0, start), text.slice(start)];
    if (mode === 'cross-stream') {
      pieces[0] += '>Tj\n';
      pieces[1] = '<' + pieces[1];
    }
    pdf.context.assign(refs.get(2) as PDFRef, pdf.context.flateStream(pieces[0]));
    refs.push(pdf.context.register(pdf.context.flateStream(pieces[1])));
  }
  expect(await reviseBodyCopy(await pdf.save(), 1, mixed, mixedEdit)).toMatchObject({ kind: 'suggestion' });
});
