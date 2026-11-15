"use server";

import { createAction } from "@/lib/safe-action";
import { productSchema } from "./schema";
import * as service from "./service";

export const saveProduct = createAction({
  permission: "product.manage",
  schema: productSchema,
  handler: (input, ctx) => service.saveProduct(ctx, input),
});
