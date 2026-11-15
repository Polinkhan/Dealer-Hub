import { z } from "zod";
import { zMoney, zOptionalText, zText } from "@/lib/zod";

export const productSchema = z.object({
  id: z.string().optional(),
  name: zText(120),
  nameBn: zOptionalText(120),
  sku: zOptionalText(40),
  categoryId: z.string().nullable(),
  brandId: z.string().nullable(),
  supplierId: z.string().nullable(),
  unitId: z.string().min(1, { error: "v.required" }),
  /** paisa per unit */
  purchasePrice: zMoney,
  salePrice: zMoney,
  /** milli-units; 0 = no alert */
  lowStockLevel: z.number().int().min(0),
  isActive: z.boolean(),
});
export type ProductInput = z.infer<typeof productSchema>;
