/*
 * LexiPDF concept icons for Phase 22 ("learn what you read"). Same rules as design/phase16/icons/icons.mjs:
 * 24 × 24 grid, 2px padding (live area 20 × 20), stroke 1.75 (set by the app's global `svg { stroke-width: 1.75 }`
 * and by lucide's default props), round caps and joins, no fills, no text shapes. Each node is a lucide IconNode
 * tuple, so the same data feeds the SVG files and createLucideIcon().
 *
 * Family resemblance: GlossSuggest is Phase 16's InlineGloss letter with a dashed underline in place of the gloss line, the way a
 * suggested word is marked on the page (marks above the letter read as an umlaut at 16px).
 * Glossary is lucide's Book outline with index rows inside. Sparkles stays reserved for AI content.
 */
export const icons = {
  Cloze: {
    zh: '挖空卡', en: 'Cloze card',
    use: 'Review deck face indicator; Settings › Vocabulary › “Type the answer on cloze cards”',
    node: [
      ['path', { d: 'M3 6.5h18' }],
      ['path', { d: 'M3 12.5h4' }],
      ['rect', { x: '9', y: '9.5', width: '6', height: '6', rx: '1.5' }],
      ['path', { d: 'M17 12.5h4' }],
      ['path', { d: 'M3 18.5h11' }],
    ],
  },
  WordContexts: {
    zh: '语境', en: 'Word contexts',
    use: 'Vocabulary card detail “Seen in N places”; the palette entry for a word’s contexts',
    node: [
      ['path', { d: 'M8 4.5h11a2 2 0 0 1 2 2v9' }],
      ['rect', { x: '3', y: '8', width: '15', height: '12', rx: '2' }],
      ['path', { d: 'M6.5 12.5h3' }],
      ['path', { d: 'M11.5 12.5h3' }],
      ['path', { d: 'M6.5 16h5' }],
    ],
  },
  GlossSuggest: {
    zh: '建议注音', en: 'Suggested glosses',
    use: 'Palette toggle “Suggested glosses”; Settings › Vocabulary › Glosses group',
    node: [
      ['path', { d: 'm7 16 5-11 5 11' }],
      ['path', { d: 'M8.8 12h6.4' }],
      ['path', { d: 'M4 20.5h3' }],
      ['path', { d: 'M10.5 20.5h3' }],
      ['path', { d: 'M17 20.5h3' }],
    ],
  },
  WordKnown: {
    zh: '我认识', en: 'I know this',
    use: 'Lookup popover footer “I know this”; Settings › Vocabulary › Known words',
    node: [
      ['path', { d: 'M3 7h9' }],
      ['path', { d: 'M3 12h6' }],
      ['path', { d: 'M3 17h8' }],
      ['path', { d: 'm13.5 13 2.75 2.75L21 10' }],
    ],
  },
  ReadingLevel: {
    zh: '阅读难度', en: 'Reading level',
    use: 'Document details “Reading level” row; Settings › Vocabulary › Reading level group',
    node: [
      ['path', { d: 'M3 17.5h18' }],
      ['path', { d: 'M6 15.5v2' }],
      ['path', { d: 'M18 15.5v2' }],
      ['circle', { cx: '14', cy: '7', r: '2' }],
      ['path', { d: 'M14 9v8.5' }],
    ],
  },
  Glossary: {
    zh: '术语表', en: 'Glossary',
    use: 'Selection popover “Add to glossary”; palette “Open glossary”; Outline › Glossary empty state action',
    node: [
      ['path', { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20' }],
      ['path', { d: 'M8 7h3' }],
      ['path', { d: 'M13 7h4' }],
      ['path', { d: 'M8 11.5h3' }],
      ['path', { d: 'M13 11.5h4' }],
    ],
  },
};
