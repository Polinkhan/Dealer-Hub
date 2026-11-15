"use client";

import { useCallback, useTransition } from "react";
import { toast } from "sonner";
import type { FieldValues, Path, UseFormReturn } from "react-hook-form";
import type { ActionResult } from "@/lib/action-result";

type Failure = Extract<ActionResult<unknown>, { ok: false }>;

interface RunOptions<R> {
  /** Toast shown on success. */
  success?: string;
  onSuccess?: (data: R) => void;
  /** Return true when you handled the failure yourself (no error toast). */
  onError?: (failure: Failure) => boolean | void;
}

/**
 * Call a server action with a pending flag, error toasts and success toasts.
 *
 *   const { run, pending } = useAction(createArea);
 *   run(values, { success: t("saved"), onSuccess: () => setOpen(false) });
 */
export function useAction<I, R>(action: (input: I) => Promise<ActionResult<R>>) {
  const [pending, startTransition] = useTransition();

  const run = useCallback(
    (input: I, options: RunOptions<R> = {}) =>
      new Promise<ActionResult<R>>((resolve) => {
        startTransition(async () => {
          const result = await action(input);
          if (result.ok) {
            if (options.success) toast.success(options.success);
            options.onSuccess?.(result.data);
          } else if (!options.onError?.(result)) {
            toast.error(result.error);
          }
          resolve(result);
        });
      }),
    [action],
  );

  return { run, pending };
}

/** Copy server-side field errors onto a react-hook-form instance. */
export function applyFieldErrors<T extends FieldValues>(form: UseFormReturn<T>, failure: Failure): void {
  for (const [field, messages] of Object.entries(failure.fieldErrors ?? {})) {
    if (messages?.[0]) form.setError(field as Path<T>, { message: messages[0] });
  }
}
