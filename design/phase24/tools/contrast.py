#!/usr/bin/env python3
"""Phase 24 margin text and tick contrast against the desk."""
import re
from pathlib import Path

styles = Path(__file__).resolve().parents[3] / 'src/styles'
normal, high = (styles / 'tokens.css').read_text().split('@media (prefers-contrast: more) {', 1)
annotations = dict(re.findall(r'\[data-color="(\w+)"\]\s*{\s*--annotation-rgb:\s*([\d ]+);',
                              (styles / 'annotations.css').read_text()))


def properties(css):
    return dict(re.findall(r'--([\w-]+):\s*([^;]+);', css))


def block(css, theme):
    selector = '.app-shell' + ('' if theme == 'paper' else f'[data-theme="{theme}"]')
    return properties(re.search(r'^\s*' + re.escape(selector) + r'\s*{([^}]+)}', css, re.M)[1])


def rgb(tokens, key):
    value = tokens[key]
    if value.startswith('var(--'):
        value = tokens[value[6:-1]]
    return bytes.fromhex(value.removeprefix('#'))


def lum(c):
    def ch(v):
        v /= 255
        return v / 12.92 if v <= .03928 else ((v + .055) / 1.055) ** 2.4
    r, g, b = (ch(v) for v in c)
    return .2126 * r + .7152 * g + .0722 * b


def ratio(fg, bg):
    hi, lo = sorted((lum(fg), lum(bg)), reverse=True)
    return (hi + .05) / (lo + .05)


failed = False
for theme in ('paper', 'sepia', 'dark'):
    base = properties(normal.split(':root {', 1)[1].split('}', 1)[0]) | block(normal, 'paper') | block(normal, theme)
    for mode, tokens in [('normal', base), ('high', base | block(high, theme))]:
        desk = rgb(tokens, 'desk')
        ink = rgb(tokens, 'ink')
        for name in ('muted', 'quiet', 'ink', 'amber', 'mint', 'sky', 'rose', 'violet'):
            if name in ('muted', 'quiet', 'ink'):
                color, target = rgb(tokens, name), 4.5
            else:
                # Approved R14 edge: equal sRGB weights with 90% alpha over desk.
                channels = map(int, annotations[name].split())
                color = [0.45 * (a + b) + 0.10 * d for a, b, d in zip(channels, ink, desk)]
                target = 3
            value = ratio(color, desk)
            failed |= value < target
            print(f'{theme:5} {mode:6} {name:6} {value:5.2f} / {target:.1f}', 'FAIL' if value < target else 'OK')
raise SystemExit(int(failed))
