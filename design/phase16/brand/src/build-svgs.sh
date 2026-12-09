#!/usr/bin/env bash
# Writes every logo SVG variant from one artwork definition (40×40 grid, centred at 20,20). Run before render.sh.
set -euo pipefail
cd "$(dirname "$0")"
PAGE='M9.5 8.75a2.25 2.25 0 0 1 2.25-2.25H24.5l6 6v18.75a2.25 2.25 0 0 1-2.25 2.25h-16.5a2.25 2.25 0 0 1-2.25-2.25Z'
FOLD='M24.5 6.5v4a2 2 0 0 0 2 2h4'
LINES='M14 17h8M14 21.5h8M14 26h5.5'
MARK='<rect x="25.5" y="16" width="2.5" height="11" rx="1.25"'
art() { # $1 page fill, $2 ink, $3 line ink, $4 mark
  echo "<path d=\"$PAGE\" fill=\"$1\" stroke=\"$2\" stroke-width=\"2\" stroke-linejoin=\"round\"/>"
  echo "<path d=\"$FOLD\" fill=\"none\" stroke=\"$2\" stroke-width=\"2\" stroke-linejoin=\"round\"/>"
  echo "<path d=\"$LINES\" stroke=\"$3\" stroke-width=\"1.75\" stroke-linecap=\"round\"/>"
  echo "$MARK fill=\"$4\"/>"
}
svg() { echo "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"$1\">"; }

{ echo '<!-- LexiPDF mark (Phase 16 §2.9): a page with a folded corner and a clay annotation mark in its right margin. -->'
  svg "0 0 40 40"
  echo '<rect x=".5" y=".5" width="39" height="39" rx="10" fill="#f6f4ee" stroke="#463723" stroke-opacity=".14"/>'
  art "#fffdf9" "#2a2723" "#8a8378" "#c0603c"; echo '</svg>'; } > mark.svg

{ echo '<!-- LexiPDF mark on warm charcoal, for dark surfaces. -->'
  svg "0 0 40 40"; echo '<rect width="40" height="40" rx="10" fill="#1f1e1c"/>'
  art "#2e2d2a" "#ece9e2" "#97928a" "#d9805c"; echo '</svg>'; } > mark-dark.svg

{ echo '<!-- LexiPDF glyph without tile. Page and lines follow currentColor; the margin mark stays clay. -->'
  svg "0 0 40 40" | sed 's/>$/ fill="none">/'
  art "none" "currentColor" "currentColor\" stroke-opacity=\".5" "#c0603c"; echo '</svg>'; } > glyph.svg

{ echo '<!-- PWA maskable icon: full-bleed ivory; artwork inside the 40% safe radius. -->'
  svg "0 0 40 40"; echo '<rect width="40" height="40" fill="#f6f4ee"/><g transform="translate(20 20) scale(.7) translate(-20 -20)">'
  art "#fffdf9" "#2a2723" "#8a8378" "#c0603c"; echo '</g></svg>'; } > maskable.svg

{ echo '<!-- Android adaptive foreground, 108dp; artwork inside the 66dp safe circle. -->'
  svg "0 0 108 108"; echo '<g transform="translate(54 54) scale(1.7) translate(-20 -20)">'
  art "#fffdf9" "#2a2723" "#8a8378" "#c0603c"; echo '</g></svg>'; } > android-foreground.svg

{ echo '<!-- Android 13+ themed (monochrome) layer; the system tints it. -->'
  svg "0 0 108 108"; echo '<g transform="translate(54 54) scale(1.7) translate(-20 -20)">'
  art "none" "#000" "#000" "#000"; echo '</g></svg>'; } > android-monochrome.svg

echo '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108"><rect width="108" height="108" fill="#f6f4ee"/></svg>' > android-background.svg

# Small-size favicon: same silhouette, two heavier lines, wider mark, so it survives 16px tabs.
cat > favicon.svg <<SVG
<!-- LexiPDF favicon: simplified mark for 16–32px browser tabs. -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
<rect x=".5" y=".5" width="39" height="39" rx="10" fill="#f6f4ee" stroke="#463723" stroke-opacity=".18"/>
<path d="$PAGE" fill="#fffdf9" stroke="#2a2723" stroke-width="2.75" stroke-linejoin="round"/>
<path d="$FOLD" fill="none" stroke="#2a2723" stroke-width="2.5" stroke-linejoin="round"/>
<path d="M14 18h7.5M14 24h5" stroke="#6f695f" stroke-width="2.5" stroke-linecap="round"/>
<rect x="25" y="16" width="3.25" height="11" rx="1.6" fill="#c0603c"/>
</svg>
SVG
