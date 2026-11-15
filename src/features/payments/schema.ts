import { z } from "zod";
import { zDate, zMoneyPositive, zOptionalDate, zOptionalText } from "@/lib/zod";

export const PAYMENT_METHODS = ["CASH", "BANK_TRANSFER", "CHEQUE", "MOBILE_BANKING"] as const;

/** Money fields shared by the payment dialog and the "received now / paid now" block on memos. */
export const paymentFieldsSchema = z.object({
  accountId: z.string().min(1, { error: "v.required" }),
  method: z.enum(PAYMENT_METHODS),
  chequeNo: zOptionalText(40),
  chequeBank: zOptionalText(80),
  chequeDate: zOptionalDate,
  txnRef: zOptionalText(60),
});
export type PaymentFieldsInput = z.infer<typeof paymentFieldsSchema>;

/** Optional payment taken together with a document; amount 0 means none. */
export const inlinePaymentSchema = paymentFieldsSchema.extend({
  amount: z.number().int().min(0),
  /** Checked by the service only when amount > 0. */
  accountId: z.string(),
});
export type InlinePaymentInput = z.infer<typeof inlinePaymentSchema>;

export const paymentSchema = paymentFieldsSchema.extend({
  id: z.string().optional(),
  date: zDate,
  direction: z.enum(["IN", "OUT"]),
  partyId: z.string().min(1, { error: "v.required" }),
  amount: zMoneyPositive,
  saleId: z.string().nullable().optional(),
  purchaseId: z.string().nullable().optional(),
  note: zOptionalText(300),
});
export type PaymentInput = z.infer<typeof paymentSchema>;

export const chequeActionSchema = z.object({
  id: z.string(),
  action: z.enum(["CLEAR", "BOUNCE", "REVERT"]),
  date: zDate,
});
export type ChequeActionInput = z.infer<typeof chequeActionSchema>;
