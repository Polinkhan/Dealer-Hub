#!/usr/bin/env bash
# Consistent, gzipped snapshot of the SQLite database. Safe while the app is
# running (uses VACUUM INTO, like the in-app backup). Keeps the newest
# $KEEP_BACKUPS files (default 30) in the backup folder.
#
#   bash scripts/backup-db.sh <db-file> <backup-dir> [label]
set -Eeuo pipefail

DB_FILE="${1:?usage: backup-db.sh <db-file> <backup-dir> [label]}"
OUT_DIR="${2:?usage: backup-db.sh <db-file> <backup-dir> [label]}"
LABEL="${3:-manual}"
KEEP="${KEEP_BACKUPS:-30}"

[[ -f "$DB_FILE" ]] || { echo "No database at $DB_FILE" >&2; exit 1; }

# Run from the release root so `require("better-sqlite3")` resolves.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
mkdir -p "$OUT_DIR"
DEST="$OUT_DIR/$(date +%Y%m%d-%H%M%S)-$LABEL.db"

node - "$DB_FILE" "$DEST" <<'JS'
const Database = require("better-sqlite3");
const [src, dest] = process.argv.slice(2);
const db = new Database(src, { fileMustExist: true });
db.exec(`VACUUM INTO '${dest.replaceAll("'", "''")}'`);
db.close();
JS

gzip -f "$DEST"
echo "Backup written: $DEST.gz"

# Retention: newest first, delete the rest.
ls -1t "$OUT_DIR"/*.db.gz 2>/dev/null | tail -n +"$((KEEP + 1))" | xargs -r rm -f --
