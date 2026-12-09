#!/usr/bin/env bash
# Renders every raster logo asset from brand/src/*.svg. Needs rsvg-convert (librsvg).
# Output mirrors where PR G will copy them: out/public/** → public/**, out/android/** → android res/.
set -euo pipefail
cd "$(dirname "$0")"
./src/build-svgs.sh
S=src; O=out
rm -rf "$O"; mkdir -p "$O/public/icons" "$O/android"
r() { rsvg-convert -w "$2" -h "$2" "$S/$1" -o "$3"; }

cp "$S/favicon.svg" "$O/public/favicon.svg"
r mark.svg 192 "$O/public/icons/icon-192.png"
r mark.svg 512 "$O/public/icons/icon-512.png"
r maskable.svg 192 "$O/public/icons/icon-maskable-192.png"
r maskable.svg 512 "$O/public/icons/icon-maskable-512.png"
r maskable.svg 180 "$O/public/icons/apple-touch-icon-180.png"
r favicon.svg 32 "$O/public/icons/favicon-32.png"
r favicon.svg 16 "$O/public/icons/favicon-16.png"

# Android: legacy launcher (48dp) and adaptive layers (108dp) per density.
for pair in mdpi:1 hdpi:1.5 xhdpi:2 xxhdpi:3 xxxhdpi:4; do
  d=${pair%%:*}; k=${pair##*:}
  dir="$O/android/mipmap-$d"; mkdir -p "$dir"
  legacy=$(python3 -c "print(round(48*$k))"); layer=$(python3 -c "print(round(108*$k))")
  r mark.svg "$legacy" "$dir/ic_launcher.png"
  r maskable.svg "$legacy" "$dir/ic_launcher_round.png"
  magick "$dir/ic_launcher_round.png" \( +clone -alpha transparent -fill white -draw "circle $((legacy/2)),$((legacy/2)) $((legacy/2)),0" \) -compose DstIn -composite "$dir/ic_launcher_round.png"
  r android-foreground.svg "$layer" "$dir/ic_launcher_foreground.png"
  r android-monochrome.svg "$layer" "$dir/ic_launcher_monochrome.png"
done
mkdir -p "$O/android/mipmap-anydpi-v26" "$O/android/values"
for name in ic_launcher ic_launcher_round; do
cat > "$O/android/mipmap-anydpi-v26/$name.xml" <<XML
<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome"/>
</adaptive-icon>
XML
done
cat > "$O/android/values/ic_launcher_background.xml" <<XML
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#F6F4EE</color>
</resources>
XML
r mark.svg 1024 "$O/store-icon-1024.png"
echo "rendered $(find "$O" -name '*.png' | wc -l) PNGs into $O/"
