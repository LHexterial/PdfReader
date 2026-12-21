#!/usr/bin/env python3
"""Phase 28 contrast check for every new text and UI pair in the kit (brief §4.7).

Phase 28 adds no colour token (brief R2, §4.6), so this tool only checks pairs built from existing tokens. Values are
copied from src/styles/tokens.css (v0.15, cb0c72d). If tokens.css changes, update THEMES and re-run. Writes
design/phase28/contrast.md and exits 1 if any pair misses its target.

    python3 design/phase28/tools/contrast.py

Translucent tokens (--hover) are composited over the surface they sit on. The keycap is a gradient, so both of its
stops are checked and the worse one counts.
"""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]

# src/styles/tokens.css v0.15. accent: light --clay-60, dark --clay-50; accent-ink: light --clay-70, dark --clay-40.
THEMES = {
    'light': {'raised': '#fffdf9', 'float': '#fcfbf7', 'sheet': '#fdfcf9', 'surface': '#faf9f5', 'desk': '#f6f4ee',
              'inset': '#f1eee7', 'ink': '#1f1d1a', 'muted': '#5c5852', 'quiet': '#736e67', 'frame_soft': '#655f57',
              'accent': '#c0603c', 'accent_ink': '#a24e2e', 'hover': ((70, 55, 35), .06),
              'keycap': ('#fffdf9', '#f1ede4')},
    'sepia': {'raised': '#faf5ea', 'float': '#f8f2e5', 'sheet': '#f7f1e4', 'surface': '#f4eddf', 'desk': '#ece4d3',
              'inset': '#e9e0cc', 'ink': '#2f261c', 'muted': '#5f5242', 'quiet': '#6e604e', 'frame_soft': '#66573f',
              'accent': '#a8542f', 'accent_ink': '#8c4425', 'hover': ((90, 60, 25), .07),
              'keycap': ('#fbf6ea', '#ede4d1')},
    'dark':  {'raised': '#2e2d2a', 'float': '#2c2a27', 'sheet': '#2a2926', 'surface': '#262523', 'desk': '#1f1e1c',
              'inset': '#1b1a18', 'ink': '#ece9e2', 'muted': '#b5b0a7', 'quiet': '#97928a', 'frame_soft': '#a29d94',
              'accent': '#d9805c', 'accent_ink': '#e79a7a', 'hover': ((255, 245, 230), .06),
              'keycap': ('#3a3835', '#302e2b')},
}

# (surface, kit selector, foreground token, background token or composite, target)
TEXT, UI = 4.5, 3.0
PAIRS = [
    ('Tooltip label', '.tip', 'ink', 'raised', TEXT),
    ('Tooltip detail line', '.tip-detail', 'muted', 'raised', TEXT),
    ('Keycap text (both gradient stops)', '.tip kbd', 'muted', 'keycap', TEXT),
    ('Selection unit label', '.selection-unit', 'quiet', 'float', TEXT),
    ('Scrub card folio', '.scrub-meta b', 'ink', 'float', TEXT),
    ('Scrub card label and marks', '.scrub-meta, .scrub-marks li', 'muted', 'float', TEXT),
    ('Pass chip comment', '.pass-chip .note', 'muted', 'float', TEXT),
    ('Meaning tag', '.meaning-tag', 'muted', 'surface', TEXT),
    ('Meaning field placeholder', '.meaning-row input::placeholder', 'muted', 'inset', TEXT),
    ('Lookup day heading', '.lookups-group > h4', 'frame_soft', 'surface', TEXT),
    ('Lookup gloss on hover', '.lookup-gloss', 'muted', 'hover/surface', TEXT),
    ('Lookup count and source on hover', '.lookup-term .times, .lookup-source', 'muted', 'hover/surface', TEXT),
    ('Popover lookup times', '.popover-times', 'quiet', 'float', TEXT),
    ('Placeholder slip number', '.placeholder-slip', 'ink', 'sheet', TEXT),
    ('Page finder input', '.page-finder-input span', 'ink', 'inset', TEXT),
    ('Page finder page and detail', '.finder-option .page', 'quiet', 'float', TEXT),
    ('Page finder selected row', '.finder-option[aria-selected]', 'ink', 'hover/float', TEXT),
    ('Page finder match', '.finder-option mark', 'accent_ink', 'hover/float', TEXT),
    ('Drag card source', '.drag-quote cite', 'quiet', 'float', TEXT),
    ('Slip clay edge against the desk', '.placeholder-slip::before', 'accent', 'desk', UI),
    ('Placeholder notch on the rail', '.margin-placeholder', 'accent', 'desk', UI),
    ('Current search tick outline', '.margin-mark[data-current]', 'accent', 'desk', UI),
    ('Finder selected-row rule', '.finder-option[aria-selected] inset', 'accent', 'hover/float', UI),
]


def rgb(hex_):
    h = hex_.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def over(fg_alpha, base):
    (r, g, b), a = fg_alpha
    return tuple(round(c * a + bc * (1 - a)) for c, bc in zip((r, g, b), base))


def lum(c):
    def ch(v):
        v /= 255
        return v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4
    r, g, b = (ch(v) for v in c)
    return .2126 * r + .7152 * g + .0722 * b


def ratio(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True)
    return (la + .05) / (lb + .05)


def backgrounds(theme, name):
    t = THEMES[theme]
    if name == 'keycap':
        return [rgb(stop) for stop in t['keycap']]
    if name.startswith('hover/'):
        return [over(t['hover'], rgb(t[name.split('/')[1]]))]
    return [rgb(t[name])]


def main():
    rows, failed = [], 0
    for label, selector, fg, bg, target in PAIRS:
        cells = []
        for theme in THEMES:
            value = min(ratio(rgb(THEMES[theme][fg]), b) for b in backgrounds(theme, bg))
            ok = value >= target
            failed += not ok
            cells.append(f'{value:.2f}{"" if ok else " ✗"}')
        rows.append(f'| {label} | `{selector}` | `--{fg.replace("_", "-")}` on `{bg}` | {target:g} | ' + ' | '.join(cells) + ' |')
    report = '\n'.join([
        '# Phase 28 contrast report',
        '',
        'Generated by `python3 design/phase28/tools/contrast.py` from `src/styles/tokens.css` v0.15. Text pairs need 4.5:1',
        '(every Phase 28 label is 12–13px). UI shapes need 3:1. `hover/x` is `--hover` composited over `x`.',
        '',
        '| Pair | Kit selector | Tokens | Target | Paper | Sepia | Dark |',
        '| --- | --- | --- | --- | --- | --- | --- |',
        *rows,
        '',
        f'**{len(PAIRS) * 3 - failed} of {len(PAIRS) * 3} pass.**',
        '',
        'The pass chip sits on `--float` (82–84% opaque, with backdrop blur), like the skim chip it replaces in the',
        'tool-chip slot. It is checked on `--float-solid`, its high-contrast and reduced-transparency value. WP9 confirms',
        'the comment line by eye over a shaded page in all three themes.',
        '',
        'High contrast (`prefers-contrast: more`) only strengthens these tokens, and forced colours map them to system',
        'colours (the kit has a `forced-colors` block for each surface), so neither needs its own row.',
        '',
    ])
    (ROOT / 'contrast.md').write_text(report)
    print(report)
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
