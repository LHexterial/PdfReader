// Node 26. Fixed synthetic samples only. Never accept reader paths.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { reviseBodyCopy } from '../src/core/pdf/bodyRevision.ts';

const folder = new URL('../reports/phase27/body/', import.meta.url);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const results = {};
const poppler = (command, args, data) => execFileSync(command, [...args, '-'], { input: data, timeout: 15000, maxBuffer: 8 * 1024 * 1024 });
const raster = (bytes, page, dpi) => poppler('pdftoppm', ['-r', String(dpi), '-singlefile', '-f', String(page)], bytes);

function compare(before, after, page, dpi) {
  const a = raster(before, page, dpi);
  const b = raster(after, page, dpi);
  const scale = dpi / 72;
  const width = 480 * scale, height = 360 * scale;
  const header = Buffer.from('P6\n' + width + ' ' + height + '\n255\n');
  for (const image of [a, b]) {
    assert.ok(image.subarray(0, header.length).equals(header));
    assert.equal(image.length, header.length + 3 * width * height);
  }
  let changed = 0, outside = 0;
  const bounds = [width, height, 0, 0];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = header.length + (y * width + x) * 3;
    if (a.readUIntBE(i, 3) === b.readUIntBE(i, 3)) continue;
    changed++;
    bounds[0] = Math.min(bounds[0], x);
    bounds[1] = Math.min(bounds[1], y);
    bounds[2] = Math.max(bounds[2], x);
    bounds[3] = Math.max(bounds[3], y);
    // The source sentence starts at x=40, baseline y=193 in a 360pt page.
    if (page !== 1 || x < 38 * scale || x >= 262 * scale || y < 147 * scale || y >= 174 * scale) outside++;
  }
  assert.equal(outside, 0);
  assert.equal(changed > 0, page === 1);
  return { page, dpi, changed, outside, bounds: changed ? bounds : null };
}

for (const [lang, original, replacement] of [
  ['en', 'The survey included twelve sites.', 'The survey included nine sites.'],
  ['zh', '这项调查覆盖十二个站点。', '这项调查覆盖九个站点。'],
  ['cid', '这项调查覆盖十二个站点。', '这项调查覆盖九个站点。'],
  ['mixed', '样区A覆盖十二个站点。', '样区A覆盖九个站点。'],
]) {
  const input = new URL(lang + '-source.pdf', folder);
  const source = await readFile(input);
  const sourceHash = hash(source);
  const result = await reviseBodyCopy(source, 1, original, replacement);
  assert.equal(result.kind, 'copy', result.reason);
  const output = result.bytes;
  assert.equal(hash(source), sourceHash);
  const extract = bytes => poppler('pdftotext', ['-layout', '-enc', 'UTF-8', '-'], bytes).toString();
  const before = extract(source), after = extract(output);
  assert.ok(before.includes(original) && after.includes(replacement) && !after.includes(original));
  assert.equal(after, before.replace(original, replacement));
  const comparisons = [144, 288].flatMap(dpi => [1, 2].map(page => compare(source, output, page, dpi)));
  await writeFile(new URL(lang + '-revised.pdf', folder), output);
  assert.equal(hash(await readFile(input)), sourceHash);
  results[lang] = { original, replacement, sourceHash, outputHash: hash(output), comparisons };
}
await writeFile(new URL('verification.json', folder), JSON.stringify(results, null, 2) + '\n');
console.log('Poppler text and pixel checks passed for all samples.');
