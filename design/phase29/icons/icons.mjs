/*
 * LexiPDF concept icons for Phase 29 ("research desk"). Same rules as the Phase 16–28 icon sources: 24 × 24 grid,
 * 2px padding, stroke 1.75, round caps and joins, no fills, no text shapes, no dash arrays.
 *
 * Reused from lucide, not redrawn: LibraryBig (Shelf view: lucide's own books on a shelf), CalendarDays (Reading log
 * calendar), ArrowLeftRight (connection count on cards and spines), Columns2 (Open beside), ChevronLeft/Right
 * (months), Ellipsis. ShelfView below is a fallback drawing only, kept in case the owner prefers our own silhouette.
 */
export const icons = {
  OnDesk: {
    zh: '已在书桌上', en: 'On your desk',
    use: 'Peek ledger row “On your desk”; the bibliography desk marks (xs); Connections float rows',
    // Two spines standing on a shelf rule, one with its head band: "a paper you already keep".
    node: [
      ['rect', { x: '5.5', y: '4', width: '5', height: '16', rx: '1' }],
      ['path', { d: 'M5.5 7.5h5' }],
      ['rect', { x: '13', y: '7', width: '5', height: '13', rx: '1' }],
      ['path', { d: 'M3 20.5h18' }],
    ],
  },
  Cites: {
    zh: '引用关系', en: 'Connections',
    use: 'About this document “Cites · Cited by”; card menu “Show connections”; palette',
    // Two sheets, the left one pointing at the right one.
    node: [
      ['rect', { x: '3', y: '4', width: '7', height: '10', rx: '1.5' }],
      ['rect', { x: '14', y: '10', width: '7', height: '10', rx: '1.5' }],
      ['path', { d: 'M10 9h2.5a1.5 1.5 0 0 1 1.5 1.5v1' }],
      ['path', { d: 'M12 10.5 14 12.5l2-2' }],
    ],
  },
  DeskLayout: {
    zh: '书桌布局', en: 'Desk layout',
    use: '⋯ › Windows › Save layout… and the layout list; Library header “Layouts”; palette',
    // Two panes on a desk: the window arrangement you can return to.
    node: [
      ['rect', { x: '3', y: '3.5', width: '18', height: '13', rx: '2' }],
      ['path', { d: 'M11 3.5v13' }],
      ['path', { d: 'M14 7.5h4' }],
      ['path', { d: 'M6 7.5h2' }],
      ['path', { d: 'M7 20.5h10' }],
    ],
  },
  ShelfView: {
    zh: '书架视图', en: 'Shelf',
    use: 'Fallback for lucide LibraryBig in the Library view switch (List · Grid · Shelf)',
    node: [
      ['rect', { x: '4', y: '5', width: '4', height: '15', rx: '1' }],
      ['rect', { x: '9.5', y: '3.5', width: '4', height: '16.5', rx: '1' }],
      ['path', { d: 'm14.8 6.9 3.6-.9 2.9 13-3.6.9z' }],
      ['path', { d: 'M2.5 20.5h15' }],
    ],
  },
};
