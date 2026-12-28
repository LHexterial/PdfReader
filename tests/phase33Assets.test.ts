import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import * as icons from '../src/components/icons/sheet';
import { sheetLabels } from '../src/components/sheet/labels';
import { enMessages as en } from '../src/i18n/en';
import { zhCNMessages as zhCN } from '../src/i18n/zh-CN';

it('matches the approved study sheet copy in both languages', () => {
  const rows = readFileSync('design/phase32/copy/strings.md', 'utf8').split(/\r?\n/)
    .filter(line => /^\| `(?:sheet\.|plate\.revise`)/.test(line))
    .map(line => line.slice(1, -1).split('|').map(cell => cell.trim()));
  const copy = (column: number) => Object.fromEntries(rows.map(row => [row[0].slice(1, -1).split('.')[1], row[column]]));
  // Toasts speak through the app's own messages.
  const toasts = (messages: Record<string, string>) => ({ closed: messages['sheet.closed'], discarded: messages['sheet.discarded'] });
  expect({ ...sheetLabels.en, ...toasts(en) }).toEqual(copy(1));
  expect({ ...sheetLabels['zh-CN'], ...toasts(zhCN) }).toEqual(copy(2));
  for (const [key, zh] of Object.entries(sheetLabels['zh-CN'])) {
    expect(zh, key).not.toMatch(/。$/);
    const slots = (text: string) => text.match(/\{\w+\}/g) ?? [];
    expect(slots(zh), key).toEqual(slots(sheetLabels.en[key as keyof typeof sheetLabels.en]));
  }
});

it('sets the kit icons in the current colour at each size', () => {
  expect(Object.keys(icons).sort()).toEqual(['GuessFirst', 'Plate', 'StudySheet']);
  for (const icon of Object.values(icons)) for (const size of [12, 16, 20]) {
    const svg = renderToStaticMarkup(createElement(icon, { size }));
    expect(svg).toMatch(/^<svg [^>]*stroke="currentColor"/);
    expect(svg).toContain(`width="${size}" height="${size}" viewBox="0 0 24 24"`);
  }
  expect(readFileSync('src/components/icons/sheet.tsx', 'utf8').match(/= \/\*#__PURE__\*\/ createLucideIcon/g)).toHaveLength(3);
});
