// Development-only page. No access to reader state, accounts or user documents.
import { getDocument } from 'pdfjs-dist';
import '../core/pdf/pdfWorker';
import type { BodyRevision } from '../core/pdf/bodyRevision';
import { downloadFile } from '../utils/download';
import { sha256 } from '../utils/sha256';
import samples from '../../reports/phase27/body/verification.json';

const sample = document.querySelector<HTMLSelectElement>('#sample')!;
const original = document.querySelector<HTMLInputElement>('#original')!;
const replacement = document.querySelector<HTMLInputElement>('#replacement')!;
const save = document.querySelector<HTMLButtonElement>('#save')!;
const status = document.querySelector<HTMLElement>('#status')!;
const before = document.querySelector<HTMLElement>('#before')!;
const after = document.querySelector<HTMLElement>('#after')!;
const reasons = {
  'missing-glyph': '原页字体不包含所需字形。', overflow: '文字超出原有行宽或字形边界。',
  unsupported: '请只修改同一字体中的一段中文，保留其他文字和原有字距。',
  'not-unique': '无法唯一定位要修改的段落。', 'no-text': '没有可替换的文字。',
  protected: '文档受保护。', invalid: '请输入与原句不同的文字。',
};

async function inspect(bytes: Uint8Array<ArrayBuffer>) {
  const task = getDocument({ data: bytes.slice() });
  try {
    const doc = await task.promise;
    if (doc.numPages !== 2) throw new Error('Unexpected page count');
    const pages = [];
    for (const n of [1, 2]) {
      const page = await doc.getPage(n);
      const links = await page.getAnnotations();
      if (links.length !== 1 || links[0].subtype !== 'Link' || await doc.getPageIndex(links[0].dest[0]) !== 2 - n)
        throw new Error('Unexpected link');
      const content = await page.getTextContent();
      const text = content.items.flatMap(item => 'str' in item ? [item.str] : []).join('');
      const canvas = document.createElement('canvas');
      const viewport = page.getViewport({ scale: 2 });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      await page.render({ canvas, viewport }).promise;
      const pixels = new Uint32Array(ctx.getImageData(0, 0, canvas.width, canvas.height).data.buffer);
      pages.push({ canvas, pixels, text, rect: JSON.stringify(links[0].rect) });
    }
    return pages;
  } finally { await task.destroy(); }
}

type Preview = Awaited<ReturnType<typeof inspect>>;
function verify(source: Preview, revised: Preview, from: string, to: string) {
  let changed = 0;
  for (const [i, page] of source.entries()) {
    const next = revised[i];
    const expected = i === 0 ? page.text.replace(from, () => to) : page.text;
    if (page.rect !== next.rect || expected !== next.text || next.text.includes(from)
      || page.canvas.width !== next.canvas.width || page.canvas.height !== next.canvas.height) return false;
    for (let p = 0; p < page.pixels.length; p++) {
      if (page.pixels[p] === next.pixels[p]) continue;
      const x = p % page.canvas.width, y = Math.floor(p / page.canvas.width);
      if (i !== 0 || x < 76 || x >= 524 || y < 294 || y >= 348) return false;
      changed++;
    }
  }
  return changed > 0;
}

let generation = 0;
let worker: Worker | undefined;
let timer: number | undefined;
let output: Uint8Array<ArrayBuffer> | undefined;
let source: { bytes: Uint8Array<ArrayBuffer>; preview: Preview } | undefined;

function invalidate() {
  worker?.terminate();
  window.clearTimeout(timer);
  save.disabled = true;
  output = undefined;
  after.replaceChildren();
  return ++generation;
}

function preview() {
  const id = invalidate();
  const input = source;
  if (!input) return;
  const from = original.value, to = replacement.value;
  status.textContent = '正在核对文字、链接和页面像素…';
  const fail = () => {
    if (generation !== id) return;
    invalidate();
    status.textContent = '副本未通过检查，已停止导出。';
  };
  timer = window.setTimeout(() => {
    try {
      const job = worker = new Worker(new URL('./bodyLabWorker.ts', import.meta.url), { type: 'module' });
      job.onerror = job.onmessageerror = fail;
      job.onmessage = async ({ data }: MessageEvent<BodyRevision>) => {
        job.terminate();
        if (id !== generation) return;
        if (data.kind === 'suggestion') {
          status.textContent = reasons[data.reason];
          return;
        }
        try {
          const bytes = new Uint8Array(data.bytes);
          const revised = await inspect(bytes);
          if (id !== generation) return;
          if (!verify(input.preview, revised, from, to)) return fail();
          after.replaceChildren(revised[0].canvas);
          output = bytes;
          save.disabled = false;
          status.textContent = '已核对两页文字与链接，替换区域外像素一致。';
        } catch { fail(); }
      };
      job.postMessage({ bytes: input.bytes, original: from, replacement: to });
    } catch { fail(); }
  }, 250);
}

async function load() {
  const id = invalidate();
  source = undefined;
  before.replaceChildren();
  replacement.disabled = true;
  status.textContent = '正在加载样本…';
  const key = sample.value as keyof typeof samples;
  const fixture = samples[key];
  original.value = fixture.original;
  replacement.value = fixture.replacement;
  try {
    const response = await fetch('/reports/phase27/body/' + key + '-source.pdf');
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (await sha256(bytes) !== fixture.sourceHash) throw new Error('Fixture changed');
    const pages = await inspect(bytes);
    if (generation !== id) return;
    source = { bytes, preview: pages };
    before.replaceChildren(pages[0].canvas);
    replacement.disabled = false;
    preview();
  } catch {
    if (generation === id) status.textContent = '无法打开样本或校验原件，请重新选择。';
  }
}
sample.onchange = load;
replacement.oninput = preview;
save.onclick = () => {
  if (output) downloadFile('LexiPDF-' + sample.value + '-revised.pdf', output, 'application/pdf');
};
void load();
