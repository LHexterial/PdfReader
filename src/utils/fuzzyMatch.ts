/*
 * Command palette matching (Phase 16 §2.8): case-insensitive substring and word-start matches for any script, plus pinyin
 * initials for Chinese ("ydd" finds 阅读灯). Initials come from the browser's own pinyin collation, so no dictionary ships.
 */
const LETTERS = 'abcdefghjklmnopqrstwxyz';
/** The first character (in pinyin collation order) whose reading starts with each letter above. */
const BOUNDARIES = [...'吖丷嚓咑妸发旮哈丌咔垃呣拏喔妑七呥仨他屲夕丫帀'];
const HAN = /[㐀-鿿豈-﫿]/;

let collator: Intl.Collator | null | undefined;
const initials = new Map<string, string>();

/** The pinyin initial of one Han character, or '' when the platform has no pinyin collation. */
export function pinyinInitial(char: string): string {
  if (!HAN.test(char)) return '';
  const cached = initials.get(char);
  if (cached !== undefined) return cached;
  if (collator === undefined) {
    try {
      collator = new Intl.Collator('zh-Hans-CN-u-co-pinyin');
      // Engines without the pinyin tailoring sort by code point; then the boundaries are out of order.
      if (collator.compare('阿', '八') >= 0 || collator.compare('八', '哒') >= 0) collator = null;
    } catch {
      collator = null;
    }
  }
  let letter = '';
  if (collator) {
    for (let index = 0; index < BOUNDARIES.length; index++) {
      if (collator.compare(BOUNDARIES[index], char) <= 0) letter = LETTERS[index];
      else break;
    }
  }
  initials.set(char, letter);
  return letter;
}

export interface MatchResult {
  /** Higher is better. */
  score: number;
  /** Indices of matched characters in the label (for highlighting). */
  indices: number[];
}

/** Scores `label` against `query`; undefined when it does not match. */
export function fuzzyMatch(label: string, query: string): MatchResult | undefined {
  const needle = query.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!needle) return { score: 0, indices: [] };
  const chars = [...label];
  const lower = chars.map((char) => char.toLowerCase());
  const text = lower.join('');
  const at = text.indexOf(needle);
  if (at >= 0) {
    // Code-unit offset → character index.
    const start = [...text.slice(0, at)].length;
    const length = [...needle].length;
    const wordStart = start === 0 || /[\s\-_/·:：（(]/.test(lower[start - 1]);
    return { score: (start === 0 ? 300 : wordStart ? 200 : 100) - start, indices: Array.from({ length }, (_, i) => start + i) };
  }
  // Pinyin initials (Han) and word initials (Latin), in order: "ydd" → 阅读灯, "fw" → Fit width.
  const compact = needle.replace(/ /g, '');
  const indices: number[] = [];
  let next = 0;
  for (let index = 0; index < chars.length && next < compact.length; index++) {
    const char = chars[index];
    const han = pinyinInitial(char);
    const latinStart = /[a-z0-9]/i.test(char) && (index === 0 || !/[a-z0-9]/i.test(chars[index - 1]));
    const key = han || (latinStart ? lower[index] : '');
    if (key && key === compact[next]) {
      indices.push(index);
      next++;
    }
  }
  if (next < compact.length) return undefined;
  return { score: 50 - (indices[0] ?? 0), indices };
}
