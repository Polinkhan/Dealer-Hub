// Applies pending Prisma migrations to a SQLite file without the Prisma CLI.
// The server only receives the prebuilt app (see docs/DEPLOY.md), and the
// Prisma CLI with its engines is ~150 MB. This writes the same
// `_prisma_migrations` rows (id, SHA-256 checksum, ms timestamps) as
// `prisma migrate deploy`, so the Prisma CLI still understands the database.
//
//   node scripts/migrate.mjs <db-file> <migrations-dir>
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const [dbFile, migrationsDir] = process.argv.slice(2);
if (!dbFile || !migrationsDir) {
  console.error("usage: node scripts/migrate.mjs <db-file> <migrations-dir>");
  process.exit(2);
}

const db = new Database(dbFile);
db.exec(`CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
    "id"                    TEXT PRIMARY KEY NOT NULL,
    "checksum"              TEXT NOT NULL,
    "finished_at"           DATETIME,
    "migration_name"        TEXT NOT NULL,
    "logs"                  TEXT,
    "rolled_back_at"        DATETIME,
    "started_at"            DATETIME NOT NULL DEFAULT current_timestamp,
    "applied_steps_count"   INTEGER UNSIGNED NOT NULL DEFAULT 0
)`);

const rows = db.prepare(`SELECT migration_name, checksum, finished_at, rolled_back_at FROM "_prisma_migrations"`).all();

const failed = rows.find((r) => r.finished_at === null && r.rolled_back_at === null);
if (failed) {
  console.error(
    `Migration ${failed.migration_name} failed on an earlier deploy and was not finished.\n` +
      "Restore the pre-deploy backup (docs/DEPLOY.md, Backups), fix the migration, then deploy again.",
  );
  process.exit(1);
}

const applied = new Map(rows.filter((r) => r.finished_at !== null && r.rolled_back_at === null).map((r) => [r.migration_name, r.checksum]));

const names = fs
  .readdirSync(migrationsDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && fs.existsSync(path.join(migrationsDir, d.name, "migration.sql")))
  .map((d) => d.name)
  .sort();

let count = 0;
for (const name of names) {
  const sql = fs.readFileSync(path.join(migrationsDir, name, "migration.sql"), "utf8");
  const checksum = createHash("sha256").update(sql).digest("hex");

  if (applied.has(name)) {
    if (applied.get(name) !== checksum) console.warn(`Warning: ${name} was edited after it was applied (checksum differs).`);
    continue;
  }

  const id = randomUUID();
  db.prepare(`INSERT INTO "_prisma_migrations" (id, checksum, migration_name, started_at, applied_steps_count) VALUES (?, ?, ?, ?, 0)`).run(
    id,
    checksum,
    name,
    Date.now(),
  );
  try {
    // Not wrapped in a transaction, like Prisma: table-rebuild migrations use
    // `PRAGMA foreign_keys=OFF`, which SQLite ignores inside a transaction.
    db.exec(sql);
  } catch (error) {
    db.prepare(`UPDATE "_prisma_migrations" SET logs = ? WHERE id = ?`).run(String(error?.stack ?? error), id);
    console.error(`Migration ${name} failed: ${error?.message ?? error}`);
    process.exit(1);
  }
  db.prepare(`UPDATE "_prisma_migrations" SET finished_at = ?, applied_steps_count = 1 WHERE id = ?`).run(Date.now(), id);
  console.log(`Applied ${name}`);
  count++;
}

db.close();
console.log(count ? `${count} migration(s) applied.` : "No pending migrations.");
