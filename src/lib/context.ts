import type { Role } from "@/generated/prisma/enums";

/**
 * Request context passed as the first argument to every service function.
 * It only ever comes from `requireSession()`; client input never supplies
 * a businessId. Filtering every query by `ctx.businessId` is the SaaS seam.
 */
export interface Ctx {
  businessId: string;
  userId: string;
  role: Role;
}
