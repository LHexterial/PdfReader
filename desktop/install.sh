#!/usr/bin/env bash
set -euo pipefail

DESKTOP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$DESKTOP_DIR/.." && pwd)"

BIN_DIR="${XDG_BIN_HOME:-$HOME/.local/bin}"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
APPS_DIR="$DATA_HOME/applications"
ICONS_DIR="$DATA_HOME/icons/hicolor"

LAUNCHER_SRC="$DESKTOP_DIR/lexipdf"
LAUNCHER_DST="$BIN_DIR/lexipdf"
DESKTOP_FILE="$APPS_DIR/lexipdf.desktop"

chmod +x "$LAUNCHER_SRC" "$DESKTOP_DIR/install.sh" "$DESKTOP_DIR/uninstall.sh"

if [[ ! -f "$REPO_ROOT/dist/index.html" ]]; then
  echo "Building LexiPDF production bundle (dist/)..."
  (cd "$REPO_ROOT" && npm run build)
fi

PREV_PDF_DEFAULT=""
if command -v xdg-mime >/dev/null 2>&1; then
  PREV_PDF_DEFAULT="$(xdg-mime query default application/pdf 2>/dev/null || true)"
fi

mkdir -p "$BIN_DIR" "$APPS_DIR" \
  "$ICONS_DIR/192x192/apps" \
  "$ICONS_DIR/512x512/apps" \
  "$ICONS_DIR/scalable/apps"

ln -sfn "$LAUNCHER_SRC" "$LAUNCHER_DST"

cp -f "$REPO_ROOT/public/icons/icon-192.png" "$ICONS_DIR/192x192/apps/lexipdf.png"
cp -f "$REPO_ROOT/public/icons/icon-512.png" "$ICONS_DIR/512x512/apps/lexipdf.png"
cp -f "$REPO_ROOT/public/favicon.svg" "$ICONS_DIR/scalable/apps/lexipdf.svg"

cat > "$DESKTOP_FILE" <<EOF
[Desktop Entry]
Type=Application
Version=1.5
Name=LexiPDF
GenericName=PDF Reader
GenericName[zh_CN]=PDF 阅读器
Comment=Private local PDF reading desk for close reading, annotations, translation, and vocabulary study
Comment[zh_CN]=安静私密的本地 PDF 精读、批注、翻译与生词学习工作台
Exec=$LAUNCHER_DST %F
TryExec=$LAUNCHER_DST
Icon=lexipdf
Terminal=false
Categories=Office;Viewer;
MimeType=application/pdf;
StartupNotify=true
StartupWMClass=lexipdf
Keywords=pdf;reader;document;study;annotation;translation;阅读器;文档;
EOF

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APPS_DIR" >/dev/null 2>&1 || true
fi
# Adding a user-level .desktop file can implicitly take precedence over system mimeinfo.cache when no explicit default exists.
# Preserve whatever PDF handler was active before installation.
if [[ -n "$PREV_PDF_DEFAULT" && "$PREV_PDF_DEFAULT" != "lexipdf.desktop" ]] && command -v xdg-mime >/dev/null 2>&1; then
  CURRENT_PDF_DEFAULT="$(xdg-mime query default application/pdf 2>/dev/null || true)"
  if [[ "$CURRENT_PDF_DEFAULT" == "lexipdf.desktop" ]]; then
    xdg-mime default "$PREV_PDF_DEFAULT" application/pdf || true
  fi
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t "$ICONS_DIR" >/dev/null 2>&1 || true
fi

echo "Installed LexiPDF desktop entry:"
echo "  Launcher: $LAUNCHER_DST -> $LAUNCHER_SRC"
echo "  Desktop:  $DESKTOP_FILE (registered as optional PDF handler; system default unchanged)"
echo "  Data dir: $DATA_HOME/lexipdf"
