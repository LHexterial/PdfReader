#!/usr/bin/env python3
"""Draw design/phase17/assets/layers-diagram.svg: an exploded isometric view of the five "layered desk" layers.

Run: python3 design/phase17/tools/build-layers-diagram.py
"""
from pathlib import Path

ISO = "matrix(0.866 0.5 -0.866 0.5 0 0)"
CX = 250
LABEL_X = 488
OUT = Path(__file__).resolve().parent.parent / "assets" / "layers-diagram.svg"

# (zh, en, width, height, radius, fill, stroke, centre y, decoration)
PLATES = [
    ("L0 桌框", "Frame · shelf, buffer tabs, rail, sidebar", 300, 210, 10, "#ebe7dd", "rgb(70 55 35 / .22)", 418, "frame"),
    ("L1 桌面", "Desk · reading area, inspector", 230, 170, 14, "#f6f4ee", "rgb(70 55 35 / .18)", 330, "desk"),
    ("L2 纸张", "Sheet · PDF pages, active tab, selected rows", 120, 150, 2, "#ffffff", "rgb(60 45 30 / .20)", 246, "page"),
    ("L3 浮层", "Float · toolbar pill, menus, toasts (glass)", 150, 34, 17, "rgb(252 251 247 / .9)", "rgb(70 55 35 / .20)", 170, "pill"),
    ("L4 模态", "Modal · settings, palette, drag ghost", 170, 110, 14, "#fdfcf9", "rgb(70 55 35 / .20)", 100, "modal"),
]


def decoration(kind, x0, y0, w, h, rx, fill, stroke):
    if kind == "frame":
        return (f'<rect x="{x0}" y="{y0}" width="{w}" height="{h}" rx="{rx}" fill="#ebe7dd" filter="url(#grain)"/>'
                f'<rect x="{x0 + 8}" y="{y0 + 8}" width="{w - 16}" height="16" rx="5" fill="rgb(70 55 35 / .07)"/>'
                f'<rect x="{x0 + 8}" y="{y0 + 30}" width="20" height="{h - 38}" rx="5" fill="rgb(70 55 35 / .07)"/>')
    if kind == "desk":
        # The active buffer tab rises from the desk's back edge as part of the same plate.
        return (f'<rect x="{x0}" y="{y0}" width="{w}" height="{h}" rx="{rx}" fill="url(#lamp)"/>'
                f'<path d="M{x0 + 150} {y0 + 1} v-12 a6 6 0 0 1 6 -6 h44 a6 6 0 0 1 6 6 v12 z" fill="{fill}" stroke="{stroke}"/>'
                f'<rect x="{x0 + 151}" y="{y0 - 1}" width="54" height="4" fill="{fill}"/>'
                f'<rect x="{x0 + 166}" y="{y0 - 3}" width="24" height="2.4" rx="1.2" fill="#c0603c"/>')
    if kind == "page":
        lines = "".join(f'<rect x="{x0 + 14}" y="{y0 + 24 + i * 14}" width="{w - 28 - (i % 3) * 14}" height="3" rx="1.5" '
                        f'fill="rgb(60 45 30 / .22)"/>' for i in range(8))
        return f'<rect x="{x0 + 14}" y="{y0 + 10}" width="60" height="5" rx="2.5" fill="rgb(60 45 30 / .5)"/>' + lines
    if kind == "pill":
        dots = "".join(f'<circle cx="{x0 + 18 + i * 19}" cy="0" r="5" '
                       f'fill="{"#efd5c3" if i == 2 else "rgb(70 55 35 / .14)"}"/>' for i in range(7))
        return dots + f'<rect x="{x0 + 18 + 2 * 19 - 5}" y="7" width="10" height="2" rx="1" fill="#c0603c"/>'
    if kind == "modal":
        rows = "".join(f'<rect x="{x0 + 12}" y="{y0 + 40 + i * 16}" width="{w - 24 - (i % 2) * 30}" height="10" rx="3" '
                       f'fill="{"#efd5c3" if i == 0 else "rgb(70 55 35 / .08)"}"/>' for i in range(4))
        return f'<rect x="{x0 + 12}" y="{y0 + 12}" width="{w - 24}" height="18" rx="6" fill="#e6e1d6"/>' + rows
    return ""


def main():
    out = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="780" height="580" viewBox="0 0 780 580" '
        'font-family="DM Sans, PingFang SC, Noto Sans SC, system-ui, sans-serif">',
        '<title>Layered desk: five layers, back to front</title>',
        '<defs>',
        '<filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="8"/></filter>',
        '<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/>'
        '<feColorMatrix values="0 0 0 0 .28 0 0 0 0 .22 0 0 0 0 .14 0 0 0 .16 -.03"/>'
        '<feComposite in2="SourceGraphic" operator="in"/></filter>',
        '<radialGradient id="lamp" cx=".5" cy="0" r=".9"><stop offset="0" stop-color="#fffdf9" stop-opacity=".95"/>'
        '<stop offset=".6" stop-color="#fffdf9" stop-opacity="0"/></radialGradient>',
        '</defs>',
        '<rect width="780" height="580" fill="#f3f0e9"/>',
        # The light: a small lamp glyph with rays falling down and to the front.
        '<g stroke="#c0603c" stroke-width="1.5" stroke-linecap="round" fill="none">'
        '<circle cx="496" cy="36" r="7" fill="#f4e6dd"/>'
        '<path d="M496 49v10M487 46l-6 8M505 46l6 8"/></g>',
        '<text x="516" y="34" font-size="13" fill="#5c5852">光从上方略偏前</text>',
        '<text x="516" y="52" font-size="12" fill="#736e67">one light, above and slightly in front</text>',
    ]
    for zh, en, w, h, rx, fill, stroke, y, kind in PLATES:
        x0, y0 = -w / 2, -h / 2
        out.append(
            f'<g transform="translate({CX} {y}) {ISO}">'
            f'<rect x="{x0 + 6}" y="{y0 + 10}" width="{w}" height="{h}" rx="{rx}" fill="rgb(60 42 20 / .16)" filter="url(#soft)"/>'
            f'<rect x="{x0}" y="{y0}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="1"/>'
            f'{decoration(kind, x0, y0, w, h, rx, fill, stroke)}</g>')
        corner = CX + (w / 2) * 0.866 + 8
        out.append(f'<path d="M{corner:.0f} {y} H{LABEL_X - 10}" stroke="rgb(70 55 35 / .35)" stroke-dasharray="2 3"/>')
        out.append(f'<circle cx="{corner:.0f}" cy="{y}" r="2.5" fill="#c0603c"/>')
        out.append(f'<text x="{LABEL_X}" y="{y - 3}" font-size="15" font-weight="560" fill="#1f1d1a">{zh}</text>')
        out.append(f'<text x="{LABEL_X}" y="{y + 15}" font-size="12" fill="#5c5852">{en}</text>')
    out.append('<text x="24" y="562" font-size="12" fill="#736e67">井（L-1）：页码胶囊、搜索框、分段轨道、开启的开关 · '
               'Wells: page pill, search, segment tracks, pressed toggles</text>')
    out.append('</svg>')
    OUT.write_text("\n".join(out) + "\n")


if __name__ == "__main__":
    main()
