import { z } from "zod";
import { DOC_KEYS } from "@/lib/doc-number";
import { zOptionalText, zPhone, zText } from "@/lib/zod";
import { LOOKUP_KINDS } from "./lookups";

export const lookupSchema = z.object({
  kind: z.enum(LOOKUP_KINDS),
  id: z.string().optional(),
  name: zText(80),
  nameBn: zOptionalText(80),
  shortName: zOptionalText(12),
  allowDecimal: z.boolean().optional(),
  address: zOptionalText(200),
  isDefault: z.boolean().optional(),
});
export type LookupInput = z.infer<typeof lookupSchema>;

export const lookupActiveSchema = z.object({
  kind: z.enum(LOOKUP_KINDS),
  id: z.string(),
  isActive: z.boolean(),
});

export const businessSchema = z.object({
  name: zText(120),
  nameBn: zOptionalText(120),
  ownerName: zOptionalText(80),
  phone: zPhone,
  email: z.union([z.literal(""), z.email({ error: "v.invalid" })]).nullable().optional(),
  address: zOptionalText(300),
  addressBn: zOptionalText(300),
  tradeLicenseNo: zOptionalText(60),
  binNo: zOptionalText(60),
  memoFooter: zOptionalText(300),
  memoFooterBn: zOptionalText(300),
  allowNegativeStock: z.boolean(),
  docPrefixes: z.object(
    Object.fromEntries(
      DOC_KEYS.map((k) => [k, z.string().trim().max(8, { error: "v.tooLong" }).regex(/^[A-Za-z0-9]*$/, { error: "v.invalid" })]),
    ) as Record<(typeof DOC_KEYS)[number], z.ZodString>,
  ),
});
export type BusinessInput = z.infer<typeof businessSchema>;

const zUsername = z
  .string()
  .trim()
  .min(3, { error: "v.invalid" })
  .max(40, { error: "v.tooLong" })
  .regex(/^[a-zA-Z0-9._-]+$/, { error: "v.invalid" });
const zPassword = z.string().min(6, { error: "v.invalid" }).max(100);

export const userCreateSchema = z.object({
  name: zText(80),
  username: zUsername,
  password: zPassword,
  role: z.enum(["OWNER", "MANAGER", "STAFF"]),
  phone: zPhone,
});
export type UserCreateInput = z.infer<typeof userCreateSchema>;

export const userUpdateSchema = z.object({
  id: z.string(),
  name: zText(80),
  role: z.enum(["OWNER", "MANAGER", "STAFF"]),
  phone: zPhone,
  isActive: z.boolean(),
});
export type UserUpdateInput = z.infer<typeof userUpdateSchema>;

export const passwordResetSchema = z.object({ id: z.string(), password: zPassword });
export type PasswordResetInput = z.infer<typeof passwordResetSchema>;
