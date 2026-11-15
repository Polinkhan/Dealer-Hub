import "server-only";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { requireSession } from "./auth";
import type { Ctx } from "./context";
import { AppError } from "./errors";
import { assertCan, type Permission } from "./permissions";
import type { ActionResult } from "./action-result";

export type { ActionResult };

interface ActionConfig<S extends z.ZodType, R> {
  /** Permission the caller must hold. Omit only for actions any signed-in user may run. */
  permission?: Permission;
  schema: S;
  handler: (input: z.output<S>, ctx: Ctx) => Promise<R>;
  /** Skip the default revalidation of the whole app layout. */
  skipRevalidate?: boolean;
}

/**
 * Build a server action with one consistent pipeline:
 * session → permission → zod validation → handler → revalidate → result.
 *
 * Domain errors (AppError) become translated messages from `errors.<code>`.
 * redirect()/notFound() thrown inside are re-thrown so Next handles them.
 * Handlers must return plain serialisable data (no bigint).
 *
 * Use in a "use server" file:
 *   export const createArea = createAction({ permission: "settings.manage", schema, handler });
 */
export function createAction<S extends z.ZodType, R>(config: ActionConfig<S, R>) {
  return async function action(input: z.input<S>): Promise<ActionResult<R>> {
    const t = await getTranslations("errors");
    try {
      const ctx = await requireSession();
      if (config.permission) assertCan(ctx, config.permission);

      const parsed = config.schema.safeParse(input);
      if (!parsed.success) {
        return {
          ok: false,
          error: t("validation"),
          code: "validation",
          fieldErrors: z.flattenError(parsed.error).fieldErrors as Record<string, string[] | undefined>,
        };
      }

      const data = await config.handler(parsed.data, ctx);
      if (!config.skipRevalidate) revalidatePath("/", "layout");
      return { ok: true, data };
    } catch (error) {
      unstable_rethrow(error);
      if (error instanceof AppError) {
        return { ok: false, error: t(error.code, error.params), code: error.code };
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return { ok: false, error: t("duplicate"), code: "duplicate" };
      }
      console.error("[action]", error);
      return { ok: false, error: t("unexpected"), code: "unexpected" };
    }
  };
}
