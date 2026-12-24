#!/bin/sh
# Make the Art Box's pictures: 216 per model, cut to the screen's shape (720 x 412) as WebP.
# Usage: tools/build-images.sh <model> <folder of A-B-C.jpeg or A-B-C.webp, 1024 x 600>
#   dall-e         DALL-E 3
#   nano-banana    Imagen 4 + Nano Banana
#   nano-banana-3  Nano Banana 3
# The source for all three is https://static.fcc.lol/ai-art-box/<model>/A-B-C.jpeg (the one
# copy, which the simulator and Rolodex OS load directly); these are this panel's local copies.
# Needs cwebp.
set -e
MODEL="$1"; SRC="$2"
OUT="$(dirname "$0")/../images/$MODEL"
mkdir -p "$OUT"
for f in "$SRC"/?-?-?.*; do
  # 1024 x 600 is a little taller than the screen: lose 7 px top and bottom, then scale.
  cwebp -quiet -q 76 -crop 0 7 1024 586 -resize 720 412 "$f" -o "$OUT/$(basename "${f%.*}").webp"
done
echo "$MODEL: $(ls "$OUT" | wc -l | tr -d ' ') pictures, $(du -sh "$OUT" | cut -f1)"
