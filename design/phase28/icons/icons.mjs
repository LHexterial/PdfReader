/*
 * LexiPDF concept icons for Phase 28 ("reading craft"). Same rules as design/phase16, phase22 and phase23 icons.mjs:
 * 24 × 24 grid, 2px padding (live area 20 × 20), stroke 1.75, round caps and joins, no fills, no text shapes,
 * no dash arrays. Each node is a lucide IconNode tuple, so the same data feeds the SVG files and createLucideIcon().
 *
 * Reused from lucide, not redrawn: History (lookup history), GripVertical (drag handle), Hash (section), Images
 * (figure), Table2 (table), Sigma (equation), FileText (page), Bookmark, Tag, ChevronDown. Sparkles stays reserved
 * for AI content. The highlighter shape is avoided: a marker pen reads as "tool", and these icons name modes.
 */
export const icons = {
  SecondPass: {
    zh: '回看批注', en: 'Second pass',
    use: 'Notes panel header button; Reading aids › Second pass; palette; the second-pass chip',
    // A page whose one marked line is lit, and a return loop beside it: "go through your marks again".
    node: [
      ['path', { d: 'M13 21H6a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 6 3h6.5L16 6.5V10' }],
      ['rect', { x: '7.5', y: '8.5', width: '6', height: '3', rx: '1' }],
      ['path', { d: 'M7.5 15h3' }],
      ['path', { d: 'M20 17.5a3 3 0 1 1-.88-2.12' }],
      ['path', { d: 'M19.5 12.75v2.75h-2.75' }],
    ],
  },
  Placeholder: {
    zh: '夹页条', en: 'Placeholder',
    use: 'Palette “Drop placeholder”, “Go to placeholder N”; ⋯ › Placeholders; scrub card row glyph',
    // A slip of paper standing out of a page's fore edge: a finger kept in the book.
    node: [
      ['path', { d: 'M14.5 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h8z' }],
      ['path', { d: 'M14.5 7.5h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4' }],
      ['path', { d: 'M8 8h3.5' }],
      ['path', { d: 'M8 12h3.5' }],
      ['path', { d: 'M8 16h2' }],
    ],
  },
  ColorMeanings: {
    zh: '颜色含义', en: 'Colour meanings',
    use: '“Edit meanings…” in the colour menu; Settings › Papers › Highlight colours',
    // A legend: two swatches, each with its label line.
    node: [
      ['circle', { cx: '6.5', cy: '7', r: '2.5' }],
      ['path', { d: 'M11.5 7h8' }],
      ['circle', { cx: '6.5', cy: '17', r: '2.5' }],
      ['path', { d: 'M11.5 17h5.5' }],
    ],
  },
  DragQuote: {
    zh: '拖出引文', en: 'Drag out as quote',
    use: 'Hover hint on Notes rows and margin-note headers (xs); never a button on its own',
    // A block quote (rule + lines) with an arrow leaving its corner.
    node: [
      ['path', { d: 'M4 4.5v10' }],
      ['path', { d: 'M8 5.5h7' }],
      ['path', { d: 'M8 9.5h5' }],
      ['path', { d: 'M8 13.5h3' }],
      ['path', { d: 'M14 20 20 14' }],
      ['path', { d: 'M15.5 14H20v4.5' }],
    ],
  },
};
