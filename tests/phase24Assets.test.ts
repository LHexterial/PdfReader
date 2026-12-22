import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { enMessages } from '../src/i18n/en';
import { zhCNMessages } from '../src/i18n/zh-CN';

it('matches every row of the Phase 24 copy tables, except its release notes', () => {
  const rows = readFileSync('design/phase24/copy/strings.md', 'utf8')
    .split('\n').filter(row => row.startsWith('| `'));
  expect(rows).toHaveLength(132);
  for (const row of rows) {
    const [, name, en, zh] = row.split('|').map(cell => cell.trim());
    const key = name.replace(/\s*\*\(WP12\)\*$/, '').slice(1, -1);
    // The card belongs to the latest release; phase28Copy checks today's.
    if (key.startsWith('whatsNew.')) continue;
    expect(enMessages, key).toMatchObject({ [key]: en });
    expect(zhCNMessages, key).toMatchObject({ [key]: zh });
  }
});

it('keeps locale keys aligned and Chinese endings free of full stops', () => {
  expect(Object.keys(enMessages).sort()).toEqual(Object.keys(zhCNMessages).sort());
  expect(Object.values(zhCNMessages).filter(text => text.endsWith('。'))).toEqual([]);
});
