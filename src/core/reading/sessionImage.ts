import { createTranslator } from '../../i18n/message';
import type { ReadingSession, ReadingTheme, ResolvedLocale } from '../../types';
import { sessionDate, sessionStats } from './sessionFormat';

export const SESSION_IMAGE_WIDTH = 1080;
export const SESSION_IMAGE_HEIGHT = 1350;
const MAX_QUOTE_LINES = 6;
const MAX_WORDS = 5;
const FONT_WAIT_MS = 1500;

const palettes: Record<ReadingTheme, { desk: string; paper: string; line: string; ink: string; muted: string; accent: string; chip: string }> = {
  light: { desk: '#f4f3ef', paper: '#fffefa', line: '#e7e5e0', ink: '#1c1917', muted: '#66635e', accent: '#4f46e5', chip: '#eeebfb' },
  sepia: { desk: '#eae2d0', paper: '#faf3e5', line: '#e1d5bb', ink: '#32271d', muted: '#685a49', accent: '#805a32', chip: '#ede0c4' },
  dark: { desk: '#141517', paper: '#1d1f23', line: '#303237', ink: '#f0efed', muted: '#b4b4be', accent: '#a9a3ff', chip: '#312d49' },
};

const SERIF = '"Newsreader Variable", "Songti SC", "Noto Serif SC", Georgia, serif';
const SANS = '"DM Sans Variable", "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif';

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Waits (briefly) for the app fonts so the image never falls back to a default face. */
async function loadFonts() {
  const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
  if (!fonts?.load) return;
  const loads = Promise.all([
    fonts.load(`600 56px ${SERIF}`), fonts.load(`italic 400 44px ${SERIF}`), fonts.load(`500 30px ${SANS}`),
  ]).catch(() => undefined);
  await Promise.race([loads, new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS))]);
}

/** Wraps words and CJK characters, splitting oversized tokens at filename and URL separators when possible. */
export function wrapText(measure: (text: string) => number, text: string, maxWidth: number, maxLines: number) {
  if (maxLines < 1) return [];
  const tokens = text.replace(/\s+/g, ' ').trim().match(/[⺀-鿿豈-﫿＀-￯]|[^\s⺀-鿿豈-﫿＀-￯]+|\s/g) ?? [];
  const lines: string[] = [];
  let line = '';
  let truncated = false;
  wrap:
  for (const token of tokens) {
    const parts = token === ' ' || measure(token) <= maxWidth ? [token]
      : token.split(/(?<=[-\/_.])/).flatMap((part) => measure(part) <= maxWidth ? [part] : Array.from(part));
    for (const part of parts) {
      const next = line ? line + part : part.trimStart();
      if (measure(next.trimEnd()) <= maxWidth) {
        line = next;
        continue;
      }
      if (line) lines.push(line.trimEnd());
      line = '';
      if (lines.length >= maxLines || measure(part) > maxWidth) {
        truncated = true;
        break wrap;
      }
      line = part;
    }
  }
  if (line) lines.push(line.trimEnd());
  if (truncated && measure('…') <= maxWidth) {
    const last = Array.from(lines.pop() ?? '');
    while (measure(`${last.join('').trimEnd()}…`) > maxWidth) last.pop();
    lines.push(`${last.join('').trimEnd()}…`);
  }
  return lines;
}

function roundedRect(ctx: Context, x: number, y: number, width: number, height: number, radius: number) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function createCanvas(): { ctx: Context; toBlob: () => Promise<Blob> } {
  if (typeof OffscreenCanvas === 'function') {
    const canvas = new OffscreenCanvas(SESSION_IMAGE_WIDTH, SESSION_IMAGE_HEIGHT);
    const ctx = canvas.getContext('2d');
    if (ctx) return { ctx, toBlob: () => canvas.convertToBlob({ type: 'image/png' }) };
  }
  const canvas = document.createElement('canvas');
  canvas.width = SESSION_IMAGE_WIDTH;
  canvas.height = SESSION_IMAGE_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable.');
  return {
    ctx,
    toBlob: () => new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (
      blob ? resolve(blob) : reject(new Error('Could not encode the image.'))), 'image/png')),
  };
}

/**
 * Draws a 1080 × 1350 PNG summary of a reading session in the current theme. It carries only the document name,
 * the date, the session numbers, the first highlight and the saved words — never settings or account data.
 */
export async function renderSessionImage(
  session: ReadingSession, options: { theme: ReadingTheme; locale: ResolvedLocale },
): Promise<Blob> {
  await loadFonts();
  const t = createTranslator(options.locale);
  const colors = palettes[options.theme];
  const { ctx, toBlob } = createCanvas();
  const W = SESSION_IMAGE_WIDTH;
  const H = SESSION_IMAGE_HEIGHT;
  const left = 140;
  const width = W - left * 2;
  const measure = (text: string) => ctx.measureText(text).width;

  ctx.fillStyle = colors.desk;
  ctx.fillRect(0, 0, W, H);
  roundedRect(ctx, 72, 72, W - 144, H - 144, 36);
  ctx.fillStyle = colors.paper;
  ctx.fill();
  ctx.strokeStyle = colors.line;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = colors.accent;
  ctx.font = `600 30px ${SANS}`;
  ctx.fillText('LexiPDF', left, 172);
  ctx.fillStyle = colors.muted;
  ctx.font = `500 30px ${SANS}`;
  ctx.textAlign = 'right';
  ctx.fillText(sessionDate(session, options.locale), W - left, 172);
  ctx.textAlign = 'left';

  let y = 268;
  ctx.fillStyle = colors.ink;
  ctx.font = `600 56px ${SERIF}`;
  for (const line of wrapText(measure, session.documentName || t('session.untitled'), width, 2)) {
    ctx.fillText(line, left, y);
    y += 68;
  }
  y += 10;
  ctx.fillStyle = colors.line;
  ctx.fillRect(left, y, width, 2);
  y += 40;

  const stats = sessionStats(session, options.locale, t);
  const column = width / 2;
  stats.forEach((stat, index) => {
    const x = left + (index % 2) * column;
    const top = y + Math.floor(index / 2) * 150;
    ctx.fillStyle = colors.ink;
    ctx.font = `600 92px ${SERIF}`;
    ctx.fillText(stat.value, x, top + 92);
    ctx.fillStyle = colors.muted;
    ctx.font = `500 30px ${SANS}`;
    ctx.fillText(stat.unit, x, top + 134);
  });
  y += 330;

  if (session.firstHighlightText) {
    ctx.font = `italic 400 44px ${SERIF}`;
    const lines = wrapText(measure, `“${session.firstHighlightText}”`, width - 36, MAX_QUOTE_LINES);
    ctx.fillStyle = colors.accent;
    ctx.fillRect(left, y - 4, 5, lines.length * 60 - 4);
    ctx.fillStyle = colors.ink;
    lines.forEach((line, index) => ctx.fillText(line, left + 36, y + 40 + index * 60));
    y += lines.length * 60 + 50;
  }

  const words = session.wordsSaved.slice(0, MAX_WORDS);
  if (words.length) {
    ctx.font = `500 30px ${SANS}`;
    let x = left;
    for (const word of words) {
      const label = word.length > 24 ? `${word.slice(0, 23)}…` : word;
      const chipWidth = measure(label) + 44;
      if (x + chipWidth > left + width) {
        x = left;
        y += 64;
      }
      if (y > H - 220) break;
      roundedRect(ctx, x, y, chipWidth, 50, 25);
      ctx.fillStyle = colors.chip;
      ctx.fill();
      ctx.fillStyle = colors.ink;
      ctx.fillText(label, x + 22, y + 35);
      x += chipWidth + 14;
    }
  }

  ctx.fillStyle = colors.muted;
  ctx.font = `500 26px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText(t('session.imageFooter'), W / 2, H - 124);
  return toBlob();
}
