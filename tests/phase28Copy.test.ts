import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { enMessages } from '../src/i18n/en';
import { zhCNMessages } from '../src/i18n/zh-CN';

// Phase 28 brief §4.8 and work order WP0 step 3: the strings table is the source of truth, so this test reads it
// at test time instead of keeping a second copy. A row is `| `key` | English | 简体中文 | Used by |`; a key in
// italics (`*`key`*`) already existed and changes its value in this phase.
interface CopyRow { key: string; en: string; zh: string; changed: boolean }

function readCopyTable(): CopyRow[] {
  return readFileSync('design/phase28/copy/strings.md', 'utf8')
    .split(/\r?\n/)
    .filter(line => /^\|\s*\*?`/.test(line))
    .map(line => {
      const cells = line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
      expect(cells, line).toHaveLength(4);
      const [name, en, zh] = cells;
      const match = /^(\*?)`([^`]+)`\1$/.exec(name);
      expect(match, line).not.toBeNull();
      return { key: match![2], en, zh, changed: match![1] === '*' };
    });
}

const rows = readCopyTable();
// whatsNew.* values belong to WP13 (brief §4.8), so they are checked only from the release on.
const checked = rows.filter(row => !row.key.startsWith('whatsNew.'));

describe('Phase 28 copy', () => {
  it('reads the whole strings table: 113 new keys, one changed value and two release values', () => {
    expect(rows).toHaveLength(116);
    expect(new Set(rows.map(row => row.key)).size).toBe(rows.length);
    expect(rows.filter(row => row.changed).map(row => row.key).sort())
      .toEqual(['backup.includeReadingStats', 'whatsNew.body', 'whatsNew.title']);
  });

  for (const row of checked) {
    it(`has ${row.key} in both locales with the exact text`, () => {
      expect(enMessages).toHaveProperty([row.key], row.en);
      expect(zhCNMessages).toHaveProperty([row.key], row.zh);
    });
  }

  it('keeps locale keys aligned and Chinese strings free of a closing full stop', () => {
    expect(Object.keys(zhCNMessages).sort()).toEqual(Object.keys(enMessages).sort());
    expect(Object.entries(zhCNMessages).filter(([, text]) => text.endsWith('。'))).toEqual([]);
  });
});
