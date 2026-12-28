/* Plates every surface is checked against. Invented data. `sources` is what the pretend request supplied. */
export const sources = [{ page: 6, text: 'Each group read for an hour.' }, { page: 7, text: 'Recall after seven days was 64%.' }, { page: 7, text: 'Table 2.' }];
const bell = shift => `sqrt(n/(2*pi))*exp(-n*(x${shift})^2/2)`;

export const good = {
  function: { v: 1, type: 'function', title: 'More data, less overlap', x: { min: -1, max: 2, label: 'estimated effect' }, y: { min: 0, label: 'density' },
    params: [{ id: 'n', label: 'sample size', min: 4, max: 60, step: 1, value: 12 }, { id: 'd', label: 'true effect', min: 0, max: 1.2, step: .05, value: .6 }],
    curves: [{ id: 'none', label: 'no effect', expr: bell('') }, { id: 'treated', label: 'true effect', expr: bell('-d'), main: true }] },
  five: { v: 1, type: 'function', title: 'Five ways to forget', x: { min: 0, max: 10, label: 'days' }, y: { min: 0, max: 1, label: 'share recalled' },
    params: [{ id: 'k', label: 'speed', min: .1, max: 1, step: .05, value: .3 }, { id: 'a', label: 'floor', min: 0, max: .5, step: .05, value: .1 }, { id: 'b', label: 'bend', min: .5, max: 3, step: .1, value: 1 }, { id: 's', label: 'start', min: .5, max: 1, step: .05, value: 1 }],
    curves: [{ id: 'c1', label: 'exponential', expr: 'a+(s-a)*exp(-k*x)' }, { id: 'c2', label: 'power law', expr: 's*(1+x)^(-k)' }, { id: 'c3', label: 'logarithmic', expr: 's-k*ln(1+x)/b' }, { id: 'c4', label: 'hyperbolic', expr: 's/(1+k*x)' }, { id: 'c5', label: 'stretched', expr: 's*exp(-(k*x)^b)' }] },
  pole: { v: 1, type: 'function', title: 'A pole', x: { min: -3, max: 3 }, curves: [{ id: 'f', label: '1/x', expr: '1/x' }, { id: 't', label: 'tangent', expr: 'tan(x)' }] },
  logs: { v: 1, type: 'function', title: 'Dose and response', x: { min: .01, max: 1000, log: true, label: 'dose, mg' }, y: { min: 0, max: 100, label: 'response, %' },
    params: [{ id: 'm', label: 'half-effect dose', min: 1, max: 100, step: 1, value: 10 }], curves: [{ id: 'r', label: 'response', expr: '100*x/(x+m)', main: true }] },
  line: { v: 1, type: 'chart', mark: 'line', title: 'Recall by delay', origin: 'paper', cites: ['s2'], x: { label: 'days' }, y: { label: 'recall, %', min: 0 },
    series: [{ id: 'pause', label: 'with pauses', main: true, points: [[0, 82], [1, 71], [7, 64]] }, { id: 'plain', label: 'without', points: [[0, 83], [1, 60], [7, null]] }] },
  gaps: { v: 1, type: 'chart', mark: 'line', title: 'A year with two gaps', x: { label: 'month' }, y: { label: 'minutes a day' },
    series: [{ id: 'm', label: 'reading', points: [[1, 32], [2, 38], [3, null], [4, 41], [5, null], [6, 30], [7, 26], [8, 29], [9, null], [10, 44], [11, 47], [12, 45]] }] },
  log: { v: 1, type: 'chart', mark: 'line', title: 'Cost falls tenfold', x: { label: 'year' }, y: { log: true, label: 'cost, $' },
    series: [{ id: 'c', label: 'cost', main: true, points: [[2001, 95263072], [2004, 20442576], [2007, 8927342], [2010, 46774], [2013, 5826], [2016, 1245], [2019, 942]] }] },
  scatter: { v: 1, type: 'chart', mark: 'scatter', title: 'Speed and understanding', x: { label: 'words per minute' }, y: { label: 'score' },
    series: [{ id: 'g1', label: 'first language', main: true, points: [[180, 7.9], [210, 8.4], [240, 8.1], [265, 7.8], [300, 7.1], [330, 6.4]] }, { id: 'g2', label: 'second language', points: [[95, 6.1], [120, 6.8], [140, 7.2], [165, 7], [190, 6.2], [240, 5.1]] }, { id: 'g3', label: 'aloud', points: [[110, 7.4], [130, 7.7], [150, 7.6], [170, 7.1]] }] },
  area: { v: 1, type: 'chart', mark: 'area', title: 'Pages still to read', x: { label: 'week' }, y: { label: 'pages' },
    series: [{ id: 'left', label: 'left', main: true, points: [[1, 420], [2, 388], [3, 301], [4, 290], [5, 144], [6, 60], [7, 0]] }, { id: 'plan', label: 'planned', points: [[1, 420], [2, 350], [3, 280], [4, 210], [5, 140], [6, 70], [7, 0]] }] },
  bar: { v: 1, type: 'chart', mark: 'bar', title: 'Readers needed per group', highlight: 'Small', y: { label: 'readers' },
    series: [{ id: 'r', label: 'readers', points: [['Large', 26], ['Medium', 64], ['Small', 394], ['Unknown', null]] }] },
  groups: { v: 1, type: 'chart', mark: 'bar', title: 'Six groups in three places', y: { label: 'recall, %' },
    series: ['silent', 'aloud', 'paired', 'taught', 'listened', 'skimmed'].map((label, i) => ({ id: 'g' + i, label, main: i === 3, points: [['Home', 40 + i * 5], ['Library', 52 + i * 3], ['Train', i === 5 ? null : 61 - i * 6]] })) },
  signs: { v: 1, type: 'chart', mark: 'bar', title: 'Change since last year', y: { label: 'change, %' }, series: [{ id: 'c', label: 'change', points: [['Fiction', 12], ['Essays', -7], ['Poetry', -2.5], ['History', 4]] }] },
  names: { v: 1, type: 'chart', mark: 'bar', title: '各组阅读材料的回忆率', y: { label: '回忆率，%' }, highlight: '每段之后合上书复述，并在七天后再次复述一遍的读者',
    series: [{ id: 'r', label: '回忆率', points: [['只读一遍、没有任何停顿也不做标记的读者', 41], ['在重要句子下面划线但不复述的读者', 46], ['每段之后合上书复述，并在七天后再次复述一遍的读者', 71], ['听录音的读者', null]] }] },
  one: { v: 1, type: 'chart', mark: 'line', title: 'One point', series: [{ id: 'a', label: 'a', points: [[3, 5]] }] },
  equal: { v: 1, type: 'chart', mark: 'line', title: 'Nothing changed', series: [{ id: 'a', label: 'a', points: [[1, 5], [2, 5], [3, 5]] }] },
  read: { v: 1, type: 'chart', mark: 'line', title: 'Read off figure 3', origin: 'paper', cites: ['p. 7'], approximate: true, series: [{ id: 'a', label: 'recall', main: true, points: [[1, 80], [2, 70], [3, 66]] }] },
};

/** Each fails, and the reason names the place. */
export const broken = [
  ['not JSON', '{ "v": 1, ', 'valid JSON'],
  ['a comment', '{"v":1,/* n */"type":"chart"}', 'valid JSON'],
  ['unknown type', { v: 1, type: 'pie', title: 'x' }, 'type'],
  ['no title', { ...good.line, title: '' }, 'title'],
  ['implicit product', { ...good.function, curves: [{ id: 'f', label: 'f', expr: '2x' }] }, 'curves.0.expr'],
  ['unknown name', { ...good.function, curves: [{ id: 'f', label: 'f', expr: 'q*x' }] }, 'curves.0.expr'],
  ['idle slider', { ...good.function, curves: [{ id: 'f', label: 'f', expr: 'x+0*n+0*d' }] }, 'params.0'],
  ['invisible curve', { ...good.logs, curves: [{ id: 'r', label: 'r', expr: '-5-m' }] }, 'curves.0.expr'],
  ['a log axis from 0', { ...good.logs, x: { min: 0, max: 10, log: true } }, 'x'],
  ['log bars', { ...good.bar, y: { log: true } }, 'y.log'],
  ['zero on a log axis', { ...good.log, series: [{ id: 'c', label: 'c', points: [[1, 0], [2, 5]] }] }, 'series.0.points.0'],
  ['names on a line', { ...good.line, series: [{ id: 'c', label: 'c', points: [['Mon', 1], ['Tue', 2]] }] }, 'series.0.points.0'],
  ['a number as text', { ...good.line, series: [{ id: 'c', label: 'c', points: [[1, '64%']] }] }, 'series.0.points.0'],
  ['only gaps', { ...good.line, series: [{ id: 'c', label: 'c', points: [[1, null]] }] }, 'has no values'],
  ['twice the same x', { ...good.line, series: [{ id: 'c', label: 'c', points: [[1, 1], [1, 2]] }] }, 'twice'],
  ['a lost highlight', { ...good.bar, highlight: 'Huge' }, 'highlight'],
  ['two ids alike', { ...good.line, series: [good.line.series[0], good.line.series[0]] }, 'used twice'],
  ['data outside its axes', { ...good.line, y: { min: 200, max: 300 } }, 'nothing inside'],
];
export const later = [['a newer version', { v: 2, type: 'chart' }, 'version'], ['a flowchart', { v: 1, type: 'flow', title: 'x', nodes: [] }, 'type'], ['a comparison', { v: 1, type: 'compare' }, 'type']];
