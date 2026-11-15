import { z } from "zod";
import { inlinePaymentSchema } from "@/features/payments/schema";
import { zDate, zLines, zMoney, zOptionalText, zQty } from "@/lib/zod";

export const purchaseSchema = z.object({
  id: z.string().optional(),
  date: zDate,
  supplierId: z.string().min(1, { error: "v.required" }),
  warehouseId: z.string().min(1, { error: "v.required" }),
  supplierInvoiceNo: zOptionalText(60),
  doNo: zOptionalText(60),
  vehicleNo: zOptionalText(30),
  driverName: zOptionalText(60),
  driverPhone: zOptionalText(30),
  items: zLines,
  discount: zMoney,
  /** Our truck fare and unloading labour; added to the landed cost of the goods. */
  transportCost: zMoney,
  labourCost: zMoney,
  costAccountId: z.string().nullable(),
  note: zOptionalText(500),
  /** Optional payment to the supplier made together with this purchase (create only). */
  payment: inlinePaymentSchema.nullable().optional(),
});
export type PurchaseInput = z.infer<typeof purchaseSchema>;

export const returnLineSchema = z.object({
  productId: z.string().min(1, { error: "v.required" }),
  qty: zQty,
  unitPrice: zMoney,
});

export const purchaseReturnSchema = z.object({
  date: zDate,
  purchaseId: z.string().nullable(),
  supplierId: z.string().min(1, { error: "v.required" }),
  warehouseId: z.string().min(1, { error: "v.required" }),
  items: z.array(returnLineSchema).min(1, { error: "v.required" }),
  note: zOptionalText(500),
  /** Money the supplier paid back now. */
  refund: inlinePaymentSchema.nullable().optional(),
});
export type PurchaseReturnInput = z.infer<typeof purchaseReturnSchema>;
