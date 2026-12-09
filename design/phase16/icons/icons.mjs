/*
 * LexiPDF concept icons (Phase 16 §2.6). One source of truth: 24×24 grid, 2px padding, stroke 1.75 (set by the app's global
 * `svg { stroke-width: 1.75 }` and by lucide's default props), round caps and joins, no fills except where noted.
 * Each node is a lucide IconNode tuple, so the same data feeds the SVG files and createLucideIcon().
 *
 * Rules carried over from Phase 15 §2.8: Sparkles is reserved for AI-generated content; region recognition gets its own
 * icon here (ScanText-like, no sparkle).
 */
export const icons = {
  ReadingLamp: {
    zh: '阅读灯', en: 'Reading lamp',
    node: [
      ['path', { d: 'M9 3h6l3.5 6.5h-13Z' }],
      ['path', { d: 'M12 9.5v1.5' }],
      ['path', { d: 'M5 15h14' }],
      ['path', { d: 'M7 19h10' }],
    ],
  },
  ReadingRuler: {
    zh: '阅读标尺', en: 'Reading ruler',
    node: [
      ['path', { d: 'M5 4.5h14' }],
      ['rect', { x: '3', y: '9', width: '18', height: '6', rx: '1.5' }],
      ['path', { d: 'M7 12h8' }],
      ['path', { d: 'M5 19.5h10' }],
    ],
  },
  InlineGloss: {
    zh: '页内注音', en: 'Inline gloss',
    node: [
      ['path', { d: 'm6.5 20 5.5-12 5.5 12' }],
      ['path', { d: 'M8.6 15.5h6.8' }],
      ['path', { d: 'M9 3.5h6' }],
    ],
  },
  LinkPeek: {
    zh: '原位预览', en: 'Link peek',
    node: [
      ['rect', { x: '9', y: '3', width: '12', height: '9', rx: '2' }],
      ['path', { d: 'M12.5 6.5h5' }],
      ['path', { d: 'M12.5 9h3' }],
      ['path', { d: 'm8 17 2.5-5' }],
      ['path', { d: 'M3 20.5h11' }],
    ],
  },
  MarginMap: {
    zh: '边缘地图', en: 'Margin map',
    node: [
      ['rect', { x: '3.5', y: '3', width: '12', height: '18', rx: '2' }],
      ['path', { d: 'M7 7.5h5' }],
      ['path', { d: 'M7 11h5' }],
      ['path', { d: 'M20 5v2' }],
      ['path', { d: 'M20 10.5v4' }],
      ['path', { d: 'M20 18v1' }],
    ],
  },
  AutoScroll: {
    zh: '自动滚动', en: 'Auto-scroll',
    node: [
      ['path', { d: 'M5 4h14' }],
      ['path', { d: 'M5 8h9' }],
      ['path', { d: 'm8 12.5 4 3 4-3' }],
      ['path', { d: 'm8 17 4 3 4-3' }],
    ],
  },
  FocusMode: {
    zh: '专注模式', en: 'Focus mode',
    node: [
      ['path', { d: 'M4 8.5V6a2 2 0 0 1 2-2h2.5' }],
      ['path', { d: 'M15.5 4H18a2 2 0 0 1 2 2v2.5' }],
      ['path', { d: 'M20 15.5V18a2 2 0 0 1-2 2h-2.5' }],
      ['path', { d: 'M8.5 20H6a2 2 0 0 1-2-2v-2.5' }],
      ['path', { d: 'M9 10.5h6' }],
      ['path', { d: 'M9 13.5h4' }],
    ],
  },
  ParallelText: {
    zh: '逐段对照', en: 'Parallel text',
    node: [
      ['path', { d: 'M12 3.5v17' }],
      ['path', { d: 'M3 6h6' }],
      ['path', { d: 'M3 10h6' }],
      ['path', { d: 'M3 14h4' }],
      ['path', { d: 'M15 6h6' }],
      ['path', { d: 'M15 10h6' }],
      ['path', { d: 'M15 14h4' }],
      ['path', { d: 'M3 18.5h6' }],
      ['path', { d: 'M15 18.5h6' }],
    ],
  },
  RegionRecognize: {
    zh: '区域识别', en: 'Region recognition',
    node: [
      ['path', { d: 'M3 7V5a2 2 0 0 1 2-2h2' }],
      ['path', { d: 'M17 3h2a2 2 0 0 1 2 2v2' }],
      ['path', { d: 'M21 17v2a2 2 0 0 1-2 2h-2' }],
      ['path', { d: 'M7 21H5a2 2 0 0 1-2-2v-2' }],
      ['path', { d: 'M8 8.5h8' }],
      ['path', { d: 'M12 8.5V16' }],
      ['path', { d: 'M10.5 16h3' }],
    ],
  },
  FitColumn: {
    zh: '栏宽适配', en: 'Fit column',
    node: [
      ['path', { d: 'M9 4v16' }],
      ['path', { d: 'M15 4v16' }],
      ['path', { d: 'M2.5 12H6' }],
      ['path', { d: 'm4.5 9.5 2.5 2.5-2.5 2.5' }],
      ['path', { d: 'M21.5 12H18' }],
      ['path', { d: 'm19.5 9.5-2.5 2.5 2.5 2.5' }],
    ],
  },
  TrimMargins: {
    zh: '裁边', en: 'Trim margins',
    node: [
      ['rect', { x: '7', y: '6.5', width: '10', height: '11', rx: '1' }],
      ['path', { d: 'M7 2v2' }],
      ['path', { d: 'M17 2v2' }],
      ['path', { d: 'M7 20v2' }],
      ['path', { d: 'M17 20v2' }],
      ['path', { d: 'M2 6.5h2.5' }],
      ['path', { d: 'M2 17.5h2.5' }],
      ['path', { d: 'M19.5 6.5H22' }],
      ['path', { d: 'M19.5 17.5H22' }],
    ],
  },
  AutoOutline: {
    zh: '自动目录', en: 'Auto outline',
    node: [
      ['rect', { x: '3', y: '3', width: '5', height: '4', rx: '1' }],
      ['path', { d: 'M11.5 5H21' }],
      ['path', { d: 'M5.5 7v10a2 2 0 0 0 2 2H9' }],
      ['path', { d: 'M5.5 12H9' }],
      ['path', { d: 'M12.5 12H20' }],
      ['path', { d: 'M12.5 19H20' }],
    ],
  },
};

/*
 * State-morph icons (§2.6.2). Each lists its states; the morph spec (what moves, how) is in icons/README in design/phase16/README.md.
 * Paths in a pair share the same command structure so a CSS `d` transition or a crossfade both work.
 */
export const morphs = {
  Bookmark: {
    zh: '书签', en: 'Bookmark',
    states: {
      off: [['path', { d: 'M17 3a2 2 0 0 1 2 2v15.5l-7-4-7 4V5a2 2 0 0 1 2-2Z' }]],
      on: [['path', { d: 'M17 3a2 2 0 0 1 2 2v15.5l-7-4-7 4V5a2 2 0 0 1 2-2Z', fill: 'currentColor' }]],
    },
    motion: 'Fill fades in over --dur-2 while the glyph drops 2px and settles with --ease-spring. Off: fill fades, no drop.',
  },
  PlayPause: {
    zh: '播放 / 暂停', en: 'Play / pause',
    states: {
      play: [['path', { d: 'M7 4.5v15l12-7.5Z' }]],
      pause: [['path', { d: 'M7 5v14' }], ['path', { d: 'M17 5v14' }]],
    },
    motion: 'Crossfade with 0.85→1 scale on the incoming state, --dur-2.',
  },
  SidebarToggle: {
    zh: '侧栏开关', en: 'Sidebar toggle',
    states: {
      closed: [['rect', { x: '3', y: '4', width: '18', height: '16', rx: '2' }], ['path', { d: 'M8 4v16' }]],
      open: [
        ['rect', { x: '3', y: '4', width: '18', height: '16', rx: '2' }],
        ['path', { d: 'M10 4v16' }],
        ['path', { d: 'M5.5 8.5h2' }],
        ['path', { d: 'M5.5 12h2' }],
      ],
    },
    motion: 'Divider slides 8→10 (translateX 2px) and the two list ticks fade in, --dur-2 --ease-standard.',
  },
  Theme: {
    zh: '主题', en: 'Theme',
    states: {
      light: [
        ['circle', { cx: '12', cy: '12', r: '4' }],
        ['path', { d: 'M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4' }],
      ],
      dark: [['path', { d: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z' }]],
      sepia: [
        ['path', { d: 'M6 3h9l4 4v12.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3Z' }],
        ['path', { d: 'M15 3v4h4' }],
        ['path', { d: 'M8.5 12h7M8.5 15.5h5' }],
      ],
    },
    motion: 'Outgoing rotates −30° and fades; incoming rotates from 30° to 0 and fades in, --dur-2. Order: light → sepia → dark.',
  },
};
