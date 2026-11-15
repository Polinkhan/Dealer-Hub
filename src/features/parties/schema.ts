import { z } from "zod";
import { zDate, zMoney, zMoneySigned, zOptionalText, zPhone, zText } from "@/lib/zod";

export const partySchema = z.object({
  id: z.string().optional(),
  kind: z.enum(["CUSTOMER", "SUPPLIER", "BOTH"]),
  name: zText(120),
  nameBn: zOptionalText(120),
  contactPerson: zOptionalText(80),
  phone: zPhone,
  altPhone: zPhone,
  email: z.union([z.literal(""), z.email({ error: "v.invalid" })]).nullable().optional(),
  address: zOptionalText(300),
  areaId: z.string().nullable(),
  nidNo: zOptionalText(30),
  customerType: z.enum(["RETAILER", "CONTRACTOR", "END_USER", "SUB_DEALER", "OTHER"]).nullable(),
  /** paisa; 0 = no limit */
  creditLimit: zMoney,
  creditDays: z.number().int().min(0).max(365),
  dealerCode: zOptionalText(40),
  officerName: zOptionalText(80),
  officerPhone: zPhone,
  securityDeposit: zMoney,
  note: zOptionalText(500),
  isActive: z.boolean(),
  /** paisa; positive = the party owes us, negative = we owe the party */
  openingBalance: zMoneySigned,
  openingDate: zDate,
});
export type PartyInput = z.infer<typeof partySchema>;

export const partySearchSchema = z.object({
  q: z.string().max(60),
  kind: z.enum(["CUSTOMER", "SUPPLIER"]),
});
