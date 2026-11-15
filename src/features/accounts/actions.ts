"use server";

import { z } from "zod";
import { createAction } from "@/lib/safe-action";
import { accountSchema, transferSchema } from "./schema";
import * as service from "./service";

export const saveAccount = createAction({
  permission: "account.transfer",
  schema: accountSchema,
  handler: (input, ctx) => service.saveAccount(ctx, input),
});

export const createTransfer = createAction({
  permission: "account.transfer",
  schema: transferSchema,
  handler: (input, ctx) => service.createTransfer(ctx, input),
});

export const cancelTransfer = createAction({
  permission: "account.transfer",
  schema: z.object({ id: z.string() }),
  handler: (input, ctx) => service.cancelTransfer(ctx, input.id),
});
