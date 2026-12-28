/*
 * LexiPDF concept icons for Phases 32–37 ("the study sheet and its plates"). Same rules as Phases 16–31: 24 × 24 grid,
 * 2px padding, stroke 1.75, round caps and joins, no fills, no text shapes, no dash arrays.
 *
 * Reused, not redrawn: CommonplaceAdd (keep in notebook), Revise, AskPage; lucide Minus (minimise), X (close),
 * RotateCcw (reset values), ImageDown (save image), Code (show source), Maximize2 (larger), EyeOff (guess first),
 * FlaskConical (experiment), Play and Square (run and stop), Sparkles (marks AI content, never an action).
 */
export const icons = {
  StudySheet: {
    file: 'sheet', zh: '研习稿', en: 'Study sheet',
    use: 'The dock tab, the slip in the chat, the palette command, the minimised slip',
    // A sheet with a title and a drawing on it. Not two overlapping sheets, which would read as "copy".
    node: [
      ['rect', { x: '4.5', y: '3.5', width: '15', height: '17', rx: '2' }],
      ['path', { d: 'M8.5 8h7' }],
      ['path', { d: 'M8 16.5c2.5 0 2.5-4.5 4.5-4.5 1.5 0 1.5 2.5 3.5 2.5' }],
    ],
  },
  Plate: {
    file: 'sheet', zh: '图版', en: 'Plate',
    use: 'Show me in the selection popover, Add a plate, the Plates list',
    // The plate’s own printed form: a double rule, the drawing, a single rule. A frame would read as a screen, and lucide ChartSpline means data.
    node: [
      ['path', { d: 'M4 4h16' }],
      ['path', { d: 'M4 7.5h16' }],
      ['path', { d: 'M5 17c4 0 4-6 7.5-6 3 0 3 3.5 6.5 3.5' }],
      ['path', { d: 'M4 20.5h16' }],
    ],
  },
  GuessFirst: {
    file: 'sheet', zh: '先猜再看', en: 'Guess first',
    use: 'The plate control that covers the answer until the reader commits a guess',
    // The curve is known up to a point; the dots are the reader’s to draw.
    node: [
      ['path', { d: 'M4 4h16' }],
      ['path', { d: 'M4 7.5h16' }],
      ['path', { d: 'M5 17c3 0 4-2.5 5.5-4.5' }],
      ['path', { d: 'M14 11.5v.01' }],
      ['path', { d: 'M18.5 14v.01' }],
      ['path', { d: 'M4 20.5h16' }],
    ],
  },
};
