import "server-only";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";

/** Active staff for salesman pickers. */
export async function employeeOptions(ctx: Ctx) {
  return db.employee.findMany({
    where: { businessId: ctx.businessId, isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, nameBn: true, userId: true },
  });
}
export type EmployeeOption = Awaited<ReturnType<typeof employeeOptions>>[number];
