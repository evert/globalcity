#!/bin/sh
# every place at once: tools/prototype/farm/check.sh [years] [farms]
cd "$(dirname "$0")/../../.." || exit 1
T=$(mktemp -d)
for p in norfolk flevoland saskatoon; do npx tsx tools/prototype/farm/check.ts "${1:-10}" "${2:-4}" $p >"$T/$p" 2>&1 & done
wait
cat "$T/norfolk" "$T/flevoland" "$T/saskatoon"
rm -r "$T"
