"use server";

import { z } from "zod";
import { createAction } from "@/lib/safe-action";
import * as returns from "./returns";
import { directDeliverySchema, saleReturnSchema, saleSchema } from "./schema";
import * as service from "./service";

export const createSale = createAction({
  permission: "sale.create",
  schema: saleSchema,
  handler: (input, ctx) => service.createSale(ctx, input),
});

/** Staff may reach this; the service enforces the own-memo, same-day rule. */
export const updateSale = createAction({
  permission: "sale.create",
  schema: saleSchema.extend({ id: z.string() }),
  handler: (input, ctx) => service.updateSale(ctx, input),
});

export const cancelSale = createAction({
  permission: "sale.cancel",
  schema: z.object({ id: z.string() }),
  handler: (input, ctx) => service.cancelSale(ctx, input.id),
});

export const createDirectDelivery = createAction({
  permission: "purchase.manage",
  schema: directDeliverySchema,
  handler: (input, ctx) => service.createDirectDelivery(ctx, input),
});

export const createSaleReturn = createAction({
  permission: "return.manage",
  schema: saleReturnSchema,
  handler: (input, ctx) => returns.createSaleReturn(ctx, input),
});

export const cancelSaleReturn = createAction({
  permission: "return.manage",
  schema: z.object({ id: z.string() }),
  handler: (input, ctx) => returns.cancelSaleReturn(ctx, input.id),
});
