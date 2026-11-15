import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/**
 * Create a fresh SQLite test database from the migrations once per run.
 * Every test file points DATABASE_URL at it (see tests/helpers.ts).
 */
export default function setup() {
  const root = path.resolve(__dirname, "..");
  const file = path.join(root, "prisma", "test.db");
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    fs.rmSync(file + suffix, { force: true });
  }
  execSync("npx prisma migrate deploy", {
    cwd: root,
    stdio: "ignore",
    env: { ...process.env, DATABASE_URL: "file:./prisma/test.db" },
  });
  process.env.DATABASE_URL = "file:./prisma/test.db";
}
