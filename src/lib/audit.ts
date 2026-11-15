import type { Db } from "./db";
import type { Ctx } from "./context";

export type AuditAction = "CREATE" | "UPDATE" | "CANCEL" | "LOGIN" | "OVERRIDE" | "STATUS";

/** Record who did what. Call inside the same transaction as the change. */
export async function audit(
  tx: Db,
  ctx: Ctx,
  action: AuditAction,
  entity: string,
  entityId: string,
  summary?: string,
): Promise<void> {
  await tx.auditLog.create({
    data: { businessId: ctx.businessId, userId: ctx.userId, action, entity, entityId, summary },
  });
}
