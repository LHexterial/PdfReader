import { getDatabase } from '../storage/db';
import type { DictEntry } from '../../types';

export function dictionaryKey(word: string) {
  return word.normalize('NFKC').trim().toLowerCase().replace(/’/g, "'");
}

function field(value: unknown) {
  return typeof value === 'string' ? value.replaceAll('\\n', '\n').trim() || undefined : undefined;
}

function toEntry(value: unknown, key?: string): DictEntry | undefined {
  if (typeof value === 'string' && key) value = { zh: value };
  if (!value || typeof value !== 'object') return;
  const record = value as Record<string, unknown>;
  const word = dictionaryKey(key ?? field(record.word) ?? '');
  const zh = field(record.zh) ?? field(record.translation);
  if (!word || !zh) return;
  return {
    word, zh,
    en: field(record.en) ?? field(record.definition),
    phonetic: field(record.phonetic),
    pos: field(record.pos) ?? field(record.partOfSpeech),
  };
}

function* csvRows(text: string) {
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let closed = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
        closed = true;
      } else {
        cell += char;
      }
    } else if (char === ',' || char === '\r' || char === '\n') {
      row.push(cell);
      cell = '';
      closed = false;
      if (char !== ',') {
        if (char === '\r' && text[i + 1] === '\n') i++;
        yield row;
        row = [];
      }
    } else if (closed && /[ \t]/.test(char)) {
      continue;
    } else if (char === '"' && !closed && !cell.trim()) {
      cell = '';
      quoted = true;
    } else if (closed || char === '"') {
      throw new Error('Invalid CSV quoting.');
    } else {
      cell += char;
    }
  }
  if (quoted) throw new Error('The CSV contains an unclosed quoted field.');
  if (cell || row.length || closed) yield [...row, cell];
}

export function parseDictionary(input: string, format: 'json' | 'csv'): DictEntry[] {
  const text = input.replace(/^\uFEFF/, '');
  const entries = new Map<string, DictEntry>();
  const add = (value: unknown, key?: string) => {
    const entry = toEntry(value, key);
    if (entry) entries.set(entry.word, entry);
  };
  if (format === 'json') {
    const data: unknown = JSON.parse(text);
    if (Array.isArray(data)) data.forEach((item) => add(item));
    else if (data && typeof data === 'object') Object.entries(data).forEach(([key, value]) => add(value, key));
    else throw new Error('Use a JSON array or an object keyed by word.');
  } else {
    const rows = csvRows(text);
    let header: string[] | undefined;
    for (const row of rows) {
      if (!row.some((cell) => cell.trim())) continue;
      if (!header) {
        header = row.map((cell) => cell.trim().toLowerCase());
        if (!header.includes('word') || !(header.includes('translation') || header.includes('zh'))) {
          throw new Error('The CSV needs word and translation (or zh) columns.');
        }
      } else {
        add(Object.fromEntries(header.map((key, i) => [key, row[i]])));
      }
    }
  }
  return [...entries.values()];
}

export const customDictionary = {
  async count() {
    return (await getDatabase()).count('customDict');
  },
  async lookup(candidates: string[]) {
    const tx = (await getDatabase()).transaction('customDict');
    const entries = await Promise.all(candidates.map((word) => tx.store.get(dictionaryKey(word))));
    return entries.find((entry) => entry !== undefined);
  },
  async import(input: string, format: 'json' | 'csv') {
    const entries = parseDictionary(input, format);
    if (!entries.length) throw new Error('No dictionary entries with translations were found.');
    const tx = (await getDatabase()).transaction('customDict', 'readwrite');
    const { store } = tx;
    // Keep the entire import atomic and limit pending requests for large ECDICT files.
    const writes = async () => {
      for (let start = 0; start < entries.length; start += 1000) {
        await Promise.all(entries.slice(start, start + 1000).map((entry) => store.put(entry, entry.word)));
      }
      return store.count();
    };
    const [count] = await Promise.all([writes(), tx.done]);
    return { imported: entries.length, count };
  },
  async clear() {
    await (await getDatabase()).clear('customDict');
  },
};
