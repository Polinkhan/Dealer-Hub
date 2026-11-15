#!/usr/bin/env bash
# Runs ON THE SERVER. See docs/DEPLOY.md.
#
#   deploy.sh deploy   <app-dir> <release-id>   back up, migrate, switch, restart
#   deploy.sh rollback <app-dir> [release-id]   switch back to the previous (or given) release
#   deploy.sh seed     <app-dir>                create the business and default logins (once)
#   deploy.sh demo     <app-dir>                add demo data for previewing (backs up first; skips if there are sales)
#
# The release arrives prebuilt from GitHub Actions (scripts/package-release.sh),
# so nothing is installed or compiled here: a 1 GB VPS is enough.
#
# Layout under <app-dir>:
#   releases/<id>/     one folder per deploy
#   current            symlink to the live release (pm2 runs from here)
#   shared/.env        DATABASE_URL, SESSION_SECRET, STORAGE_DIR (symlinked into each release)
#   shared/deploy.env  APP_NAME, PORT, KEEP_RELEASES, KEEP_BACKUPS, NODE_VERSION (all optional)
#   shared/data/       the SQLite database
#   shared/storage/    uploaded logo
#   shared/backups/    database snapshots
set -Eeuo pipefail

COMMAND="${1:-}"
APP_DIR="${2:-}"
RELEASE_ID="${3:-}"
[[ "$COMMAND" =~ ^(deploy|rollback|seed|demo)$ && -n "$APP_DIR" ]] || {
  echo "usage: deploy.sh deploy <app-dir> <release-id> | rollback <app-dir> [release-id] | seed <app-dir> | demo <app-dir>" >&2
  exit 2
}
APP_DIR="$(cd "$APP_DIR" && pwd -P)"
SHARED="$APP_DIR/shared"
CURRENT="$APP_DIR/current"
RELEASES="$APP_DIR/releases"

log() { printf '\n==> %s\n' "$*"; }
fail() { printf '\nDeploy failed: %s\n' "$*" >&2; exit 1; }

# --- settings -------------------------------------------------------------
APP_NAME="dealer-hub"
PORT="3010"
KEEP_RELEASES="5"
KEEP_BACKUPS="30"
NODE_VERSION=""
# shellcheck disable=SC1091
[[ -f "$SHARED/deploy.env" ]] && source "$SHARED/deploy.env"
[[ -f "$SHARED/.env" ]] || fail "$SHARED/.env is missing (see docs/DEPLOY.md, step 3)"

# Read one variable from shared/.env without exporting the secrets into
# this shell (pm2 would otherwise copy them into its dump file).
env_get() { (set -a; source "$SHARED/.env"; printf '%s' "${!1:-}"); }

# --- toolchain ------------------------------------------------------------
# nvm is not loaded in non-interactive SSH sessions, and does not work under `set -u`.
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
if [[ -s "$NVM_DIR/nvm.sh" ]]; then
  set +u
  # shellcheck disable=SC1091
  source "$NVM_DIR/nvm.sh"
  if [[ -n "$NODE_VERSION" ]]; then nvm use --silent "$NODE_VERSION" >/dev/null || fail "nvm has no Node $NODE_VERSION (run: nvm install $NODE_VERSION)"; fi
  set -u
fi
command -v node >/dev/null || fail "node is not on PATH"
command -v pm2 >/dev/null || fail "pm2 is not on PATH"

export APP_DIR APP_NAME PORT KEEP_BACKUPS
NODE_BIN="$(command -v node)"
export NODE_BIN

# --- helpers --------------------------------------------------------------
# The release's native modules (better-sqlite3) only load under the Node
# major version they were built with on GitHub.
check_node() { # $1 = release dir
  local want have built
  want="$(sed -n 's/^NODE_MODULES_ABI=//p' "$1/BUILD_INFO" 2>/dev/null)"
  built="$(sed -n 's/^NODE_VERSION=//p' "$1/BUILD_INFO" 2>/dev/null)"
  have="$(node -p process.versions.modules)"
  [[ -n "$want" ]] || fail "$1/BUILD_INFO is missing; this release was not made by scripts/package-release.sh"
  [[ "$want" == "$have" ]] || fail "this release was built with Node $built but the server runs $(node -v).
  Use the same major version on both: set NODE_VERSION in shared/deploy.env (nvm), or the
  GitHub variable NODE_VERSION in the workflow."
}

activate() { # point `current` at $1 atomically
  ln -sfn "$1" "$APP_DIR/.current.tmp"
  mv -Tf "$APP_DIR/.current.tmp" "$CURRENT"
}

restart_app() {
  if pm2 describe "$APP_NAME" >/dev/null 2>&1; then
    pm2 reload "$CURRENT/ecosystem.config.cjs" --update-env
  else
    pm2 start "$CURRENT/ecosystem.config.cjs"
  fi
  # pm2 can keep running from the old folder after a reload. If so, start fresh.
  local pid
  pid="$(pm2 pid "$APP_NAME" | tail -n 1)"
  if [[ -z "$pid" || "$pid" == "0" || "$(readlink -f "/proc/$pid/cwd")" != "$(readlink -f "$CURRENT")" ]]; then
    pm2 delete "$APP_NAME" >/dev/null 2>&1 || true
    pm2 start "$CURRENT/ecosystem.config.cjs"
  fi
}

healthy() {
  local i
  for i in $(seq 1 40); do
    if curl -fs -o /dev/null --max-time 5 "http://127.0.0.1:$PORT/login"; then return 0; fi
    sleep 1
  done
  return 1
}

# --- seed -----------------------------------------------------------------
if [[ "$COMMAND" == "seed" ]]; then
  [[ -f "$CURRENT/ops/seed.mjs" ]] || fail "no live release yet; deploy first"
  check_node "$CURRENT"
  cd "$CURRENT"
  node ops/seed.mjs
  exit 0
fi

# --- demo -----------------------------------------------------------------
if [[ "$COMMAND" == "demo" ]]; then
  [[ -f "$CURRENT/ops/seed-demo.mjs" ]] || fail "the live release has no ops/seed-demo.mjs; deploy a newer release first"
  check_node "$CURRENT"
  DB_FILE="$(env_get DATABASE_URL)"; DB_FILE="${DB_FILE#file:}"
  cd "$CURRENT"
  log "Backing up the database before adding demo data"
  bash scripts/backup-db.sh "$DB_FILE" "$SHARED/backups" "pre-demo"
  node ops/seed-demo.mjs
  exit 0
fi

# --- rollback -------------------------------------------------------------
if [[ "$COMMAND" == "rollback" ]]; then
  live="$(readlink -f "$CURRENT" 2>/dev/null || true)"
  if [[ -n "$RELEASE_ID" ]]; then
    target="$RELEASES/$RELEASE_ID"
  else
    # Newest complete release older than the live one.
    target=""
    for dir in $(ls -1d "$RELEASES"/*/ 2>/dev/null | sort -r); do
      dir="${dir%/}"
      [[ "$dir" < "$live" && -f "$dir/server.js" ]] && { target="$dir"; break; }
    done
  fi
  [[ -n "$target" && -f "$target/server.js" ]] || fail "no release to roll back to"
  check_node "$target"
  log "Rolling back to $(basename "$target")"
  echo "Note: database migrations are not undone. Restore a backup from $SHARED/backups if a migration must be reverted."
  activate "$target"
  restart_app
  healthy || fail "the app did not answer on port $PORT after rollback; check: pm2 logs $APP_NAME"
  pm2 save >/dev/null
  log "Live: $(basename "$target")"
  exit 0
fi

# --- deploy ---------------------------------------------------------------
[[ -n "$RELEASE_ID" ]] || fail "release id is required"
RELEASE="$RELEASES/$RELEASE_ID"
[[ -f "$RELEASE/server.js" ]] || fail "$RELEASE is not a complete release (the workflow uploads it first)"

DATABASE_URL="$(env_get DATABASE_URL)"
STORAGE_DIR="$(env_get STORAGE_DIR)"
DB_FILE="${DATABASE_URL#file:}"
[[ "$DB_FILE" == /* ]] || fail "DATABASE_URL in shared/.env must be an absolute path, e.g. file:$SHARED/data/prod.db"
[[ "$STORAGE_DIR" == /* ]] || fail "STORAGE_DIR in shared/.env must be an absolute path, e.g. $SHARED/storage"
[[ -n "$(env_get SESSION_SECRET)" ]] || fail "SESSION_SECRET is empty in shared/.env"
mkdir -p "$(dirname "$DB_FILE")" "$STORAGE_DIR" "$SHARED/backups"

cd "$RELEASE"
log "Release $RELEASE_ID ($(sed -n 's/^COMMIT=//p' BUILD_INFO)), Node $(node -v)"
check_node "$RELEASE"
ln -sfn "$SHARED/.env" .env

if [[ -f "$DB_FILE" ]]; then
  log "Backing up the database"
  bash scripts/backup-db.sh "$DB_FILE" "$SHARED/backups" "pre-deploy-$RELEASE_ID"
fi

log "Applying database migrations"
node scripts/migrate.mjs "$DB_FILE" prisma/migrations

PREVIOUS="$(readlink -f "$CURRENT" 2>/dev/null || true)"
log "Switching to the new release and restarting $APP_NAME"
activate "$RELEASE"
restart_app

if ! healthy; then
  pm2 logs "$APP_NAME" --lines 40 --nostream || true
  if [[ -n "$PREVIOUS" && -d "$PREVIOUS" && "$PREVIOUS" != "$RELEASE" ]]; then
    log "New release did not answer; rolling back to $(basename "$PREVIOUS")"
    activate "$PREVIOUS"
    restart_app
  fi
  fail "the new release did not answer on http://127.0.0.1:$PORT/login"
fi
pm2 save >/dev/null

log "Removing old releases (keeping $KEEP_RELEASES)"
live="$(readlink -f "$CURRENT")"
ls -1d "$RELEASES"/*/ | sed 's:/$::' | sort -r | tail -n +"$((KEEP_RELEASES + 1))" | while read -r dir; do
  [[ "$dir" == "$live" ]] || rm -rf -- "$dir"
done

log "Deployed $RELEASE_ID"
