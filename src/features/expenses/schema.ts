import { z } from "zod";
import { zDate, zMoneyPositive, zOptionalText } from "@/lib/zod";

export const expenseSchema = z.object({
  id: z.string().optional(),
  date: zDate,
  categoryId: z.string().min(1, { error: "v.required" }),
  accountId: z.string().min(1, { error: "v.required" }),
  amount: zMoneyPositive,
  paidTo: zOptionalText(120),
  note: zOptionalText(300),
});
export type ExpenseInput = z.infer<typeof expenseSchema>;

export const ownerTxnSchema = z.object({
  date: zDate,
  type: z.enum(["CAPITAL", "DRAWING"]),
  accountId: z.string().min(1, { error: "v.required" }),
  amount: zMoneyPositive,
  note: zOptionalText(300),
});
export type OwnerTxnInput = z.infer<typeof ownerTxnSchema>;
