"use server";

import { z } from "zod";
import { createAction } from "@/lib/safe-action";
import { incentiveSchema, targetSchema } from "./schema";
import * as service from "./service";

export const saveTarget = createAction({
  permission: "incentive.manage",
  schema: targetSchema,
  handler: (input, ctx) => service.saveTarget(ctx, input),
});

export const deleteTarget = createAction({
  permission: "incentive.manage",
  schema: z.object({ id: z.string() }),
  handler: (input, ctx) => service.deleteTarget(ctx, input.id),
});

export const createIncentive = createAction({
  permission: "incentive.manage",
  schema: incentiveSchema,
  handler: (input, ctx) => service.createIncentive(ctx, input),
});

export const cancelIncentive = createAction({
  permission: "incentive.manage",
  schema: z.object({ id: z.string() }),
  handler: (input, ctx) => service.cancelIncentive(ctx, input.id),
});
