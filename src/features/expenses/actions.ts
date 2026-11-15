"use server";

import { z } from "zod";
import { createAction } from "@/lib/safe-action";
import { expenseSchema, ownerTxnSchema } from "./schema";
import * as service from "./service";

export const saveExpense = createAction({
  permission: "expense.manage",
  schema: expenseSchema,
  handler: (input, ctx) => service.saveExpense(ctx, input),
});

export const cancelExpense = createAction({
  permission: "expense.manage",
  schema: z.object({ id: z.string() }),
  handler: (input, ctx) => service.cancelExpense(ctx, input.id),
});

export const createOwnerTxn = createAction({
  permission: "owner.manage",
  schema: ownerTxnSchema,
  handler: (input, ctx) => service.createOwnerTxn(ctx, input),
});

export const cancelOwnerTxn = createAction({
  permission: "owner.manage",
  schema: z.object({ id: z.string() }),
  handler: (input, ctx) => service.cancelOwnerTxn(ctx, input.id),
});
