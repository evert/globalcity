#!/bin/bash
# The maps of the planets and moons in space (client/public/assets/space, ATTRIBUTION.md): the public-domain NASA,
# USGS and PDS maps listed in sources.txt, downloaded to one folder, made into <id>-512.jpg and <id>-2048.jpg:
# equirectangular, north up, longitude -180..180 east, 0 in the middle.
#   tools/space-maps/process.sh <downloads> client/public/assets/space
# (needs ImageMagick 7 and python3)
set -e
D=$(cd "$(dirname "$0")" && pwd)
S=$1
O=$2
T=$(mktemp -d)
trap 'rm -r "$T"' EXIT
out() { # id, then magick options producing the full-size map from the source
  local id=$1; shift
  magick "$@" -colorspace sRGB -type TrueColor -resize '2048x1024!' -strip -quality 84 -interlace JPEG "$O/$id-2048.jpg"
  magick "$O/$id-2048.jpg" -resize '512x256!' -strip -quality 86 "$O/$id-512.jpg"
}
# never seen (Voyager saw only the south of Uranus's moons and Triton; the poles of some): its average colour, not
# black or white. (fill <id> <source> <colour left blank>)
fill() {
  local mean
  mean=$(magick "$2" -resize 1024x512 -fuzz 6% -transparent "$3" -scale '1x1!' -alpha off -format '%[pixel:p{0,0}]' info:)
  magick "$2" -resize '4096x2048>' -fuzz 6% -fill "$mean" -opaque "$3" "$T/$1-filled.png"
}
for id in io enceladus tethys dione rhea deimos; do out $id "$S/$id.png"; done
fill mercury "$S/mercury.png" white && out mercury "$T/mercury-filled.png"
fill europa "$S/europa.png" black && out europa "$T/europa-filled.png"
fill callisto "$S/callisto.png" black && out callisto "$T/callisto-filled.png" -level 0%,70%
fill ganymede "$S/ganymede.tif" black && out ganymede "$T/ganymede-filled.png"
fill triton "$S/triton.png" white && out triton "$T/triton-filled.png"
fill titania "$S/titania.jpg" black && out titania "$T/titania-filled.png"
fill oberon "$S/oberon.jpg" black && out oberon "$T/oberon-filled.png"
out iapetus "$S/iapetus.tif"
out phobos "$S/phobos.jpg"
# Titan: the 938 nm surface under a thin wash of its orange haze
out titan "$S/titan.tif" -colorspace gray +level-colors '#4a3010,#f2c47a'
# Jupiter: Cassini's map, as it is (its bands drift: only east must be to the right)
out jupiter "$S/jupiter.tif"
# Saturn: three float planes; saturn-fix.py fills its gaps and the rings' shadow from the rows round them and warms it;
# columns 1..3600 (the 3601st repeats the first), 0..360 east: rolled to put 0 in the middle
python3 -I "$D/fits2ppm.py" "$S/saturn.fits" "$T/saturn-raw.ppm"
python3 -I "$D/saturn-fix.py" "$T/saturn-raw.ppm" "$T/saturn-fixed.ppm"
out saturn "$T/saturn-fixed.ppm" -crop 3600x1801+1+0 +repage -roll +1800+0
