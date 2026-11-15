/** What every server action returns. Safe to import from client components. */
export type ActionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      /** Translated, ready to show in a toast. */
      error: string;
      /** Domain error code, e.g. "creditLimitConfirm". */
      code?: string;
      fieldErrors?: Record<string, string[] | undefined>;
    };
