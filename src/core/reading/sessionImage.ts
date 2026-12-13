import { createTranslator } from '../../i18n/message';
import type { ReadingSession, ReadingTheme, ResolvedLocale } from '../../types';
import { BANNER, sessionArt } from './rasterizeArt';
import { sessionDate, sessionStats } from './sessionFormat';

export const SESSION_IMAGE_WIDTH = 1080;
export const SESSION_IMAGE_HEIGHT = 1350;
const MAX_QUOTE_LINES = 6;
const MAX_WORDS = 5;
const FONT_WAIT_MS = 1500;

export const palettes = {
  light: {
    desk: '#f6f4ee', paper: '#fdfcf9', line: 'rgb(70 55 35 / .12)', ink: '#1f1d1a', muted: '#5c5852',
    ornament: '#736e67', accent: '#c0603c', chip: '#f4e6dd',
    motif: 'rgb(70 55 35 / .07)', motifStrong: 'rgb(70 55 35 / .14)',
  },
  sepia: {
    desk: '#ece4d3', paper: '#f7f1e4', line: 'rgb(90 60 25 / .14)', ink: '#2f261c', muted: '#5f5242',
    ornament: '#6e604e', accent: '#a8542f', chip: '#eedac6',
    motif: 'rgb(90 60 25 / .08)', motifStrong: 'rgb(90 60 25 / .16)',
  },
  dark: {
    desk: '#1f1e1c', paper: '#2a2926', line: 'rgb(255 245 230 / .10)', ink: '#ece9e2', muted: '#b5b0a7',
    ornament: '#97928a', accent: '#d9805c', chip: '#3a2c25',
    motif: 'rgb(255 245 230 / .045)', motifStrong: 'rgb(255 245 230 / .10)',
  },
};

const SERIF = '"Newsreader Variable", "Songti SC", "Noto Serif SC", Georgia, serif';
const SANS = '"DM Sans Variable", "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif';

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Waits (briefly) for the app fonts so the image never falls back to a default face. */
async function loadFonts() {
  const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
  if (!fonts?.load) return;
  const loads = Promise.all([
    fonts.load(`500 56px ${SERIF}`), fonts.load(`italic 400 44px ${SERIF}`), fonts.load(`420 30px ${SANS}`),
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
  session: ReadingSession, options: { theme: ReadingTheme; locale: ResolvedLocale; goalReached?: boolean },
): Promise<Blob> {
  const t = createTranslator(options.locale);
  const colors = palettes[options.theme];
  const [art] = await Promise.all([sessionArt(colors), loadFonts()]);
  const { ctx, toBlob } = createCanvas();
  const W = SESSION_IMAGE_WIDTH;
  const H = SESSION_IMAGE_HEIGHT;
  const left = 140;
  const width = W - left * 2;
  const measure = (text: string) => ctx.measureText(text).width;

  ctx.fillStyle = colors.desk;
  ctx.fillRect(0, 0, W, H);
  if (art.clothTile) {
    const cloth = ctx.createPattern(art.clothTile, 'repeat');
    if (cloth) {
      ctx.fillStyle = cloth;
      ctx.fillRect(0, 0, W, H);
    }
  }
  roundedRect(ctx, 72, 72, W - 144, H - 144, 36);
  ctx.fillStyle = colors.paper;
  ctx.fill();
  ctx.strokeStyle = colors.line;
  ctx.lineWidth = 2;
  ctx.stroke();

  if (art.bookplate) {
    for (const horizontal of [1, -1]) {
      for (const vertical of [1, -1]) {
        ctx.save();
        ctx.translate(horizontal === 1 ? 96 : W - 96, vertical === 1 ? 96 : H - 96);
        ctx.scale(horizontal, vertical);
        ctx.globalAlpha = .75;
        ctx.drawImage(art.bookplate, 0, 0, 56, 56);
        ctx.restore();
      }
    }
  }

  ctx.textBaseline = 'alphabetic';
  if (art.pageMark) ctx.drawImage(art.pageMark, left, 138, 40, 40);
  ctx.fillStyle = colors.ink;
  ctx.font = `500 34px ${SERIF}`;
  ctx.fillText('LexiPDF', art.pageMark ? left + 48 : left, 172);
  const sealed = session.finishedDocument && art.waxSeal;
  if (sealed) {
    ctx.save();
    ctx.translate(W - left - 40, 172);
    ctx.rotate(-Math.PI / 30);
    ctx.drawImage(sealed, -48, -48, 96, 96);
    ctx.restore();
  }
  ctx.fillStyle = colors.muted;
  ctx.font = `420 28px ${SANS}`;
  ctx.textAlign = 'right';
  ctx.fillText(sessionDate(session, options.locale), W - left - (sealed ? 112 : 0), 172);
  ctx.textAlign = 'left';

  let y = 268;
  ctx.fillStyle = colors.ink;
  ctx.font = `500 56px ${SERIF}`;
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
    ctx.font = `500 92px ${SERIF}`;
    ctx.fillText(stat.value, x, top + 92);
    ctx.fillStyle = colors.muted;
    ctx.font = `420 30px ${SANS}`;
    ctx.fillText(stat.unit, x, top + 134);
  });
  y += 330;

  if (options.goalReached) {
    // The label sits on the banner's paper band. A label that wouldn't fit with room to spare (a long translation)
    // falls back to a check and the full sentence, as the card does, instead of being squeezed.
    ctx.font = `560 26px ${SANS}`;
    const label = t('session.goalBanner');
    if (art.goalBanner && measure(label) <= BANNER.labelWidth) {
      ctx.drawImage(art.goalBanner, W / 2 - BANNER.width / 2, y, BANNER.width, BANNER.height);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = colors.ink;
      ctx.fillText(label, W / 2, y + BANNER.height * BANNER.bandCenter + 1);
    } else {
      ctx.font = `560 30px ${SANS}`;
      const sentence = t('session.goalReached');
      const textWidth = Math.min(measure(sentence), width - 48);
      const x = W / 2 - (textWidth + 44) / 2;
      const mid = y + BANNER.height / 2;
      ctx.strokeStyle = colors.accent;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x + 2, mid);
      ctx.lineTo(x + 11, mid + 9);
      ctx.lineTo(x + 28, mid - 10);
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = colors.ink;
      ctx.fillText(sentence, x + 44, mid, width - 48);
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    y += BANNER.height + 16;
  }

  const words = session.wordsSaved.slice(0, MAX_WORDS);
  const footerTop = H - 200;
  if (session.firstHighlightText) {
    ctx.font = `italic 400 44px ${SERIF}`;
    const available = footerTop - y - (words.length ? 100 : 16);
    const lines = wrapText(measure, session.firstHighlightText, width - 60, Math.min(MAX_QUOTE_LINES, Math.floor(available / 60)));
    if (art.quoteMark) ctx.drawImage(art.quoteMark, left, y + 4, 48, 36);
    ctx.fillStyle = colors.ink;
    lines.forEach((line, index) => ctx.fillText(line, left + 60, y + 40 + index * 60));
    y += lines.length * 60 + 28;
  }

  if (words.length) {
    ctx.font = `420 30px ${SANS}`;
    let x = left;
    for (const word of words) {
      const label = word.length > 24 ? `${word.slice(0, 23)}…` : word;
      const chipWidth = measure(label) + 44;
      if (x + chipWidth > left + width) {
        x = left;
        y += 64;
      }
      if (y + 66 > footerTop) break;
      roundedRect(ctx, x, y, chipWidth, 50, 25);
      ctx.fillStyle = colors.chip;
      ctx.fill();
      ctx.fillStyle = colors.ink;
      ctx.fillText(label, x + 22, y + 35);
      x += chipWidth + 14;
    }
  }

  ctx.fillStyle = colors.muted;
  if (art.vineTile) {
    ctx.save();
    ctx.translate(left, footerTop);
    const vine = ctx.createPattern(art.vineTile, 'repeat-x');
    if (vine) {
      ctx.fillStyle = vine;
      ctx.fillRect(0, 0, width, 32);
    }
    ctx.restore();
  }
  ctx.font = `420 26px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText(t('session.imageFooter'), W / 2, H - 124);
  return toBlob();
}
