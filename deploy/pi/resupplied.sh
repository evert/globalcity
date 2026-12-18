#!/usr/bin/env bash
# One-time, Dec 18 2026: the Moon bases' last supplies (moonbases.ts suppliedAt) for bases from before they were
# kept, taken as each base's last lander touchdown since the Moon reset in the server's log. Writes
# data/save/resupplied.json on the Pi; the server reads it at boot for bases that have none. Run it just before the
# restart that brings suppliedAt in:
#
#   deploy/pi/resupplied.sh [host]   # then deploy/pi/push.sh [host] --restart
set -euo pipefail
HOST="${1:-${HOST:-node05}}"
OUT=/opt/globalcity/data/save/resupplied.json
ssh "$HOST" "sudo journalctl -u globalcity --since 2026-12-15 -o short-unix --no-pager \
  | grep -E 'Moon base .*: lander .* touched down' \
  | sed -E 's/^([0-9]+)\.([0-9]{3})[0-9]* .*Moon base (.*): lander .* touched down.*/\1\2\t\3/' \
  | jq -R -s 'split(\"\n\") | map(select(length > 0) | split(\"\t\") | {key: .[1], value: (.[0] | tonumber)}) | from_entries' \
  | sudo -u globalcity tee $OUT"
echo
