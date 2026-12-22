#!/usr/bin/env python3
"""Phase 29 shelf and calendar tokens and contrast check.

Paper stocks (plan D8, third pass): three warm papers besides the card's ivory, so a shelf isn't one flat tone.
They are warm neutrals, not hues: the check below fails any stock outside hue 40–50° (style guide rule 1).

The shelf uses the Library's own materials (plan D8, revised 2026-12-19): a spine is a Library card turned edge-on,
so it is --sheet with --ink type, and there are no collection colours. The only new token is --calendar-ink. Writes:
  design/phase29/tokens/phase29.next.css   --calendar-ink per theme, plus high contrast and forced colours
  design/phase29/tokens/contrast.md        the report
and exits 1 if any pair misses its target.

    python3 design/phase29/tools/contrast.py

Targets (style guide §14, plan W5/W6):
  spine title (serif 13px)      --ink on --sheet under a laid line        >= 4.5 (worst pixel: --motif-ink over --sheet)
  shelf mark (sans 12px caps)   --frame-ink-soft on --surface             >= 4.5
  spine author (sans 12px)      --muted on --sheet                        >= 4.5
  ghost spine title             --quiet on --ghost-card-bg over --desk    >= 4.5
  progress gauge fill           --quiet on --sheet                        >= 3.0 (a UI shape)
  pin lozenge                   --accent on --sheet                       >= 3.0
  calendar dot                  --calendar-ink on --raised                >= 3.0
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

# Values from src/styles/tokens.css (v0.15).
THEMES = {
    'light': {'sheet': '#fdfcf9', 'raised': '#fffdf9', 'desk': '#f6f4ee', 'ink': '#1f1d1a', 'muted': '#5c5852',
              'quiet': '#736e67', 'accent': '#c0603c', 'ghost': ('#fdfcf9', .55),
              'motif': ('#463723', .07), 'surface': '#faf9f5', 'frame_soft': '#655f57'},
    'sepia': {'sheet': '#f7f1e4', 'raised': '#faf5ea', 'desk': '#ece4d3', 'ink': '#2f261c', 'muted': '#5f5242',
              'quiet': '#6e604e', 'accent': '#a8542f', 'ghost': ('#f7f1e4', .55),
              'motif': ('#5a3c19', .08), 'surface': '#f4eddf', 'frame_soft': '#66573f'},
    'dark':  {'sheet': '#2a2926', 'raised': '#2e2d2a', 'desk': '#1f1e1c', 'ink': '#ece9e2', 'muted': '#b5b0a7',
              'quiet': '#97928a', 'accent': '#d9805c', 'ghost': ('#2a2926', .55),
              'motif': ('#fff5e6', .045), 'surface': '#262523', 'frame_soft': '#a29d94'},
}
CALENDAR_ALPHA = {'light': .55, 'sepia': .55, 'dark': .62}

# Paper stocks per theme. A spine is ivory (the card's own) or one of these, by FNV-1a of the document id mod 4.
STOCKS = {
    #          cream      buff       stone
    'light': ('#faf4e6', '#f3e9d5', '#ece8df'),
    'sepia': ('#f5e9cf', '#ecdfc4', '#e9e3d4'),
    'dark':  ('#322f27', '#39352a', '#33322f'),
}
STOCK_NAMES = ('cream', 'buff', 'stone')


def rgb(hex_):
    h = hex_.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def lum(c):
    def ch(v):
        return v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4
    r, g, b = (ch(v) for v in c)
    return .2126 * r + .7152 * g + .0722 * b


def ratio(a, b):
    la, lb = lum(a), lum(b)
    return (max(la, lb) + .05) / (min(la, lb) + .05)


def over(fg, alpha, bg):
    return tuple(f * alpha + b * (1 - alpha) for f, b in zip(fg, bg))


def hexof(c):
    return '#' + ''.join(f'{round(v * 255):02x}' for v in c)


import colorsys


def hue(hex_):
    r, g, b = rgb(hex_)
    return colorsys.rgb_to_hls(r, g, b)[0] * 360


rows, failures, calendar = [], 0, {}
for theme, t in THEMES.items():
    sheet = rgb(t['sheet'])
    ghost_bg = over(rgb(t['ghost'][0]), t['ghost'][1], rgb(t['desk']))
    cal = over(rgb(t['ink']), CALENDAR_ALPHA[theme], rgb(t['raised']))
    calendar[theme] = hexof(cal)
    laid = over(rgb(t['motif'][0]), t['motif'][1], sheet)
    pairs = [
        ('spine title on laid line', t['ink'], hexof(laid), ratio(rgb(t['ink']), laid), 4.5),
        ('shelf mark', t['frame_soft'], t['surface'], ratio(rgb(t['frame_soft']), rgb(t['surface'])), 4.5),
        ('spine author', t['muted'], t['sheet'], ratio(rgb(t['muted']), sheet), 4.5),
        ('ghost spine title', t['quiet'], hexof(ghost_bg), ratio(rgb(t['quiet']), ghost_bg), 4.5),
        ('progress gauge', t['quiet'], t['sheet'], ratio(rgb(t['quiet']), sheet), 3.0),
        ('pin lozenge', t['accent'], t['sheet'], ratio(rgb(t['accent']), sheet), 3.0),
        ('calendar dot', f'ink {round(CALENDAR_ALPHA[theme] * 100)}% → {hexof(cal)}', t['raised'],
         ratio(cal, rgb(t['raised'])), 3.0),
    ]
    for stock_name, stock in zip(STOCK_NAMES, STOCKS[theme]):
        laid_s = over(rgb(t['motif'][0]), t['motif'][1], rgb(stock))
        pairs.append((f'spine title on {stock_name} (laid line)', t['ink'], hexof(laid_s), ratio(rgb(t['ink']), laid_s), 4.5))
        pairs.append((f'progress gauge on {stock_name}', t['quiet'], stock, ratio(rgb(t['quiet']), rgb(stock)), 3.0))
        hu = hue(stock)
        warm = 40 <= hu <= 50
        failures += not warm
        rows.append(f"| {theme} | {stock_name} stock is a warm neutral | `{stock}` | hue {hu:.1f}° | — | 40–50° | {'✓' if warm else '✗'} |")
    for name, fg, bg, r, target in pairs:
        ok = r >= target
        failures += not ok
        rows.append(f"| {theme} | {name} | `{fg}` | `{bg}` | {r:.2f} | {target} | {'✓' if ok else '✗'} |")

css = """/*
 * Phase 29 · calendar ink and paper stocks. GENERATED by design/phase29/tools/contrast.py; edit CALENDAR_ALPHA and
 * STOCKS there. Stocks are warm neutrals (hue 40–50°, checked), not hues. On integration --calendar-ink moves into
 * ReadingCalendar.css and --stock-* into shelf.css (both lazy), not tokens.css.
 */
"""
for theme, sel in (('light', '.app-shell'), ('sepia', '.app-shell[data-theme="sepia"]'),
                   ('dark', '.app-shell[data-theme="dark"]')):
    stocks = ' '.join(f'--stock-{n}: {v};' for n, v in zip(STOCK_NAMES, STOCKS[theme]))
    css += f"{sel} {{ --calendar-ink: {calendar[theme]}; {stocks} }}\n"
css += """@media (prefers-contrast: more) {
  .app-shell { --calendar-ink: var(--ink); --stock-cream: var(--library-card-bg); --stock-buff: var(--library-card-bg); --stock-stone: var(--library-card-bg); }
}
@media (forced-colors: active) {
  .app-shell { --calendar-ink: CanvasText; }
}
"""
(ROOT / 'tokens' / 'phase29.next.css').write_text(css)

total = len(rows)
md = f"""# Phase 29 · contrast report

Generated by `design/phase29/tools/contrast.py`. Spines are paper (`--sheet`) with the Library's own inks and the Settings
laid paper, so every pair below is an existing token pair re-checked where the shelf uses it. **{total - failures} of {total} pass.**

| Theme | Pair | Foreground | Background | Ratio | Target | |
| --- | --- | --- | --- | --- | --- | --- |
""" + '\n'.join(rows) + '\n'
(ROOT / 'tokens' / 'contrast.md').write_text(md)
print(f'{total - failures}/{total} pass')
raise SystemExit(1 if failures else 0)
