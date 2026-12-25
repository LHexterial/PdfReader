#!/usr/bin/env bash
set -euo pipefail

BIN_DIR="${XDG_BIN_HOME:-$HOME/.local/bin}"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
APPS_DIR="$DATA_HOME/applications"
ICONS_DIR="$DATA_HOME/icons/hicolor"

rm -f \
  "$BIN_DIR/lexipdf" \
  "$APPS_DIR/lexipdf.desktop" \
  "$ICONS_DIR/192x192/apps/lexipdf.png" \
  "$ICONS_DIR/512x512/apps/lexipdf.png" \
  "$ICONS_DIR/scalable/apps/lexipdf.svg"

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APPS_DIR" >/dev/null 2>&1 || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t "$ICONS_DIR" >/dev/null 2>&1 || true
fi

echo "Removed LexiPDF desktop launcher and application entry."
echo "User data was preserved at: $DATA_HOME/lexipdf"
