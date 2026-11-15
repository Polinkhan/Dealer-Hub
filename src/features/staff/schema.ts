import { z } from "zod";
import { zDate, zMoney, zMoneyPositive, zMonth, zOptionalDate, zOptionalText, zPhone, zText } from "@/lib/zod";

export const employeeSchema = z.object({
  id: z.string().optional(),
  name: zText(80),
  nameBn: zOptionalText(80),
  designation: zOptionalText(60),
  phone: zPhone,
  address: zOptionalText(200),
  nidNo: zOptionalText(30),
  joinDate: zOptionalDate,
  monthlySalary: zMoney,
  /** Link to a login, so their memos pre-select them as salesman. */
  userId: z.string().nullable(),
  isActive: z.boolean(),
});
export type EmployeeInput = z.infer<typeof employeeSchema>;

export const advanceSchema = z.object({
  employeeId: z.string().min(1),
  date: zDate,
  amount: zMoneyPositive,
  accountId: z.string().min(1, { error: "v.required" }),
  note: zOptionalText(200),
});
export type AdvanceInput = z.infer<typeof advanceSchema>;

export const salarySchema = z.object({
  employeeId: z.string().min(1),
  month: zMonth,
  date: zDate,
  basic: zMoney,
  bonus: zMoney,
  deduction: zMoney,
  advanceDeducted: zMoney,
  accountId: z.string().min(1, { error: "v.required" }),
  note: zOptionalText(200),
});
export type SalaryInput = z.infer<typeof salarySchema>;
