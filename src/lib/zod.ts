/**
 * Reusable zod field types shared by forms (client) and actions (server).
 *
 * Form state holds money as integer paisa and quantity as integer
 * milli-units, so these schemas have the same input and output types and
 * need no transforms.
 *
 * Error messages that start with "v." are translation keys under
 * `validation.*` in messages/*.json; <FormError> translates them.
 */
import { z } from "zod";
import { isDateInput } from "./dates";

export const zId = z.string().min(1, { error: "v.required" });
export const zOptionalId = z.string().nullable().optional();

/** Required trimmed text. */
export const zText = (max = 200) =>
  z.string().trim().min(1, { error: "v.required" }).max(max, { error: "v.tooLong" });

/** Optional trimmed text; services store "" as null via `nn()`. */
export const zOptionalText = (max = 500) =>
  z.string().trim().max(max, { error: "v.tooLong" }).nullable().optional();

export const zPhone = z
  .string()
  .trim()
  .max(30, { error: "v.tooLong" })
  .regex(/^[0-9০-৯+\-\s()]*$/, { error: "v.phone" })
  .nullable()
  .optional();

/** Money in paisa, zero or more. */
export const zMoney = z.number({ error: "v.number" }).int().min(0, { error: "v.nonNegative" });
/** Money in paisa, more than zero. */
export const zMoneyPositive = z.number({ error: "v.number" }).int().min(1, { error: "v.positive" });
/** Signed money (opening balances). */
export const zMoneySigned = z.number({ error: "v.number" }).int();

/** Quantity in milli-units, more than zero. */
export const zQty = z.number({ error: "v.number" }).int().min(1, { error: "v.positive" });
/** Signed quantity (stock adjustments), not zero. */
export const zQtySigned = z
  .number({ error: "v.number" })
  .int()
  .refine((n) => n !== 0, { error: "v.nonZero" });

/** Business date "YYYY-MM-DD". */
export const zDate = z.string().refine(isDateInput, { error: "v.date" });
export const zOptionalDate = z
  .string()
  .refine((s) => s === "" || isDateInput(s), { error: "v.date" })
  .nullable()
  .optional();

export const zMonth = z.string().regex(/^\d{4}-\d{2}$/, { error: "v.date" });

/** One priced document line: product, quantity (milli) and unit price (paisa). */
export const zLine = z.object({
  productId: z.string().min(1, { error: "v.required" }),
  qty: zQty,
  unitPrice: zMoney,
});
export type LineInput = z.infer<typeof zLine>;

/** At least one line. */
export const zLines = z.array(zLine).min(1, { error: "v.required" }).max(200);

/** "" / undefined / whitespace → null; anything else trimmed. */
export function nn(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}
