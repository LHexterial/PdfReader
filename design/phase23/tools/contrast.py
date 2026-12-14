#!/usr/bin/env python3
"""Contrast check for the Phase 23 library cards, tabs, marks and palette rows (style guide §0 rule 18, §14).

Text needs 4.5:1; marks that carry meaning on their own (underlines, the pin lozenge, the drop rule) need 3:1. Colours with alpha are composited over their real background first.

Writes design/phase23/tokens/contrast.md and contrast.json (read by the review board). Run from the repo root:
    python3 design/phase23/tools/contrast.py
Keep the values here in step with tokens/phase23.next.css; the script fails if any pair misses its target.
"""
import json
import sys
from pathlib import Path

KIT = Path(__file__).resolve().parent.parent


def rgb(value):
    value = value.strip()
    if value.startswith('#'):
        h = value[1:]
        return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)), 1.0
    inner = value[value.index('(') + 1:value.rindex(')')].replace('/', ' ').split()
    r, g, b = (int(x) for x in inner[:3])
    return (r, g, b), float(inner[3]) if len(inner) > 3 else 1.0


def over(fg, bg):
    (f, a), (b, _) = rgb(fg), rgb(bg)
    return tuple(round(f[i] * a + b[i] * (1 - a)) for i in range(3))


def lum(c):
    def ch(v):
        v /= 255
        return v / 12.92 if v <= .03928 else ((v + .055) / 1.055) ** 2.4
    r, g, b = (ch(v) for v in c)
    return .2126 * r + .7152 * g + .0722 * b


def ratio(fg, bg):
    a, b = lum(over(fg, bg)), lum(over(bg, bg))
    hi, lo = max(a, b), min(a, b)
    return (hi + .05) / (lo + .05)


# Theme values from src/styles/tokens.css (v0.12) and the new tokens in tokens/phase23.next.css.
THEMES = {
    'Paper': {'desk': '#f6f4ee', 'sheet': '#fdfcf9', 'raised': '#fffdf9', 'surface': '#faf9f5', 'ink': '#1f1d1a',
              'muted': '#5c5852', 'quiet': '#736e67', 'accent': '#c0603c', 'accent_ink': '#a24e2e',
              'hover': 'rgb(70 55 35 / .06)', 'match': 'rgb(251 214 77 / .40)', 'selected': 'rgb(70 55 35 / .09)',
              'ghost': 'rgb(253 252 249 / .55)'},
    'Sepia': {'desk': '#ece4d3', 'sheet': '#f7f1e4', 'raised': '#faf5ea', 'surface': '#f4eddf', 'ink': '#2f261c',
              'muted': '#5f5242', 'quiet': '#6e604e', 'accent': '#a8542f', 'accent_ink': '#8c4425',
              'hover': 'rgb(90 60 25 / .07)', 'match': 'rgb(251 214 77 / .40)', 'selected': 'rgb(90 60 25 / .10)',
              'ghost': 'rgb(247 241 228 / .55)'},
    'Dark': {'desk': '#1f1e1c', 'sheet': '#2a2926', 'raised': '#2e2d2a', 'surface': '#262523', 'ink': '#ece9e2',
             'muted': '#b5b0a7', 'quiet': '#97928a', 'accent': '#d9805c', 'accent_ink': '#e79a7a',
             'hover': 'rgb(255 245 230 / .06)', 'match': 'rgb(245 194 81 / .27)', 'selected': 'rgb(255 245 230 / .09)',
             'ghost': 'rgb(42 41 38 / .55)'},
}

rows = []


def check(group, name, fg, bg, target):
    value = ratio(fg, bg)
    rows.append({'group': group, 'pair': name, 'fg': fg, 'bg': bg, 'ratio': round(value, 2), 'target': target,
                 'pass': value >= target})


def flat(fg, bg):
    return '#%02x%02x%02x' % over(fg, bg)


for theme, t in THEMES.items():
    g = f'{theme} theme'
    hover_card = flat(t['hover'], t['sheet'])
    selected = flat(t['selected'], t['sheet'])
    ghost = flat(t['ghost'], t['desk'])
    chip = flat(t['hover'], t['raised'])
    mark = flat(t['match'], t['raised'])
    check(g, 'Card title (--ink on --sheet)', t['ink'], t['sheet'], 4.5)
    check(g, 'Card meta line (--muted on --sheet)', t['muted'], t['sheet'], 4.5)
    check(g, 'Card counts line (--quiet on --sheet)', t['quiet'], t['sheet'], 4.5)
    check(g, 'Card counts on hover (--library-count-ink-washed = --muted)', t['muted'], hover_card, 4.5)
    check(g, 'Card counts when selected (--muted on --library-selected)', t['muted'], selected, 4.5)
    check(g, 'Card title when selected', t['ink'], selected, 4.5)
    check(g, 'Pin lozenge (--accent on --sheet)', t['accent'], t['sheet'], 3)
    check(g, 'Pin lozenge when selected', t['accent'], selected, 3)
    check(g, 'Ghost card title (--ink on --ghost-card-bg over --desk)', t['ink'], ghost, 4.5)
    check(g, 'Ghost card note (--muted on --ghost-card-bg over --desk)', t['muted'], ghost, 4.5)
    check(g, 'Collection tab (--muted on --desk)', t['muted'], t['desk'], 4.5)
    check(g, 'Collection tab count (--quiet on --desk)', t['quiet'], t['desk'], 4.5)
    check(g, 'Drop rule (--accent on --desk)', t['accent'], t['desk'], 3)
    check(g, 'Library link at rest (--quiet on --desk)', t['quiet'], t['desk'], 4.5)
    check(g, 'Library link on hover (--accent-ink on --desk)', t['accent_ink'], t['desk'], 4.5)
    check(g, 'Search match (--ink on --pdf-match over --raised)', t['ink'], mark, 4.5)
    check(g, 'Folio chip (--muted on --hover over --raised)', t['muted'], chip, 4.5)
    check(g, 'Your-note prefix (--accent-ink on --raised)', t['accent_ink'], t['raised'], 4.5)
    check(g, 'Row meaning / comment (--muted on --raised)', t['muted'], t['raised'], 4.5)
    status = t['muted'] if theme == 'Dark' else t['quiet']
    check(g, 'Index status (--index-status-ink on --raised)', status, t['raised'], 4.5)
    check(g, 'Preview column text (--muted on --surface)', t['muted'], t['surface'], 4.5)
    check(g, 'Scope chip (--muted on --raised)', t['muted'], t['raised'], 4.5)
    check(g, 'Scope indicator (--accent on --raised)', t['accent'], t['raised'], 3)

(KIT / 'tokens' / 'contrast.json').write_text(json.dumps(rows, indent=1) + '\n')
lines = ['# Phase 23 contrast check', '',
         'Generated by `python3 design/phase23/tools/contrast.py`. Text targets 4.5:1; meaningful marks 3:1.', '',
         '| Where | Pair | Foreground | Background | Ratio | Target | |', '| --- | --- | --- | --- | --- | --- | --- |']
for r in rows:
    lines.append(f"| {r['group']} | {r['pair']} | `{r['fg']}` | `{r['bg']}` | {r['ratio']:.2f} | {r['target']} | {'pass' if r['pass'] else '**FAIL**'} |")
(KIT / 'tokens' / 'contrast.md').write_text('\n'.join(lines) + '\n')
failed = [r for r in rows if not r['pass']]
print(f'{len(rows)} pairs, {len(failed)} failing')
for r in failed:
    print('FAIL', r['group'], r['pair'], r['ratio'])
sys.exit(1 if failed else 0)
