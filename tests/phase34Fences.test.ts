import { expect, it } from 'vitest';
import * as reference from '../design/phase34/reference/fences.mjs';
import { mapCites, platesIn, recentPlates, replacePlate } from '../src/core/sheet/fences';

const fence = (body: string) => '```plate\n' + body + '\n```';

it('preserves surrounding text, longer delimiters, literal dollars and incomplete plates', () => {
  const text = 'A\n' + fence('one') + '`\nB\n````plate\ntwo\n```';
  expect(platesIn(text)).toEqual(reference.platesIn(text));
  expect(platesIn(text).map(p => p.closed)).toEqual([true, false]);
  expect(platesIn('```plates\n{}\n```')).toEqual([]);
  expect(replacePlate(text, 1, 'new')).toBe(text);
  expect(replacePlate(text, 0, '$&$1\n')).toBe(text.replace('one', () => '$&$1'));
});

it('moves and deduplicates only cite arrays', () => {
  const body = JSON.stringify({ title: '"cites":["s3"]', cites: ['s3', 's3', 's9'] });
  const move = (id: string) => id === 's3' ? 'p. 6' : undefined;
  expect(mapCites(body, move)).toEqual(reference.mapCites(body, move));
  expect(JSON.parse(mapCites(body, move))).toEqual({ title: '"cites":["s3"]', cites: ['p. 6'] });
});

it('keeps the last three across all turns, including multiple plates per turn', () => {
  const texts = ['1\n2', '3', '', '4'].map(s => s && s.split('\n').map(fence).join('\n'));
  const line = (s: string) => '[' + s + ']';
  expect(recentPlates(texts, line)).toEqual(reference.recentPlates(texts, line));
  expect(recentPlates(texts, line)).toEqual(['[1]\n' + fence('2'), fence('3'), '', fence('4')]);
});
