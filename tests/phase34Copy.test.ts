import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { plateLabels } from '../src/components/plates/labels';
import { showMe, showQuestion } from '../src/components/translation/showMe';

it('matches both tables of plate labels and the two popover strings', () => {
  const [labels, early] = readFileSync('design/phase34/copy/strings.md', 'utf8').split('## In files that already load');
  const slots = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
  for (const lang of ['en', 'zh-CN'] as const) {
    const copy = (section: string) => Object.fromEntries(section.split(/\r?\n/).filter(line => line.startsWith('| `')).map(line => {
      const [, key, en, zh] = line.split('|').map(cell => cell.trim());
      expect(zh, key).not.toMatch(/。$/);
      expect(slots(zh), key).toEqual(slots(en));
      return [key.slice(1, -1), lang === 'en' ? en : zh];
    }));
    expect(plateLabels[lang]).toEqual(copy(labels));
    expect({ showMe: showMe[lang], showQuestion: showQuestion[lang] }).toEqual(copy(early));
  }
});

it.each(['loop-drafting', 'spot-misprint'])('ships %s unchanged', name => {
  expect(readFileSync('src/components/ornaments/art/' + name + '.svg'))
    .toEqual(readFileSync('design/phase34/assets/artwork/' + name + '.svg'));
});
