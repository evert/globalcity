#!/usr/bin/env bash
# Deploy the committed code (HEAD, not the working tree) to the Pi and rebuild. The running server is NOT
# restarted unless --restart is given: a restart drops every connected player for a few seconds.
# --worlds also copies the generated worlds (data/world-*, never data/save*) to the Pi's data/ and checks them;
# --worlds=16384x8192,moon picks which. A new world is only read by the server at its next start.
# Usage: deploy/pi/push.sh [user@host] [--restart] [--worlds[=tag,...]]   (default host: node05)
set -euo pipefail
TARGET=node05; RESTART=0; WORLDS=
for a in "$@"; do
  case "$a" in
    --restart) RESTART=1 ;;
    --worlds) WORLDS='*' ;;
    --worlds=*) WORLDS="${a#--worlds=}" ;;
    -*) echo "Unknown option $a" >&2; exit 1 ;;
    *) TARGET="$a" ;;
  esac
done
HERE="$(cd "$(dirname "$0")/../.." && pwd)"
# Production runs main. The `next` branch is the post-reset world (different size and terrain): syncing it
# would boot prod on the wrong map, so only main may be pushed.
BRANCH="$(git -C "$HERE" branch --show-current)"
if [ "$BRANCH" != main ]; then echo "Refusing to deploy branch '$BRANCH': only main goes to production." >&2; exit 1; fi
# Only committed files ship; refuse rather than leave edits behind silently.
if [ -n "$(git -C "$HERE" status --porcelain --untracked-files=no)" ]; then
  echo "Refusing to deploy: uncommitted changes to tracked files (commit or stash them first)." >&2
  git -C "$HERE" status --short --untracked-files=no >&2; exit 1
fi

# The worlds to send, checked before anything is touched.
WORLD_DIRS=()
if [ -n "$WORLDS" ]; then
  if [ "$WORLDS" = '*' ]; then
    # every generated world; names with a dot are local copies (world-16384x8192.before-x), not worlds
    for d in "$HERE"/data/world-*/; do d="$(basename "$d")"; [[ "$d" == *.* ]] || WORLD_DIRS+=("$d"); done
  else
    IFS=, read -ra tags <<<"$WORLDS"; for t in "${tags[@]}"; do WORLD_DIRS+=("world-$t"); done
  fi
  [ ${#WORLD_DIRS[@]} -gt 0 ] || { echo "No data/world-* to send." >&2; exit 1; }
  for d in "${WORLD_DIRS[@]}"; do
    [ -f "$HERE/data/$d/base.bin" ] || { echo "data/$d has no base.bin: not a generated world." >&2; exit 1; }
  done
fi

# Texts nobody signed off yet (copy/approved.json): a warning only, it never stops a deploy.
(cd "$HERE" && npm run -s copy -- --count) || echo "Could not count the texts that need a pass." >&2

STAGE="$(mktemp -d)"; trap 'rm -rf "$STAGE"' EXIT
chmod 755 "$STAGE" # rsync -a gives /opt/globalcity this mode
git -C "$HERE" archive --format=tar HEAD | tar -x -C "$STAGE"
# Hand the code (not data/: the running server saves there every 10 s) to the ssh user for the rsync.
ssh "$TARGET" 'sudo mkdir -p /opt/globalcity && sudo chown "$USER" /opt/globalcity && for d in /opt/globalcity/* /opt/globalcity/.[!.]*; do [ -e "$d" ] && [ "$(basename "$d")" != data ] && sudo chown -R "$USER" "$d"; done; true'
# --checksum: the archive's files all carry the commit's time, so size+time can't tell what changed. The excludes
# also keep --delete off the Pi's own node_modules, build output, data and settings (.env: never sent, never deleted).
rsync -az --checksum --delete \
  --exclude node_modules --exclude dist --exclude /data/ --exclude /.git/ \
  --include .env.example --exclude .env --exclude '.env.*' \
  "$STAGE/" "$TARGET:/opt/globalcity/"

if [ ${#WORLD_DIRS[@]} -gt 0 ]; then
  echo "Sending worlds: ${WORLD_DIRS[*]}"
  ssh "$TARGET" 'sudo mkdir -p /opt/globalcity/data'
  # data/ belongs to the server's user, hence sudo rsync; --delay-updates swaps a world's files in together.
  for d in "${WORLD_DIRS[@]}"; do
    rsync -a --checksum --delay-updates --info=progress2 --rsync-path='sudo rsync' \
      "$HERE/data/$d/" "$TARGET:/opt/globalcity/data/$d/"
  done
  echo "Verifying checksums on $TARGET"
  (cd "$HERE/data" && find "${WORLD_DIRS[@]}" -type f -print0 | sort -z | xargs -0 sha256sum) |
    ssh "$TARGET" 'cd /opt/globalcity/data && sudo sha256sum --check --quiet' ||
    { echo "World checksums differ on $TARGET: run again." >&2; exit 1; }
  echo "Worlds match."
fi

ssh "$TARGET" "set -e
  if id -u globalcity >/dev/null 2>&1; then sudo chown -R globalcity:globalcity /opt/globalcity; fi
  if systemctl is-enabled globalcity >/dev/null 2>&1; then
    cd /opt/globalcity
    sudo -u globalcity npm ci --no-audit --no-fund
    sudo -u globalcity npm run build
    if [ $RESTART = 1 ]; then
      sudo systemctl restart globalcity; echo 'restarted, waiting for it to listen (it fetches the weather first):'
      # (up to 90 s: a start takes about 20)
      for i in \$(seq 90); do curl -sf http://127.0.0.1:8787/health && break; sleep 1; done; echo
    else
      echo 'Synced and built. Server NOT restarted (client changes are live on next page load; server'
      echo 'changes need: deploy/pi/push.sh node05 --restart).'
      curl -s http://127.0.0.1:8787/health; echo
    fi
  else
    echo 'Code synced. Now run on the Pi:  bash /opt/globalcity/deploy/pi/setup.sh'
  fi"
