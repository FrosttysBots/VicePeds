#!/bin/sh
# Pictures of the menu in build/shot/<name>: sh tests/menushot.sh <name> [width] [height] [lines for [menu], ; between]
cd "$(dirname "$0")/.." || exit 1
out="build/shot/$1"; w="${2:-1920}"; h="${3:-1080}"
mkdir -p build/shot
build/fakehook/Release/menushot.exe build/Release/VicePeds.asi "$out" "$4" > /dev/null || exit 1
set --
for f in "$out"/*.txt; do set -- "$@" "$f" "${f%.txt}.png"; done
build/Release/overlaypaint.exe "$w" "$h" "$@"
