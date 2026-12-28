/*
 * LexiPDF concept icons for Phases 25–31 ("ask, commonplace book, proofs"). Same rules as the Phase 16–29 icon
 * sources: 24 × 24 grid, 2px padding, stroke 1.75, round caps and joins, no fills, no text shapes, no dash arrays.
 *
 * `file` names the component file. The book icons load with the notebook's words, so neither adds a file to the startup.
 *
 * Reused from lucide, not redrawn: Bookmark, StickyNote (kinds of suggestion), Scan (capture an area),
 * History, SquarePen (new chat), Eye (read only), Sparkles (marks AI-written content, never an action).
 */
export const icons = {
  AskPage: {
    file: 'ask',
    zh: '向 AI 提问', en: 'Ask about the page',
    use: 'The AI tab on touch; the selection popover; the chat starters and the consent slip',
    // A sheet with a reply slip in its margin: the question belongs to the page.
    node: [
      ['path', { d: 'M10 20.5H6A1.5 1.5 0 0 1 4.5 19V5A1.5 1.5 0 0 1 6 3.5h7.5L18 8v2' }],
      ['path', { d: 'M8 9h4' }],
      ['path', { d: 'M8 13h1.5' }],
      ['path', { d: 'M14 13h5.5a1 1 0 0 1 1 1v3.5a1 1 0 0 1-1 1h-2l-2.5 2.5v-2.5h-1a1 1 0 0 1-1-1V14a1 1 0 0 1 1-1z' }],
    ],
  },
  Commonplace: {
    file: 'commonplace',
    zh: '笔记本', en: 'Notebook',
    use: 'Notebook in the panels, the pane heading, desk search results',
    // A bound book with a ruled margin and two entries.
    node: [
      ['rect', { x: '4.5', y: '3.5', width: '15', height: '17', rx: '2' }],
      ['path', { d: 'M9 3.5v17' }],
      ['path', { d: 'M12.5 8.5h3.5' }],
      ['path', { d: 'M12.5 12.5h3.5' }],
    ],
  },
  CommonplaceAdd: {
    file: 'commonplace',
    zh: '加入笔记本', en: 'Add to notebook',
    use: 'On an answer, a note, a word and a selection',
    node: [
      ['rect', { x: '4.5', y: '3.5', width: '15', height: '17', rx: '2' }],
      ['path', { d: 'M9 3.5v17' }],
      ['path', { d: 'M12 12h4.5' }],
      ['path', { d: 'M14.25 9.75v4.5' }],
    ],
  },
  CommonplaceKept: {
    file: 'commonplace',
    zh: '在笔记本中查看', en: 'Show in notebook',
    use: 'Replaces Add to notebook once the entry is there',
    // The same book with its ribbon laid in.
    node: [
      ['rect', { x: '4.5', y: '3.5', width: '15', height: '17', rx: '2' }],
      ['path', { d: 'M9 3.5v17' }],
      ['path', { d: 'M12.5 3.5v8l1.75-1.5L16 11.5v-8' }],
    ],
  },
  Revise: {
    file: 'ask',
    zh: '用 AI 修改', en: 'Revise with AI',
    use: 'Revise a comment or a notebook paragraph',
    // The proofreader’s insertion mark between two lines of type.
    node: [
      ['path', { d: 'M4 6h16' }],
      ['path', { d: 'M4 12h4.5' }],
      ['path', { d: 'M15.5 12H20' }],
      ['path', { d: 'M8.5 18.5l3.5-6 3.5 6' }],
    ],
  },
};
