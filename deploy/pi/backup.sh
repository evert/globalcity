#!/usr/bin/env bash
# Tars data/save (edited chunks + players/claims) and keeps the last 14 archives; copies notify.db (world reset
# notification sign-ups and the push key they need) alongside.
#
# The server keeps running, and its SQLite databases (history.db, in WAL mode, the Moon's, notify.db) can be mid-write:
# copying their files could tear them. Each is snapshotted with SQLite's VACUUM INTO instead (node:sqlite, the Node the
# server runs on: no sqlite3 package needed), as the server's user, so any -wal/-shm file SQLite makes on opening one
# belongs to the server. The archive has the snapshots in place of the live files.
set -euo pipefail
DATA=/opt/globalcity/data
SRC=$DATA/save
DST=/var/backups/globalcity
RUN_AS=globalcity
mkdir -p "$DST"
[ -d "$SRC" ] || exit 0

# beside the archives (not /tmp, which may be in memory); the server's user writes the snapshots there
STAGE=$(mktemp -d "$DST/.stage.XXXXXX")
trap 'rm -rf "$STAGE"' EXIT
chown "$RUN_AS" "$STAGE"

# snapshot <database> <copy>: a consistent copy of a live SQLite database
snapshot() {
  runuser -u "$RUN_AS" -- node --no-warnings -e '
    const { DatabaseSync } = require("node:sqlite");
    const [src, dst] = process.argv.slice(1);
    const db = new DatabaseSync(src, { readOnly: true });
    db.prepare("VACUUM INTO ?").run(dst);
    db.close();
  ' "$1" "$2"
}

# the save's databases, at their paths under $STAGE
while IFS= read -r -d '' db; do
  rel=${db#"$DATA"/}
  runuser -u "$RUN_AS" -- mkdir -p "$STAGE/$(dirname "$rel")"
  snapshot "$db" "$STAGE/$rel"
done < <(find "$SRC" -name '*.db' -type f -print0)

# the save without its live databases, then the snapshots appended (they unpack into the same save/)
# (tar exits 1 when a file changed while it was read: chunks are rewritten as the game runs; the archive is fine)
tar -cf "$STAGE/save.tar" --exclude='*.db' --exclude='*.db-wal' --exclude='*.db-shm' --exclude='*.db-journal' --exclude='*.tmp' \
  -C "$DATA" "$(basename "$SRC")" || [ $? -eq 1 ]
if [ -d "$STAGE/save" ]; then tar -rf "$STAGE/save.tar" -C "$STAGE" save; fi
gzip -c "$STAGE/save.tar" >"$STAGE/save.tar.gz"
mv "$STAGE/save.tar.gz" "$DST/save-$(date +%Y%m%d-%H%M%S).tar.gz"
ls -1t "$DST"/save-*.tar.gz | tail -n +15 | xargs -r rm -f

if [ -f "$DATA/notify.db" ]; then
  snapshot "$DATA/notify.db" "$STAGE/notify.db"
  mv "$STAGE/notify.db" "$DST/notify.db"
fi
exit 0
