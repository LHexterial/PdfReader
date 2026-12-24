import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { enMessages } from '../src/i18n/en';
import { zhCNMessages } from '../src/i18n/zh-CN';

const rows = readFileSync('design/phase29/copy/strings.md', 'utf8')
  .split(/\r?\n/).filter(line => /^\|\s*\*?`/.test(line))
  .map(line => line.trim().slice(1, -1).split('|').map(cell => cell.trim()));

it('covers the new and reused research desk keys, and the release card', () => {
  expect(rows.filter(row => row.length === 4)).toHaveLength(95);
  expect(rows.filter(row => row.length === 2)).toHaveLength(5);
  expect(Object.keys(enMessages).sort()).toEqual(Object.keys(zhCNMessages).sort());
});

// The release card belongs to the latest release (phase30Release checks it).
for (const [names, en, zh, use] of rows.filter(([names]) => !names.includes('whatsNew.'))) {
  for (const [, key] of names.matchAll(/`([^`]+)`/g)) {
    it(`checks both translations of ${key}`, () => {
      for (const [messages, expected] of [[enMessages, en], [zhCNMessages, zh]] as const) {
        expect(messages).toHaveProperty([key]);
        if (use) {
          expect(messages).toHaveProperty([key], expected);
          expect(expected).not.toMatch(/streak|in a row|consecutive|missed|连续|断签|打卡/i);
        }
      }
      expect(zhCNMessages[key as keyof typeof enMessages]).not.toMatch(/。$/);
    });
  }
}
