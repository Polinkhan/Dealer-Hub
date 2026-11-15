"use server";

import { z } from "zod";
import { ForbiddenError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { createAction } from "@/lib/safe-action";
import { chequeActionSchema, paymentSchema } from "./schema";
import * as service from "./service";

/** Receiving needs payment.receive; paying out needs payment.pay. */
export const createPayment = createAction({
  permission: "payment.receive",
  schema: paymentSchema,
  handler: (input, ctx) => {
    if (input.direction === "OUT" && !can(ctx.role, "payment.pay")) throw new ForbiddenError();
    return service.createPayment(ctx, input);
  },
});

export const updatePayment = createAction({
  permission: "payment.manage",
  schema: paymentSchema.extend({ id: z.string() }),
  handler: (input, ctx) => service.updatePayment(ctx, input),
});

export const cancelPayment = createAction({
  permission: "payment.manage",
  schema: z.object({ id: z.string() }),
  handler: (input, ctx) => service.cancelPayment(ctx, input.id),
});

export const chequeAction = createAction({
  permission: "cheque.manage",
  schema: chequeActionSchema,
  handler: (input, ctx) => service.chequeAction(ctx, input),
});
