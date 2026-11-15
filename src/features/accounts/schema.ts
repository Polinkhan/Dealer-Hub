import { z } from "zod";
import { zDate, zMoneyPositive, zMoneySigned, zOptionalText, zText } from "@/lib/zod";

export const accountSchema = z.object({
  id: z.string().optional(),
  name: zText(80),
  nameBn: zOptionalText(80),
  type: z.enum(["CASH", "BANK", "MOBILE"]),
  bankName: zOptionalText(80),
  branch: zOptionalText(80),
  accountNo: zOptionalText(40),
  mobileProvider: zOptionalText(30),
  mobileNo: zOptionalText(20),
  isDefault: z.boolean(),
  isActive: z.boolean(),
  /** Money already in the account when you start using the app (paisa). */
  openingBalance: zMoneySigned,
  openingDate: zDate,
});
export type AccountInput = z.infer<typeof accountSchema>;

export const transferSchema = z.object({
  date: zDate,
  fromAccountId: z.string().min(1, { error: "v.required" }),
  toAccountId: z.string().min(1, { error: "v.required" }),
  amount: zMoneyPositive,
  note: zOptionalText(200),
});
export type TransferInput = z.infer<typeof transferSchema>;
