// Phase 17 · contrast check for the "layered desk" colors (design/phase17/tokens/depth.next.css).
// Run: node design/phase17/tools/contrast-depth.mjs   (exits 1 on any failure)
const lum = (hex) => {
  const n = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const themes = {
  light: { frame: '#ebe7dd', desk: '#f6f4ee', sheet: '#fdfcf9', float: '#fcfbf7', well: '#e6e1d6', ink: '#1f1d1a',
    muted: '#5c5852', quiet: '#736e67', frameInkSoft: '#655f57', pressedFill: '#efd5c3', pressedInk: '#7c3a21',
    pressedBar: '#c0603c', accentTop: '#c96a47', accentBottom: '#b4573a', onAccent: '#ffffff' },
  sepia: { frame: '#e1d6bf', desk: '#ece4d3', sheet: '#f7f1e4', float: '#f8f2e5', well: '#dacfb7', ink: '#2f261c',
    muted: '#5f5242', quiet: '#6e604e', frameInkSoft: '#66573f', pressedFill: '#e8c9b0', pressedInk: '#8c4425',
    pressedBar: '#a8542f', accentTop: '#c96a47', accentBottom: '#b4573a', onAccent: '#ffffff' },
  dark: { frame: '#151413', desk: '#1f1e1c', sheet: '#2a2926', float: '#2c2a27', well: '#0f0e0d', ink: '#ece9e2',
    muted: '#b5b0a7', quiet: '#97928a', frameInkSoft: '#a29d94', pressedFill: '#43302a', pressedInk: '#e79a7a',
    pressedBar: '#d9805c', accentTop: '#e3906d', accentBottom: '#d9805c', onAccent: '#1f1e1c' },
};
const pairs = [
  // [foreground, background, minimum, what]
  ['ink', 'frame', 4.5, 'body text on the frame'], ['muted', 'frame', 4.5, 'secondary text on the frame'],
  ['frameInkSoft', 'frame', 4.5, 'tab labels on the frame'], ['frameInkSoft', 'well', 4.5, 'tab labels in a recessed well'],
  ['ink', 'desk', 4.5, 'text on the desk'], ['muted', 'sheet', 4.5, 'secondary text on sheets'],
  ['muted', 'float', 4.5, 'secondary text on floats'], ['muted', 'well', 4.5, 'secondary text in wells'],
  ['ink', 'well', 4.5, 'text in wells'],
  ['pressedInk', 'pressedFill', 4.5, 'icon/label of an "on" toggle'],
  ['pressedBar', 'pressedFill', 3, 'clay bar on an "on" toggle (non-text)'],
  ['pressedBar', 'sheet', 3, 'clay bar on an "on" toggle against the pill'],
  ['pressedBar', 'desk', 3, 'active-tab underline on the desk (non-text)'],
  ['onAccent', 'accentBottom', 4.5, 'label on the accent button (darkest stop)'],
  ['onAccent', 'accentTop', 3, 'label on the accent button (lightest stop, large/bold)'],
];
let failed = 0;
const rows = [];
for (const [theme, c] of Object.entries(themes)) {
  for (const [fg, bg, min, what] of pairs) {
    const r = ratio(c[fg], c[bg]);
    const ok = r >= min;
    if (!ok) failed += 1;
    rows.push(`${ok ? 'ok  ' : 'FAIL'} ${theme.padEnd(5)} ${r.toFixed(2).padStart(5)} ≥ ${min}  ${fg} on ${bg} · ${what}`);
  }
}
console.log(rows.join('\n'));
console.log(`\n${rows.length - failed}/${rows.length} pairs pass`);
process.exit(failed ? 1 : 0);
