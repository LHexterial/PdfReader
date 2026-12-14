/*
 * LexiPDF concept icons for Phase 23 ("a library that remembers"). Same rules as design/phase16/icons/icons.mjs and
 * design/phase22/icons/icons.mjs: 24 × 24 grid, 2px padding (live area 20 × 20), stroke 1.75, round caps and joins,
 * no fills, no text shapes, no dash arrays (a dashed edge is drawn as separate segments so it survives any stroke
 * scaling). Each node is a lucide IconNode tuple, so the same data feeds the SVG files and createLucideIcon().
 *
 * Reused from lucide, not redrawn here: LibraryBig (the Library: books with one leaning, the hero's silhouette),
 * LayoutGrid and List (view toggle), ArrowUpDown (sort), Ellipsis (card menu), Plus (new collection), Columns2
 * (open in split window), Check, X. Sparkles stays reserved for AI content; stars stay banned (use the lozenge).
 */
export const icons = {
  PinMark: {
    zh: '置顶', en: 'Pin',
    use: 'Library card menu “Pin” / “Unpin”; the Pinned tab; the selection bar',
    // A lozenge set above a shelf rule: “kept at the top”. Lucide's pushpin is avoided because pinned peeks
    // (Phase 13) already mean something else by a pin.
    node: [
      ['path', { d: 'M12 3.5 17 10l-5 6.5L7 10z' }],
      ['path', { d: 'M4.5 20.5h15' }],
    ],
  },
  Collections: {
    zh: '分组', en: 'Collections',
    use: 'Library card menu “Collections…”; the selection bar; palette “Library › <collection>” rows',
    // Index tabs over a card: the collection tab row in miniature. The taller tab is the current one.
    node: [
      ['path', { d: 'M3 9.5h18v9.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }],
      ['path', { d: 'M4.5 9.5V7.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2' }],
      ['path', { d: 'M11.5 9.5V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v4.5' }],
      ['path', { d: 'M7 15h10' }],
    ],
  },
  KeepOnDevice: {
    zh: '保留在本机', en: 'Keep on this device',
    use: 'Library card menu “Keep on this device” (a checked menu item); the card’s kept note',
    // A page resting in a tray: the file stays here.
    node: [
      ['path', { d: 'M3 13v6a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6' }],
      ['path', { d: 'M7.5 16.5V4.5A1.5 1.5 0 0 1 9 3h5l3.5 3.5v10' }],
      ['path', { d: 'M14 3v3.5h3.5' }],
      ['path', { d: 'M10.5 10.5h4' }],
    ],
  },
  NotOnDevice: {
    zh: '不在本机', en: 'Not on this device',
    use: 'Library filter “Not on this device”; the desk-search preview for a result whose file isn’t here',
    // The same page as KeepOnDevice's, drawn as a broken outline: a ghost of the file.
    node: [
      ['path', { d: 'M5.5 8V4.5A1.5 1.5 0 0 1 7 3h2' }],
      ['path', { d: 'M12.5 3h1.5l4.5 4.5V9' }],
      ['path', { d: 'M14 3v4.5h4.5' }],
      ['path', { d: 'M18.5 12.5v3' }],
      ['path', { d: 'M18.5 18.5v1A1.5 1.5 0 0 1 17 21h-2' }],
      ['path', { d: 'M11.5 21H7a1.5 1.5 0 0 1-1.5-1.5V18' }],
      ['path', { d: 'M5.5 11.5v3' }],
    ],
  },
  ReadingLog: {
    zh: '阅读记录', en: 'Reading log',
    use: 'Library card menu “Reading log”; the log’s heading',
    // A ledger: three entries on a time line.
    node: [
      ['circle', { cx: '5', cy: '6', r: '1.5' }],
      ['circle', { cx: '5', cy: '12', r: '1.5' }],
      ['circle', { cx: '5', cy: '18', r: '1.5' }],
      ['path', { d: 'M5 7.5v3' }],
      ['path', { d: 'M5 13.5v3' }],
      ['path', { d: 'M9.5 6h11' }],
      ['path', { d: 'M9.5 12h11' }],
      ['path', { d: 'M9.5 18h7' }],
    ],
  },
  DeskSearch: {
    zh: '全桌搜索', en: 'Search the desk',
    use: 'Palette command “Search everything” (Ctrl/⌘ + Shift + F); Settings › Shortcuts row; the first-use hint',
    // Two sheets and a lens: search across documents, not inside one (lucide Search stays for single-document search).
    node: [
      ['path', { d: 'M7 5.5V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v4' }],
      ['path', { d: 'M10 20.5H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v1.5' }],
      ['circle', { cx: '15.5', cy: '15.5', r: '3.5' }],
      ['path', { d: 'm18 18 3 3' }],
    ],
  },
  TextIndex: {
    zh: '全文索引', en: 'Full-text index',
    use: 'Settings › Reading › “Index the full text of cached documents”; the Full text scope’s status line',
    // A page with a thumb-index tab on its fore-edge.
    node: [
      ['rect', { x: '4', y: '3', width: '13', height: '18', rx: '2' }],
      ['path', { d: 'M17 7h2.5a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H17' }],
      ['path', { d: 'M7.5 8h6' }],
      ['path', { d: 'M7.5 12h6' }],
      ['path', { d: 'M7.5 16h4' }],
    ],
  },
};
