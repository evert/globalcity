#!/bin/sh
# every place at once: tools/prototype/farm/check.sh [years] [farms] [game] [layouts]
cd "$(dirname "$0")/../../.." || exit 1
Y=${1:-10}
F=${2:-4}
[ $# -gt 1 ] && shift 2
for p in norfolk flevoland saskatoon; do (out=$(npx tsx tools/prototype/farm/check.ts "$Y" "$F" $p "$@" 2>&1) && echo "$out") & done
wait
