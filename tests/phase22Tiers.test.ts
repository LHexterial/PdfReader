import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { createTierSource, loadTierMeanings, loadWordTiers } from '../src/core/vocab/wordTiers';

const raw = readFileSync('src/data/wordTiers.json');
const data = JSON.parse(raw.toString());
const decoded = new Map<string, number>();
let previous = '';
for (const token of data.dictionary.split(/(?=[A-Z])/)) {
  previous = previous.substring(0, token.charCodeAt(0) - 65) + token.substring(1);
  decoded.set(previous, data.palette[data.codes.charCodeAt(decoded.size) - 65]);
}

it('checks decimal gzip budgets and round trips every packed word and code', async () => {
  expect(gzipSync(raw).length).toBeLessThanOrEqual(60000);
  expect(gzipSync(readFileSync('src/data/tierMeanings.json')).length).toBeLessThanOrEqual(160000);
  const tiers = await loadWordTiers();
  expect(decoded.size).toBe(18994);
  let last = '', dictionary = '', codes = '';
  for (const word of [...decoded.keys()].sort()) {
    let n = 0;
    while (n < 25 && last[n] === word[n]) n++;
    dictionary += String.fromCharCode(65 + n) + word.slice(n);
    const mask = decoded.get(word)!;
    codes += String.fromCharCode(65 + data.palette.indexOf(mask));
    last = word;
    const rank = data.levels.find((_: string, i: number) => mask & (1 << i));
    if (tiers.rank(word) !== rank || tiers.band(word) !== mask >> 5 || tiers.lemmaFor(word) !== word) {
      throw Error(word);
    }
  }
  expect(dictionary).toBe(data.dictionary);
  expect(codes).toBe(data.codes);
});

it('matches twenty manually checked ECDICT masks, bands and first senses', async () => {
  const tiers = await loadWordTiers(), meanings = await loadTierMeanings();
  const rows = [
    ['ability', 13, 1], ['abandon', 27, 2], ['abstract', 31, 2], ['abundant', 25, 3],
    ['abolish', 30, 3, '废止'], ['ambiguous', 30, 3, '不明确的'], ['fossil', 14, 3, '化石'],
    ['hypothesis', 30, 2, '假设'], ['robust', 30, 3, '健康的'], ['book', 4, 1, '书'],
    ['acclaim', 28, 4, '喝彩'], ['obsolete', 28, 3, '荒废的'], ['water', 4, 1, '水'],
    ['adroit', 24, 0, '灵巧的'], ['acoustic', 16, 4, '听觉的'], ['provenance', 16, 4, '起源'],
    ['spurious', 16, 4, '假造的'], ['ubiquitous', 16, 3, '无所不在的'], ['read', 0, 1], ['heuristic', 0, 4],
  ] as const;
  for (const [word, bits, band, meaning] of rows) {
    expect(decoded.get(word), word).toBe(bits | (band << 5));
    expect(tiers.band(word)).toBe(band);
    expect(meanings.get(word)).toBe(meaning);
  }
  expect([...meanings].every(([word, value]) => tiers.above(word, 'cet4') && [...value].length <= 10)).toBe(true);
});

it('caches independent packs and resolves the easiest tier and inflections', async () => {
  const tiers = await loadWordTiers(), meanings = await loadTierMeanings();
  expect(await loadWordTiers()).toBe(tiers);
  expect(await loadTierMeanings()).toBe(meanings);
  expect(tiers.lemmaFor('Hypotheses')).toBe('hypothesis');
  expect(tiers.lemmaFor('Zzqxx!')).toBe('zzqxx');
  expect(tiers.atOrBelow('read', 'gre')).toBe(false);
  expect(tiers.atOrBelow('abstract', 'cet4')).toBe(true);
  const source = createTierSource('ielts', tiers, meanings);
  expect(source.lemmaFor?.('aberrations')).toBe('aberration');
  expect(source.above('aberration')).toBe(true);
  expect(source.lemmaFor?.('interest')).toBe('interest');
  expect(source.above('interest')).toBe(false);
  expect(source.above('adroit')).toBe(true);
  expect(source.above('acclaim')).toBe(false);
  expect(source.above('stochastic')).toBe(false);
  // Band 1 (top 2,000 most frequent words) counts as known and is never suggested above level.
  expect(source.above('well')).toBe(false);
  expect(createTierSource('cet6', tiers, meanings).above('book')).toBe(false);
  expect(source.meaning('adroit')).toBe('灵巧的');
});

it('streams escaped quotes, multiline records, exact frequency cutoffs and exchange exclusions', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'tier-test-'));
  try {
    mkdirSync(join(cwd, 'src/data'), { recursive: true });
    writeFileSync(join(cwd, 'fixture.csv'), [
      '\uFEFFword,translation,tag,frq,exchange,definition',
      'alpha,"[计] n. 甲, 乙",gre,2000,,"quoted ""text""\nline"',
      'beta,"adj. 乙；丙",ielts,5000,,',
      'gamma,"vt. 丙\\n另",toefl,10000,,',
      'omega,丁,cet4,20000,0:omega,',
      'other,无,,20001,,',
      'went,去,cet6,3,p:went/0:go,',
      'Upper,大,cet6,2,,',
      'zero,零,,0,,',
    ].join('\r\n'));
    const script = '../scripts/build-word-tiers.mjs';
    const { build } = await import(script);
    await build(join(cwd, 'fixture.csv'), join(cwd, 'src/data'));
    const read = (name: string) => JSON.parse(readFileSync(join(cwd, 'src/data', name + '.json'), 'utf8'));
    const { dictionary, palette, codes } = read('wordTiers');
    expect(dictionary).toBe('AalphaAbetaAgammaAomega');
    expect([...codes].map(c => palette[c.charCodeAt(0) - 65])).toEqual([48, 68, 104, 129]);
    expect(read('tierMeanings').m).toEqual({ alpha: '甲', beta: '乙', gamma: '丙' });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
