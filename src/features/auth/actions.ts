"use server";

import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { ActionResult } from "@/lib/action-result";
import { audit } from "@/lib/audit";
import { clearSessionCookie, createSessionCookie, getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { LOCALE_COOKIE } from "@/i18n/config";
import { localeSchema, loginSchema, type LoginInput } from "./schema";

const ONE_YEAR = 60 * 60 * 24 * 365;

/** Only same-site relative paths are allowed as a post-login destination. */
function safeNext(next: string | undefined): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

export async function login(input: LoginInput, next?: string): Promise<ActionResult<never>> {
  const t = await getTranslations();
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: t("errors.validation") };

  // One business today; usernames are unique per business. When this becomes
  // SaaS, the login form will also take a business code.
  const user = await db.user.findFirst({
    where: { username: parsed.data.username, isActive: true },
    select: { id: true, businessId: true, role: true, passwordHash: true, locale: true },
  });
  const valid = user ? await bcrypt.compare(parsed.data.password, user.passwordHash) : false;
  if (!user || !valid) return { ok: false, error: t("auth.invalid") };

  await createSessionCookie({ userId: user.id, businessId: user.businessId, role: user.role });
  (await cookies()).set(LOCALE_COOKIE, user.locale, { path: "/", maxAge: ONE_YEAR, sameSite: "lax" });
  await audit(db, { userId: user.id, businessId: user.businessId, role: user.role }, "LOGIN", "User", user.id);

  redirect(safeNext(next));
}

export async function logout(): Promise<void> {
  await clearSessionCookie();
  redirect("/login");
}

/** Switch the UI language, and remember it on the user when signed in. */
export async function setLocale(locale: string): Promise<void> {
  const parsed = localeSchema.safeParse(locale);
  if (!parsed.success) return;
  (await cookies()).set(LOCALE_COOKIE, parsed.data, { path: "/", maxAge: ONE_YEAR, sameSite: "lax" });
  const session = await getSession();
  if (session) {
    await db.user.updateMany({
      where: { id: session.userId, businessId: session.businessId },
      data: { locale: parsed.data },
    });
  }
}
