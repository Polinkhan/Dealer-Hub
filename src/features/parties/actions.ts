"use server";

import { z } from "zod";
import { createAction } from "@/lib/safe-action";
import { partySchema, partySearchSchema } from "./schema";
import * as service from "./service";

/** Fine-grained checks (supplier vs customer, create vs edit) happen in the service. */
export const saveParty = createAction({
  permission: "customer.create",
  schema: partySchema,
  handler: (input, ctx) => service.saveParty(ctx, input),
});

export const searchParties = createAction({
  permission: "customer.view",
  schema: partySearchSchema,
  skipRevalidate: true,
  handler: (input, ctx) => service.searchParties(ctx, input.kind, input.q),
});

export const getPartyOption = createAction({
  permission: "customer.view",
  schema: z.object({ id: z.string() }),
  skipRevalidate: true,
  handler: (input, ctx) => service.getPartyOption(ctx, input.id),
});
