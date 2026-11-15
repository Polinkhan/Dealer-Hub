import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { getCurrentUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { todayInput } from "@/lib/dates";
import { can } from "@/lib/permissions";

/**
 * Owner-only download of the whole SQLite database. VACUUM INTO writes a
 * consistent snapshot even while the app is in use. Restore by replacing
 * prisma/dev.db (or the file DATABASE_URL points at) while the app is stopped.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "backup.download")) return new Response("Forbidden", { status: 403 });

  const file = path.join(os.tmpdir(), `dealer-hub-backup-${Date.now()}.db`);
  try {
    await db.$executeRawUnsafe(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
    const bytes = await fs.readFile(file);
    await audit(db, { userId: user.id, businessId: user.businessId, role: user.role }, "STATUS", "Backup", user.businessId, "database downloaded");
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/vnd.sqlite3",
        "Content-Disposition": `attachment; filename="dealer-hub-${todayInput()}.db"`,
        "Cache-Control": "no-store",
      },
    });
  } finally {
    await fs.rm(file, { force: true });
  }
}
