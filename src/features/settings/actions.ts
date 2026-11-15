"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { requireSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { createAction } from "@/lib/safe-action";
import { deleteFile, imageExtension, MAX_LOGO_BYTES, saveFile } from "@/lib/storage";
import {
  businessSchema,
  lookupActiveSchema,
  lookupSchema,
  passwordResetSchema,
  userCreateSchema,
  userUpdateSchema,
} from "./schema";
import * as service from "./service";

export const saveLookup = createAction({
  permission: "settings.manage",
  schema: lookupSchema,
  handler: (input, ctx) => service.saveLookup(ctx, input),
});

export const setLookupActive = createAction({
  permission: "settings.manage",
  schema: lookupActiveSchema,
  handler: (input, ctx) => service.setLookupActive(ctx, input.kind, input.id, input.isActive),
});

export const updateBusiness = createAction({
  permission: "settings.manage",
  schema: businessSchema,
  handler: (input, ctx) => service.updateBusiness(ctx, input),
});

export const createUser = createAction({
  permission: "user.manage",
  schema: userCreateSchema,
  handler: (input, ctx) => service.createUser(ctx, input),
});

export const updateUser = createAction({
  permission: "user.manage",
  schema: userUpdateSchema,
  handler: (input, ctx) => service.updateUser(ctx, input),
});

export const resetPassword = createAction({
  permission: "user.manage",
  schema: passwordResetSchema,
  handler: (input, ctx) => service.resetPassword(ctx, input),
});

/** Logo upload takes FormData (a file), so it doesn't go through createAction. */
export async function uploadLogo(formData: FormData): Promise<ActionResult<null>> {
  const t = await getTranslations("settings");
  const ctx = await requireSession();
  if (!can(ctx.role, "settings.manage")) return { ok: false, error: t("logoForbidden") };

  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: t("logoInvalid") };
  const ext = imageExtension(file.type);
  if (!ext || file.size > MAX_LOGO_BYTES) return { ok: false, error: t("logoInvalid") };

  const current = await service.getBusinessSettings(ctx);
  const name = await saveFile(`logo-${ctx.businessId}-${Date.now()}.${ext}`, new Uint8Array(await file.arrayBuffer()));
  await service.setBusinessLogo(ctx, name);
  if (current.logoPath) await deleteFile(current.logoPath);
  revalidatePath("/", "layout");
  return { ok: true, data: null };
}

export const removeLogo = createAction({
  permission: "settings.manage",
  schema: z.object({}),
  handler: async (_input, ctx) => {
    const current = await service.getBusinessSettings(ctx);
    await service.setBusinessLogo(ctx, null);
    if (current.logoPath) await deleteFile(current.logoPath);
    return null;
  },
});
