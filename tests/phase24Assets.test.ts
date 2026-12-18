import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { enMessages } from '../src/i18n/en';
import { zhCNMessages } from '../src/i18n/zh-CN';

it('matches every non-release row of the Phase 24 copy tables', () => {
  const rows = readFileSync('design/phase24/copy/strings.md', 'utf8')
    .split('\n').filter(row => row.startsWith('| `') && !row.includes('*(WP12)*'));
  expect(rows).toHaveLength(130);
  for (const row of rows) {
    const [, name, en, zh] = row.split('|').map(cell => cell.trim());
    const key = name.slice(1, -1);
    expect(enMessages, key).toMatchObject({ [key]: en });
    expect(zhCNMessages, key).toMatchObject({ [key]: zh });
  }
});

it('keeps locale keys aligned and Chinese endings free of full stops', () => {
  expect(Object.keys(enMessages).sort()).toEqual(Object.keys(zhCNMessages).sort());
  expect(Object.values(zhCNMessages).filter(text => text.endsWith('。'))).toEqual([]);
});
