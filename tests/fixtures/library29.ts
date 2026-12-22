// Shared by the node PDF generator and the worker tests. Coordinates are unrotated fractions.
export const pageSize = { width: 612, height: 792 };

interface Paper {
  id: string;
  title: string;
  author: string;
  year: number;
  doi?: string;
  arxiv?: string;
  columns?: boolean;
  refs: string[];
}

const papers: Paper[] = [
  { id: '01', title: 'Reading Maps Along Tidal Rivers', author: 'Anna Field', year: 2025, doi: '10.5555/tides', refs: [
    '[1] Chen, B. (2023). doi:10.5555/DELTA.',
    '[2] Silva, C. (2022). arXiv:2204.01234v3.',
    '[3] Wood, D. (2021). Light Signals Across Coastal Marshes.',
    '[4] Gray, F. (2020). Introduction.',
  ] },
  { id: '02', title: 'Tracking Sediment Through River Deltas', author: 'Ben Chen', year: 2023, doi: '10.5555/delta', refs: [
    'Silva, C. (2022). Seasonal Floods in Mountain Valleys.\nJournal of Field Studies 8, 10-24.',
    'Wood, D. (2021). Light Signals Across Coastal Marshes.',
  ] },
  { id: '03', title: 'Seasonal Floods in Mountain Valleys', author: 'Cora Silva', year: 2022, arxiv: '2204.01234', refs: [
    '1. Jones, G. (2019). Counting Birds Along Winter Beaches and Measuring Waves Around Rocky Islands.',
  ] },
  { id: '04', title: 'Light Signals Across Coastal Marshes', author: 'Dan Wood', year: 2021, refs: [
    '(1) Li, E. (2020). https://doi.org/10.5555/lake',
  ] },
  { id: '05', title: '湖泊水位的季节变化', author: 'Eve Li', year: 2020, doi: '10.5555/lake', refs: [
    '[1] Jones, G. (2019). Counting Birds Along Winter Beaches.',
  ] },
  { id: '06', title: 'Introduction', author: 'Fran Gray', year: 2020, refs: [
    '[1] Singh, H. (2019). Measuring Waves Around Rocky Islands.',
  ] },
  { id: '07', title: 'Counting Birds Along Winter Beaches', author: 'Gail Jones', year: 2019, refs: [
    '[1] Hill, I. (2018). doi:10.5555/reef.',
  ] },
  { id: '08', title: 'Measuring Waves Around Rocky Islands', author: 'Hari Singh', year: 2019, refs: [
    '[1] Hill, I. (2018). https://doi.org/10.5555/reef.',
  ] },
  { id: '09', title: 'Mapping Coral Reefs From Space', author: 'Iris Hill', year: 2018, doi: '10.5555/reef', refs: [] },
  { id: '10', title: 'Mapping Coral Reefs From Space', author: 'Iris Hill', year: 2018, doi: '10.5555/reef', refs: [] },
  { id: '11', title: 'Field Notes From Distant Shores', author: 'Julia Ray', year: 2026, columns: true, refs: [
    '[1] Field, A. (2025).\ndoi:10.5555/tides.',
    '[2] Chen, B. (2023).\ndoi:10.5555/delta.',
    '[3] Silva, C. (2022).\nhttps://arxiv.org/abs/2204.01234',
    '[4] Li, E. (2020).\ndoi:10.5555/lake.',
  ] },
  { id: '12', title: 'A Survey of Changing Shorelines', author: 'Kai Snow', year: 2026, refs: [
    'Ray, J. (2026). Field Notes From Distant Shores.',
    'Hill, I. (2018). Mapping Coral Reefs From Space.',
  ] },
];

export const library29 = papers.map((paper, index) => {
  const line = (page: number, text: string, y: number, size: number, x = 48) => ({
    page, text, top: y / pageSize.height, left: x / pageSize.width, height: size / pageSize.height,
  });
  const first = [
    line(1, paper.title, 54, 22),
    line(1, paper.author + '  /  ' + paper.year, 100, 14),
    line(1, paper.doi ? 'DOI: ' + paper.doi : paper.arxiv ? 'arXiv:' + paper.arxiv : 'Field studies', 132, 12),
    line(1, 'Survey ' + paper.id, 190, 16),
    line(1, paper.refs.length ? 'We compare earlier observations [1] with a new field survey.' : 'We report the first survey of this reef.', 224, 12),
  ];
  const lines = paper.refs.length ? [
    line(2, paper.id === '05' ? '参考文献' : 'References', 54, 20),
    ...paper.refs.flatMap((entry, i) => entry.split('\n').map((text, j) =>
      line(2, text, 110 + (paper.columns ? i % 2 : i) * 56 + j * 16, 11,
        48 + (paper.columns && i >= 2 ? 268 : 0) + j * 16))),
  ] : [];
  return { ...paper, lastOpenedAt: index + 1, first, lines, text: [...first, ...lines].map(l => l.text).join('\n') };
});

// 03's entry names both 07 and 08. Introduction is ineligible. 10 was opened after 09.
export const expectedConnections = [
  ['01', '02', 'exact'], ['01', '03', 'exact'], ['01', '04', 'title'],
  ['02', '03', 'title'], ['02', '04', 'title'], ['04', '05', 'exact'],
  ['05', '07', 'title'], ['06', '08', 'title'], ['07', '10', 'exact'], ['08', '10', 'exact'],
  ['11', '01', 'exact'], ['11', '02', 'exact'], ['11', '03', 'exact'], ['11', '05', 'exact'],
  ['12', '11', 'title'], ['12', '10', 'title'],
].map(([from, to, confidence]) => ({ from, to, confidence }));
