// Exercises the built app under its security policy. Run from the repository root after npm run build:
//   node design/phase32/tools/policy.mjs           all four runs, side by side
//   node design/phase32/tools/policy.mjs web report one run
// Shells: web (dist over HTTP) and desktop (the real desktop/main.cjs). Modes: report (watch only) and enforce
// (as shipped). ELECTRON may point to a local Electron binary. Nothing opens on screen.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';

// A 16 × 16 red JPEG 2000 image, written by OpenJPEG.
const JPX = 'AAAADGpQICANCocKAAAAFGZ0eXBqcDIgAAAAAGpwMiAAAAAtanAyaAAAABZpaGRyAAAAEAAAABAAAwcHAAAAAAAPY29scgEAAAAAABAAAAClanAyY/9P/1EALwAAAAAAEAAAABAAAAAAAAAAAAAAABAAAAAQAAAAAAAAAAAAAwcBAQcBAQcBAf9SAAwAAAABAQAEBAAB/1wABEBA/2QAJQABQ3JlYXRlZCBieSBPcGVuSlBFRyB2ZXJzaW9uIDIuNS40/5AACgAAAAAALQAB/5PH1A4RUFSv30h/gN+AiBQAXK/0nLA8AAAAAGEhL/9//9k=';
// One page-information segment: 16 × 16, default pixel black.
const JBIG2 = Uint8Array.from([0, 0, 0, 0, 48, 0, 1, 0, 0, 0, 19, 0, 0, 0, 16, 0, 0, 0, 16, 0, 0, 0, 0, 0, 0, 0, 0, 4, 0, 0]);

async function buildFixture() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([600, 800]);
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  page.drawText('The pilot covered three quiet sites.', { x: 60, y: 540, size: 16, font });
  const { context } = doc;
  const image = (bytes, dict) => context.register(context.stream(bytes, { Type: 'XObject', Subtype: 'Image', Width: 16, Height: 16, ...dict }));
  page.node.setXObject(PDFName.of('Jpx'), image(Uint8Array.from(Buffer.from(JPX, 'base64')), { Filter: 'JPXDecode', ColorSpace: 'DeviceRGB', BitsPerComponent: 8 }));
  page.node.setXObject(PDFName.of('Jbig'), image(JBIG2, { Filter: 'JBIG2Decode', ColorSpace: 'DeviceGray', BitsPerComponent: 1 }));
  const profile = context.register(context.stream(readFileSync('dist/pdf-assets/iccs/CGATS001Compat-v2-micro.icc'), { N: 4, Alternate: 'DeviceCMYK' }));
  // A Chinese font that isn't embedded, so its character map must be fetched.
  const cjk = context.register(context.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: 'STSong-Light', Encoding: 'UniGB-UCS2-H',
    DescendantFonts: [context.obj({ Type: 'Font', Subtype: 'CIDFontType0', BaseFont: 'STSong-Light', DW: 1000,
      CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('GB1'), Supplement: 4 },
      FontDescriptor: context.obj({ Type: 'FontDescriptor', FontName: 'STSong-Light', Flags: 6, FontBBox: [-25, -254, 1000, 880],
        ItalicAngle: 0, Ascent: 880, Descent: -120, CapHeight: 880, StemV: 93 }) })] }));
  page.node.setFontDictionary(PDFName.of('Cjk'), cjk);
  const resources = page.node.Resources();
  resources.set(PDFName.of('ColorSpace'), context.obj({ Icc: ['ICCBased', profile] }));
  const draw = context.stream(`q 60 0 0 60 60 610 cm /Jpx Do Q q 60 0 0 60 180 610 cm /Jbig Do Q
    q /Icc cs 1 0.6 0 0.1 sc 300 610 60 60 re f Q q 0 1 0 0 k 420 610 60 60 re f Q
    BT /Cjk 20 Tf 60 480 Td <65876863> Tj ET`);
  page.node.addContentStream(context.register(draw));
  return doc.save({ useObjectStreams: false });
}

async function runOne(shell, mode, pdf) {
  const temp = mkdtempSync(join(tmpdir(), 'lexi-policy-'));
  writeFileSync(join(temp, 'policy.pdf'), pdf);
  try {
    return await new Promise(done => {
      const child = spawn(process.env.ELECTRON || 'electron43', ['--ozone-platform=headless', '--ozone-override-screen-size=1600,1000', '--disable-gpu', 'design/phase32/tools/policy.cjs'], {
        env: { ...process.env, HOME: temp, XDG_CONFIG_HOME: temp, XDG_CACHE_HOME: temp, XDG_DATA_HOME: temp,
          POLICY_SHELL: shell, POLICY_MODE: mode, POLICY_TEMP: temp } });
      let output = '', errors = '';
      child.stdout.on('data', data => { output += data; });
      child.stderr.on('data', data => { errors += data; });
      child.on('close', () => {
        const line = output.split('\n').find(text => text.startsWith('RESULT '));
        done({ ...(line ? JSON.parse(line.slice(7)) : { shell, mode, failed: ['no result'], passed: [] }),
          notes: errors.split('\n').filter(text => text.includes('[note]')), ...(!line && { errors: errors.slice(-1500) }) });
      });
    });
  } finally {
    if (process.env.POLICY_KEEP) console.error('kept', temp);
    else rmSync(temp, { recursive: true, force: true });
  }
}

const [shell, mode] = process.argv.slice(2);
const pdf = await buildFixture();
const runs = shell ? [[shell, mode ?? 'enforce']] : [['web', 'report'], ['web', 'enforce'], ['desktop', 'report'], ['desktop', 'enforce']];
const results = await Promise.all(runs.map(([a, b]) => runOne(a, b, pdf)));
console.log(JSON.stringify(results, null, 2));
process.exitCode = results.some(result => result.failed.length) ? 1 : 0;
