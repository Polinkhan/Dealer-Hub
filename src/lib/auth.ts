import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import type { Ctx } from "./context";
import { can, type Permission } from "./permissions";
import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS, signSession, verifySession, type SessionPayload } from "./session";

export const getSession = cache(async (): Promise<SessionPayload | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return verifySession(token);
});

export interface CurrentUser {
  id: string;
  name: string;
  username: string;
  role: Ctx["role"];
  businessId: string;
  locale: string;
}

/**
 * The signed-in user, reloaded from the database on every request so a
 * deactivated user or a changed role takes effect immediately.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await getSession();
  if (!session) return null;
  const user = await db.user.findFirst({
    where: { id: session.userId, businessId: session.businessId, isActive: true },
    select: { id: true, name: true, username: true, role: true, businessId: true, locale: true },
  });
  return user;
});

/** Context for services. Redirects to /login when signed out. */
export async function requireSession(): Promise<Ctx> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return { businessId: user.businessId, userId: user.id, role: user.role };
}

/** Page guard: signed in and holding `permission`, otherwise /forbidden. */
export async function requirePermission(permission: Permission): Promise<Ctx> {
  const ctx = await requireSession();
  if (!can(ctx.role, permission)) redirect("/forbidden");
  return ctx;
}

export async function createSessionCookie(payload: SessionPayload): Promise<void> {
  const token = await signSession(payload);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}
