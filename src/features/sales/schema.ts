import { z } from "zod";
import { inlinePaymentSchema } from "@/features/payments/schema";
import { zDate, zLines, zMoney, zOptionalText, zPhone, zQty } from "@/lib/zod";

const deliveryFields = {
  deliveryAddress: zOptionalText(300),
  vehicleNo: zOptionalText(30),
  driverName: zOptionalText(60),
  driverPhone: zPhone,
};

export const saleSchema = z.object({
  id: z.string().optional(),
  date: zDate,
  /** null = walk-in customer (must pay in full). */
  customerId: z.string().nullable(),
  walkInName: zOptionalText(80),
  walkInPhone: zPhone,
  warehouseId: z.string().min(1, { error: "v.required" }),
  salesmanId: z.string().nullable(),
  items: zLines,
  discount: zMoney,
  transportCharge: zMoney,
  labourCharge: zMoney,
  ...deliveryFields,
  note: zOptionalText(500),
  /** Money received together with the memo (create only). */
  payment: inlinePaymentSchema.nullable().optional(),
  /** Set after the user confirms the credit-limit warning. */
  overrideCreditLimit: z.boolean().optional(),
});
export type SaleInput = z.infer<typeof saleSchema>;

export const directLineSchema = z.object({
  productId: z.string().min(1, { error: "v.required" }),
  qty: zQty,
  buyPrice: zMoney,
  sellPrice: zMoney,
});

/** Factory → customer site in one step: creates a linked purchase and sale. */
export const directDeliverySchema = z.object({
  date: zDate,
  supplierId: z.string().min(1, { error: "v.required" }),
  customerId: z.string().min(1, { error: "v.required" }),
  salesmanId: z.string().nullable(),
  doNo: zOptionalText(60),
  supplierInvoiceNo: zOptionalText(60),
  items: z.array(directLineSchema).min(1, { error: "v.required" }).max(100),
  discount: zMoney,
  transportCharge: zMoney,
  labourCharge: zMoney,
  /** Our own truck/labour cost for this delivery. */
  transportCost: zMoney,
  labourCost: zMoney,
  costAccountId: z.string().nullable(),
  ...deliveryFields,
  note: zOptionalText(500),
  payment: inlinePaymentSchema.nullable().optional(),
  overrideCreditLimit: z.boolean().optional(),
});
export type DirectDeliveryInput = z.infer<typeof directDeliverySchema>;

export const saleReturnSchema = z.object({
  date: zDate,
  saleId: z.string().nullable(),
  customerId: z.string().nullable(),
  warehouseId: z.string().min(1, { error: "v.required" }),
  items: z
    .array(z.object({ productId: z.string().min(1), qty: zQty, unitPrice: zMoney }))
    .min(1, { error: "v.required" }),
  note: zOptionalText(500),
  /** Money paid back to the customer now. */
  refund: inlinePaymentSchema.nullable().optional(),
});
export type SaleReturnInput = z.infer<typeof saleReturnSchema>;
