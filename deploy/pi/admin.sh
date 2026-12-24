#!/usr/bin/env bash
# GlobalCity admin from your dev machine (runs the request on the Pi itself; the admin API only
# answers on loopback, never through the Cloudflare tunnel, and needs the token in data/save/admin-token).
#
#   deploy/pi/admin.sh announce "Server restart in 5 minutes" [minutes=60] [info|warn]
#   deploy/pi/admin.sh clear
#   deploy/pi/admin.sh status
#   deploy/pi/admin.sh grant <mayor name | player id prefix> <amount>   # cash for one city, live
#   deploy/pi/admin.sh science <mayor name | player id prefix> <amount> # into the world's research, credited to them
#   deploy/pi/admin.sh science --world <amount>  # into the world's research, credited to nobody
#   deploy/pi/admin.sh build <tool> <x> <y>   # one click of a build tool (wire, road, rail, ...: ToolId in shared/src/tools.ts;
#                                              # not the bulldozer) for the mayor who owns the plot, free, live
#   deploy/pi/admin.sh signups                 # world reset: when, how many players asked to be notified, and who
#   deploy/pi/admin.sh mayors                  # every mayor, last seen first, with the browser they last played from
#   deploy/pi/admin.sh settings                # server settings (server/src/settings.ts)
#   deploy/pi/admin.sh set releaseIdleCities off   # change one (on/off), live and kept across restarts
#   deploy/pi/admin.sh set venusLanders on     # open the Venus landers (docs/venus.md); they are off until then
#   deploy/pi/admin.sh set solarFlares on      # the Sun fires flares by itself (docs/solar-storms.md); off until then
#   deploy/pi/admin.sh flare earth|mars|none|<degrees> [half]  # a solar flare now, by hand: aimed at the Earth and
#                                              # Moon, at Mars, at neither, or at a heliocentric longitude
#   deploy/pi/admin.sh storm earth|mars <times>  # the storm on or coming there (earth: the Moon's too): its dose times
#                                              # this from now on, that storm only (1: as usual)
#   deploy/pi/admin.sh asteroid <city | mayor id prefix> [3d|12h|90m] [rockets]  # an asteroid on its way to that city (docs/asteroid.md),
#                                              # there in so long (default 2d; a rocket takes half the time left), stopped by so many rockets
#                                              # (default: by how many cities can send one). None comes by itself
#   deploy/pi/admin.sh sinkhole <city name | player id prefix>   # a sinkhole in that city now; its mayor must be online
#   deploy/pi/admin.sh monster <city name | player id prefix>   # a monster loose in that city now; its mayor must be
#                                              # online (by themselves: set monsters on)
#   deploy/pi/admin.sh reset-at 2026-12-03T12:00:00-05:00 | none   # move (or cancel) the world reset countdown
#   deploy/pi/admin.sh notify-reset [--again]  # send "the new world is open" to everyone who signed up
#
# Announcements show as a banner to everyone online and to anyone connecting before they expire
# (players can dismiss them). Clients from before banners existed get the text as a toast.
# The world reset notification is never sent by itself: run notify-reset once the new world is up. It only
# reaches each player once (--again sends to everyone again). Sign-ups live in /opt/globalcity/data/notify.db.
# HOST=user@host overrides the target (default node05); PORT the server port (default 8787).
set -euo pipefail
HOST="${HOST:-node05}"; PORT="${PORT:-8787}"
TOKEN_FILE=/opt/globalcity/data/save/admin-token
cmd="${1:-status}"
call() { # $1 method, $2 path; JSON body (if any) on stdin
  ssh "$HOST" "TOKEN=\$(sudo cat $TOKEN_FILE) && curl -s -X $1 -H \"x-admin-token: \$TOKEN\" -H 'content-type: application/json' --data-binary @- http://127.0.0.1:$PORT$2"
  echo
}
case "$cmd" in
  announce)
    msg="${2:?usage: admin.sh announce \"message\" [minutes] [info|warn]}"; minutes="${3:-60}"; level="${4:-info}"
    python3 -c 'import json,sys; print(json.dumps({"msg": sys.argv[1], "minutes": float(sys.argv[2]), "level": sys.argv[3]}))' "$msg" "$minutes" "$level" | call POST /admin/announce ;;
  clear)  echo '{}' | call POST /admin/clear ;;
  status) echo '' | call GET /admin/status ;;
  grant)
    who="${2:?usage: admin.sh grant <mayor name | player id prefix> <amount>}"; amount="${3:?usage: admin.sh grant <mayor name | player id prefix> <amount>}"
    # an id prefix is 6+ hex digits; anything else is taken as the exact mayor name (case-insensitive)
    python3 -c 'import json,re,sys; w,a=sys.argv[1],int(sys.argv[2]); key="id" if re.fullmatch(r"[0-9a-f]{6,}", w) else "name"; print(json.dumps({key: w, "amount": a}))' "$who" "$amount" | call POST /admin/grant ;;
  science)
    who="${2:?usage: admin.sh science <mayor name | player id prefix> <amount>}"; amount="${3:?usage: admin.sh science <mayor name | player id prefix> <amount>}"
    python3 -c 'import json,re,sys; w,a=sys.argv[1],int(sys.argv[2]); print(json.dumps({"world": True, "amount": a} if w == "--world" else {"id" if re.fullmatch(r"[0-9a-f]{6,}", w) else "name": w, "amount": a}))' "$who" "$amount" | call POST /admin/science ;;
  build)
    usage="usage: admin.sh build <tool> <x> <y>"; tool="${2:?$usage}"; x="${3:?$usage}"; y="${4:?$usage}"
    python3 -c 'import json,sys; print(json.dumps({"tool": sys.argv[1], "x": int(sys.argv[2]), "y": int(sys.argv[3])}))' "$tool" "$x" "$y" | call POST /admin/build ;;
  signups) echo '' | call GET /admin/notify ;;
  mayors) echo '' | call GET /admin/mayors ;;
  settings) echo '' | call GET /admin/settings ;;
  set)
    name="${2:?usage: admin.sh set <setting> on|off}"; val="${3:?usage: admin.sh set <setting> on|off}"
    case "$val" in on|true) val=true ;; off|false) val=false ;; *) echo "value must be on or off"; exit 1 ;; esac
    python3 -c 'import json,sys; print(json.dumps({sys.argv[1]: sys.argv[2] == "true"}))' "$name" "$val" | call POST /admin/settings ;;
  reset-at)
    at="${2:?usage: admin.sh reset-at <ISO date with time zone, e.g. 2026-12-03T12:00:00-05:00> | none}"
    python3 -c 'import json,sys; print(json.dumps({"at": None if sys.argv[1] == "none" else sys.argv[1]}))' "$at" | call POST /admin/reset-at ;;
  flare)
    aim="${2:?usage: admin.sh flare earth|mars|none|<degrees> [half]}"; half="${3:-}"
    python3 -c 'import json,sys; a=sys.argv[1]; d={"aim": a if a in ("earth","mars","none") else float(a)}; d.update({"half": float(sys.argv[2])} if sys.argv[2] else {}); print(json.dumps(d))' "$aim" "$half" | call POST /admin/flare ;;
  storm)
    usage="usage: admin.sh storm earth|mars <times>"; world="${2:?$usage}"; by="${3:?$usage}"
    python3 -c 'import json,sys; print(json.dumps({"world": sys.argv[1], "by": float(sys.argv[2])}))' "$world" "$by" | call POST /admin/storm ;;
  asteroid)
    who="${2:?usage: admin.sh asteroid <city | mayor id prefix> [3d|12h|90m] [rockets]}"
    python3 -c 'import json,re,sys
w,t,n=(sys.argv[1:]+["",""])[:3]
d={"id" if re.fullmatch(r"[0-9a-f]{6,}", w) else "city": w}
if t:
    m=re.fullmatch(r"([0-9.]+)([dhm])", t) or sys.exit("warning time: 3d, 12h or 90m")
    d["minutes"]=float(m[1])*{"d":1440,"h":60,"m":1}[m[2]]
if n: d["need"]=int(n)
print(json.dumps(d))' "$who" "${3:-}" "${4:-}" | call POST /admin/asteroid ;;
  sinkhole)
    who="${2:?usage: admin.sh sinkhole <city name | player id prefix>}"
    python3 -c 'import json,re,sys; w=sys.argv[1]; print(json.dumps({"id" if re.fullmatch(r"[0-9a-f]{6,}", w) else "city": w}))' "$who" | call POST /admin/sinkhole ;;
  monster)
    who="${2:?usage: admin.sh monster <city name | player id prefix>}"
    python3 -c 'import json,re,sys; w=sys.argv[1]; print(json.dumps({"id" if re.fullmatch(r"[0-9a-f]{6,}", w) else "city": w}))' "$who" | call POST /admin/monster ;;
  notify-reset)
    again=false; [ "${2:-}" = "--again" ] && again=true
    echo "{\"again\": $again}" | call POST /admin/notify-reset ;;
  *) echo "unknown command: $cmd (announce | clear | status | grant | science | build | signups | mayors | settings | set | flare | storm | asteroid | sinkhole | monster | reset-at | notify-reset)"; exit 1 ;;
esac
