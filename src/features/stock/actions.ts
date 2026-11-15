"use server";

import { z } from "zod";
import { createAction } from "@/lib/safe-action";
import { stockAdjustmentSchema, stockTransferSchema } from "./schema";
import * as service from "./service";

export const createStockTransfer = createAction({
  permission: "stock.transfer",
  schema: stockTransferSchema,
  handler: (input, ctx) => service.createStockTransfer(ctx, input),
});

export const cancelStockTransfer = createAction({
  permission: "stock.transfer",
  schema: z.object({ id: z.string() }),
  handler: (input, ctx) => service.cancelStockTransfer(ctx, input.id),
});

export const createStockAdjustment = createAction({
  permission: "stock.adjust",
  schema: stockAdjustmentSchema,
  handler: (input, ctx) => service.createStockAdjustment(ctx, input),
});

export const cancelStockAdjustment = createAction({
  permission: "stock.adjust",
  schema: z.object({ id: z.string() }),
  handler: (input, ctx) => service.cancelStockAdjustment(ctx, input.id),
});
