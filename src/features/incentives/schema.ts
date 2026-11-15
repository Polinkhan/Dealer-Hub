import { z } from "zod";
import { zDate, zMoneyPositive, zOptionalText, zText } from "@/lib/zod";

export const targetSchema = z.object({
  id: z.string().optional(),
  supplierId: z.string().min(1, { error: "v.required" }),
  title: zText(120),
  periodStart: zDate,
  periodEnd: zDate,
  metric: z.enum(["QUANTITY", "AMOUNT"]),
  /** milli-units for QUANTITY, paisa for AMOUNT */
  targetValue: z.number().int().min(1, { error: "v.positive" }),
  productId: z.string().nullable(),
  categoryId: z.string().nullable(),
  rewardNote: zOptionalText(300),
});
export type TargetInput = z.infer<typeof targetSchema>;

export const incentiveSchema = z.object({
  supplierId: z.string().min(1, { error: "v.required" }),
  date: zDate,
  type: z.enum(["COMMISSION", "TARGET_BONUS", "OTHER"]),
  periodLabel: zOptionalText(40),
  amount: zMoneyPositive,
  settlement: z.enum(["LEDGER_CREDIT", "MONEY_RECEIVED"]),
  accountId: z.string().nullable(),
  targetId: z.string().nullable(),
  note: zOptionalText(300),
});
export type IncentiveInput = z.infer<typeof incentiveSchema>;
