import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { contentTypeFor, readFile } from "@/lib/storage";

/** The signed-in user's business logo (used by the sidebar and print pages). */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const business = await db.business.findUnique({ where: { id: user.businessId }, select: { logoPath: true } });
  if (!business?.logoPath) return new Response("Not found", { status: 404 });
  const bytes = await readFile(business.logoPath);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": contentTypeFor(business.logoPath), "Cache-Control": "private, max-age=300" },
  });
}
