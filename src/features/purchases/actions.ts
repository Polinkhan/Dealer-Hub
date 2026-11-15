"use server";

import { z } from "zod";
import { createAction } from "@/lib/safe-action";
import * as returns from "./returns";
import { purchaseReturnSchema, purchaseSchema } from "./schema";
import * as service from "./service";

export const createPurchase = createAction({
  permission: "purchase.manage",
  schema: purchaseSchema,
  handler: (input, ctx) => service.createPurchase(ctx, input),
});

export const updatePurchase = createAction({
  permission: "purchase.manage",
  schema: purchaseSchema.extend({ id: z.string() }),
  handler: (input, ctx) => service.updatePurchase(ctx, input),
});

export const cancelPurchase = createAction({
  permission: "purchase.manage",
  schema: z.object({ id: z.string() }),
  handler: (input, ctx) => service.cancelPurchase(ctx, input.id),
});

export const createPurchaseReturn = createAction({
  permission: "purchase.manage",
  schema: purchaseReturnSchema,
  handler: (input, ctx) => returns.createPurchaseReturn(ctx, input),
});

export const cancelPurchaseReturn = createAction({
  permission: "purchase.manage",
  schema: z.object({ id: z.string() }),
  handler: (input, ctx) => returns.cancelPurchaseReturn(ctx, input.id),
});
