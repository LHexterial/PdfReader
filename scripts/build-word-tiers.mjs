// node scripts/build-word-tiers.mjs <local ECDICT CSV>
// v1 codes[i] = character with value 65 + index in palette of levelBits | (band << 5)
// for the ith lemma in globally sorted, front-coded dictionary. Here
// each suffix follows one uppercase letter A..Z encoding the number of
// initial characters copied from the previous lemma (0..25, initially 0).
import { createReadStream, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

async function* rows(path) {
  let row = [], field = '', quoted = false, closing = false;
  for await (const chunk of createReadStream(path, { encoding: 'utf8' })) {
    for (const ch of chunk) {
      if (closing) {
        closing = false;
        if (ch === '"') {
          field += ch;
          continue;
        }
        quoted = false;
      }
      if (quoted) {
        if (ch === '"') closing = true;
        else field += ch;
      } else if (ch === '"' && !field) quoted = true;
      else if (ch === ',' || ch === '\n') {
        row.push(field);
        field = '';
        if (ch === '\n') {
          yield row;
          row = [];
        }
      } else if (ch !== '\r' && ch !== '\ufeff') field += ch;
    }
  }
  if (quoted && !closing) throw Error('Unclosed CSV quote');
  if (row.length || field) yield [...row, field];
}

function encode(words) {
  let previous = '', output = '';
  for (const word of words) {
    let n = 0;
    while (n < 25 && previous[n] === word[n]) n++;
    output += String.fromCharCode(65 + n) + word.slice(n);
    previous = word;
  }
  return output;
}

function firstSense(text) {
  const sense = text.split(/[,，;；\r\n]|\\n/, 1)[0].trim()
    .replace(/^(?:(?:[a-z]+\.|\[[^\]]*\])\s*)+/i, '');
  return Array.from(sense).slice(0, 10).join('');
}

const levels = ['cet4', 'cet6', 'ielts', 'toefl', 'gre'];
const bands = [2000, 5000, 10000, 20000];

export async function build(path, directory = 'src/data') {
  const words = new Map();
  let columns;
  for await (const row of rows(path)) {
    if (!columns) {
      columns = ['word', 'translation', 'tag', 'frq', 'exchange'].map(key => row.indexOf(key));
      if (columns.includes(-1)) throw Error('Missing ECDICT column');
      continue;
    }
    const [word, translation, tag, frq, exchange] = columns.map(i => row[i] ?? '');
    if (!/^[a-z][a-z'-]{0,46}[a-z]$/.test(word)) continue;
    if (exchange.split('/').some(x => x.startsWith('0:') && x.slice(2) !== word)) continue;
    const tags = tag.split(/\s+/);
    const bits = levels.reduce((mask, level, i) => tags.includes(level) ? mask | (1 << i) : mask, 0);
    const band = bands.findIndex(limit => +frq > 0 && +frq <= limit) + 1;
    if (bits || band) words.set(word, { bits, band, translation });
  }

  const m = {};
  const sorted = [...words.keys()].sort();
  const dictionary = encode(sorted);
  const masks = sorted.map(word => {
    const { bits, band } = words.get(word);
    return bits | (band << 5);
  });
  const frequencies = Array(160).fill(0);
  for (const mask of masks) frequencies[mask]++;
  const palette = [...new Set(masks)].sort((a, b) => frequencies[b] - frequencies[a]);
  const codes = masks.map(mask => String.fromCharCode(65 + palette.indexOf(mask))).join('');

  // Check the entire decoded stream against the source before writing.
  let previous = '', index = 0;
  for (const [token] of dictionary.matchAll(/[A-Z][a-z'-]+/g)) {
    previous = previous.slice(0, token.charCodeAt(0) - 65) + token.slice(1);
    if (previous !== sorted[index] || palette[codes.charCodeAt(index) - 65] !== masks[index]) {
      throw Error('Dictionary round trip failed at ' + index);
    }
    index++;
  }
  if (index !== words.size) throw Error('Incomplete dictionary');
  for (const word of sorted) {
    const { bits, translation } = words.get(word);
    if (bits && !(bits & 1)) {
      const meaning = firstSense(translation);
      if (meaning) m[word] = meaning;
    }
  }

  const values = [...words.values()];
  console.log('lemmas', words.size, 'meanings', Object.keys(m).length);
  levels.forEach((name, i) => console.log(name, values.filter(w => w.bits & (1 << i)).length));
  for (let i = 0; i <= bands.length; i++) console.log('band', i, values.filter(w => w.band === i).length);
  function output(name, data, limit) {
    const json = JSON.stringify(data);
    const size = gzipSync(json).length;
    console.log(name, Buffer.byteLength(json), 'B raw', size, 'B gzip');
    if (size > limit) process.exitCode = 1;
    writeFileSync(join(directory, name), json);
  }
  output('wordTiers.json', { v: 1, levels, bands, dictionary, palette, codes }, 60000);
  output('tierMeanings.json', { v: 1, m }, 160000);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await build(process.argv[2]);
