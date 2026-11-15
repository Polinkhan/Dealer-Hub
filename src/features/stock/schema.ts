import { z } from "zod";
import { zDate, zMoney, zOptionalText, zQty, zQtySigned } from "@/lib/zod";

export const stockTransferSchema = z.object({
  date: zDate,
  fromWarehouseId: z.string().min(1, { error: "v.required" }),
  toWarehouseId: z.string().min(1, { error: "v.required" }),
  items: z.array(z.object({ productId: z.string().min(1, { error: "v.required" }), qty: zQty })).min(1, { error: "v.required" }),
  note: zOptionalText(300),
});
export type StockTransferInput = z.infer<typeof stockTransferSchema>;

/**
 * - OPENING: stock you already had when you started, at a cost per unit.
 * - DAMAGE: broken/expired goods written off (enter positive quantities).
 * - ADJUSTMENT: count corrections, + or −.
 */
export const stockAdjustmentSchema = z.object({
  date: zDate,
  warehouseId: z.string().min(1, { error: "v.required" }),
  type: z.enum(["OPENING", "DAMAGE", "ADJUSTMENT"]),
  reason: zOptionalText(300),
  items: z
    .array(z.object({ productId: z.string().min(1, { error: "v.required" }), qty: zQtySigned, unitCost: zMoney }))
    .min(1, { error: "v.required" }),
});
export type StockAdjustmentInput = z.infer<typeof stockAdjustmentSchema>;
