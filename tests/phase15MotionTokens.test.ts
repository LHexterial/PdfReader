import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DURATION, EASING, EXIT_FACTOR, STAGGER_MS, exitDuration } from '../src/utils/motionTokens';

const SRC = resolve(__dirname, '../src');
const TOKEN_FILES = new Set(['styles/motion.css', 'styles/tokens.css']);

function walk(dir: string, extensions: readonly string[]): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path, extensions);
    return extensions.some((extension) => name.endsWith(extension)) ? [path] : [];
  });
}

const cssFiles = walk(SRC, ['.css']).map((path) => ({ name: relative(SRC, path), text: readFileSync(path, 'utf8') }));
const scriptFiles = walk(SRC, ['.ts', '.tsx']).map((path) => ({ name: relative(SRC, path), text: readFileSync(path, 'utf8') }));
const motionCss = readFileSync(join(SRC, 'styles/motion.css'), 'utf8');

/** Declarations without comments, one per entry, with the file and the 1-based line they start on. */
function declarations(file: { name: string; text: string }) {
  const lines = file.text.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' ')).split('\n');
  return lines.map((text, index) => ({ file: file.name, line: index + 1, text }));
}

function token(name: string) {
  const match = motionCss.match(new RegExp(`--${name}:\\s*([^;]+);`));
  if (!match) throw new Error(`motion.css has no --${name}`);
  return match[1].trim();
}

describe('Phase 15 motion tokens', () => {
  it('keeps the TypeScript mirror in step with motion.css', () => {
    expect(`${DURATION[1]}ms`).toBe(token('dur-1'));
    expect(`${DURATION[2]}ms`).toBe(token('dur-2'));
    expect(`${DURATION[3]}ms`).toBe(token('dur-3'));
    expect(`${DURATION[4]}ms`).toBe(token('dur-4'));
    expect(`${DURATION.pulse}ms`).toBe(token('dur-pulse'));
    expect(`${DURATION.spin}ms`).toBe(token('dur-spin'));
    expect(`${STAGGER_MS}ms`).toBe(token('stagger'));
    expect(EASING.standard).toBe(token('ease-standard'));
    expect(EASING.enter).toBe(token('ease-enter'));
    expect(EASING.exit).toBe(token('ease-exit'));
    expect(String(EXIT_FACTOR)).toBe(`0${token('exit-factor')}`);
    expect(exitDuration(3)).toBe(168);
  });

  it('allows easing curves only in motion.css and motionTokens.ts', () => {
    const offenders = [
      ...cssFiles.filter(({ name }) => name !== 'styles/motion.css').flatMap(declarations)
        .filter(({ text }) => /cubic-bezier\(|\blinear\(/.test(text)),
      ...scriptFiles.filter(({ name }) => name !== 'utils/motionTokens.ts').flatMap(declarations)
        .filter(({ text }) => /cubic-bezier\(/.test(text)),
    ].map(({ file, line, text }) => `${file}:${line}: ${text.trim()}`);
    expect(offenders).toEqual([]);
  });

  it('allows sub-second CSS durations only as tokens', () => {
    // Instant (0s / 1ms) and slow ambient effects (1s and longer) are written in place on purpose.
    const offenders = cssFiles.filter(({ name }) => name !== 'styles/motion.css').flatMap(declarations)
      .flatMap(({ file, line, text }) => [...text.matchAll(/(?<![\w.#-])(\d*\.?\d+)(ms|s)\b/g)]
        .map(([literal, value, unit]) => ({ literal, ms: Number(value) * (unit === 's' ? 1000 : 1), file, line })))
      .filter(({ ms }) => ms > 1 && ms < 1000)
      .map(({ file, line, literal }) => `${file}:${line}: ${literal}`);
    expect(offenders).toEqual([]);
  });

  it('allows color literals only in tokens.css', () => {
    const allowed = [
      // An alpha mask: only the opacity of these colors is used.
      /mask-image|^\s*#000 calc\(100% - 14px\)/,
      // ::backdrop does not inherit custom properties in every supported browser.
      /^\.password-dialog::backdrop /,
    ];
    const offenders = cssFiles.filter(({ name }) => !TOKEN_FILES.has(name)).flatMap(declarations)
      .filter(({ text }) => /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab)\(\s*[\d.]/i.test(text))
      .filter(({ text }) => !allowed.some((pattern) => pattern.test(text)))
      .map(({ file, line, text }) => `${file}:${line}: ${text.trim()}`);
    expect(offenders).toEqual([]);
  });

  it('defines every theme color once per theme in tokens.css', () => {
    const tokens = readFileSync(join(SRC, 'styles/tokens.css'), 'utf8');
    for (const name of ['--desk', '--surface', '--ink', '--accent', '--primary', '--selection', '--page-shadow']) {
      expect(tokens.match(new RegExp(`^\\s*${name}:`, 'gm'))?.length, name).toBeGreaterThanOrEqual(2);
    }
    const app = readFileSync(join(SRC, 'styles/app.css'), 'utf8');
    expect(app).not.toMatch(/^\s*--(desk|surface|ink|accent):/m);
  });
});
