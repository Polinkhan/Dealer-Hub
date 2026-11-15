"use server";

import { z } from "zod";
import { createAction } from "@/lib/safe-action";
import { advanceSchema, employeeSchema, salarySchema } from "./schema";
import * as service from "./service";

export const saveEmployee = createAction({
  permission: "staff.manage",
  schema: employeeSchema,
  handler: (input, ctx) => service.saveEmployee(ctx, input),
});

export const giveAdvance = createAction({
  permission: "salary.manage",
  schema: advanceSchema,
  handler: (input, ctx) => service.giveAdvance(ctx, input),
});

export const cancelAdvance = createAction({
  permission: "salary.manage",
  schema: z.object({ id: z.string() }),
  handler: (input, ctx) => service.cancelAdvance(ctx, input.id),
});

export const paySalary = createAction({
  permission: "salary.manage",
  schema: salarySchema,
  handler: (input, ctx) => service.paySalary(ctx, input),
});

export const cancelSalary = createAction({
  permission: "salary.manage",
  schema: z.object({ id: z.string() }),
  handler: (input, ctx) => service.cancelSalary(ctx, input.id),
});
