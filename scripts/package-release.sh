#!/usr/bin/env bash
# Runs on GitHub (or locally) after `pnpm build`. Assembles the folder that
# is uploaded to the VPS, so the server never installs packages or builds:
#
#   server.js, .next/, node_modules/   Next.js standalone output (traced deps only)
#   public/, .next/static/             static files (standalone leaves them out)
#   prisma/migrations/                 applied by scripts/migrate.mjs
#   ops/seed.mjs                       the seed script bundled into one file
#   ops/seed-demo.mjs                  optional demo data (deploy.sh demo), bundled the same way
#   scripts/, ecosystem.config.cjs     deploy, backup, migrate, pm2 config
#   BUILD_INFO                         Node version the native modules were built for
#
#   bash scripts/package-release.sh [out-dir]    (default: release/)
set -Eeuo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
OUT="${1:-release}"
[[ -f .next/standalone/server.js ]] || { echo "Run pnpm build first (needs output: \"standalone\")." >&2; exit 1; }

rm -rf "$OUT"
mkdir -p "$OUT"
cp -a .next/standalone/. "$OUT/"
rm -f "$OUT"/.env* # never ship a local .env; the server links its own
cp -a .next/static "$OUT/.next/static"
cp -a public "$OUT/public"
mkdir -p "$OUT/prisma"
cp -a prisma/migrations "$OUT/prisma/migrations"
cp -a scripts ecosystem.config.cjs "$OUT/"

# The generated Prisma client uses import.meta, so bundle as ESM and give the
# external native module a `require`.
pnpm exec esbuild prisma/seed.ts --bundle --platform=node --format=esm --target=node20 \
  --external:better-sqlite3 --log-level=warning \
  --banner:js="import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" \
  --outfile="$OUT/ops/seed.mjs"
# The demo goes through the app's services, which import "server-only";
# the react-server condition resolves that to an empty module.
pnpm exec esbuild prisma/seed-demo.ts --bundle --platform=node --format=esm --target=node20 \
  --conditions=react-server --external:better-sqlite3 --log-level=warning \
  --banner:js="import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" \
  --outfile="$OUT/ops/seed-demo.mjs"

# better-sqlite3 only loads under the Node major version it was built for.
node -e 'console.log(`NODE_VERSION=${process.version}\nNODE_MODULES_ABI=${process.versions.modules}\nCOMMIT=${process.argv[1]}\nBUILT_AT=${new Date().toISOString()}`)' \
  "$(git rev-parse --short HEAD 2>/dev/null || echo unknown)" > "$OUT/BUILD_INFO"

echo "Release assembled in $OUT ($(du -sh "$OUT" | cut -f1))"
