"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { XCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import type { ActionResult } from "@/lib/action-result";
import { ConfirmDialog } from "./confirm-dialog";

interface CancelDocButtonProps {
  /** A server action taking { id } (passed straight from a server component). */
  action: (input: { id: string }) => Promise<ActionResult<unknown>>;
  id: string;
  /** Extra sentence for the confirmation (e.g. "payments taken with it are cancelled too"). */
  note?: string;
  /** Icon-only button for table rows. */
  compact?: boolean;
  redirectTo?: string;
}

/** Confirm-then-cancel for any document. Cancelled documents stay visible; their ledger entries are reversed. */
export function CancelDocButton({ action, id, note, compact, redirectTo }: CancelDocButtonProps) {
  const t = useTranslations("common");
  const router = useRouter();
  const { run } = useAction(action);
  return (
    <ConfirmDialog
      destructive
      title={t("cancelDoc")}
      description={note ? `${t("cancelDocConfirm")} ${note}` : t("cancelDocConfirm")}
      confirmLabel={t("cancelDoc")}
      onConfirm={async () => {
        const result = await run({ id }, { success: t("cancelled") });
        if (result.ok && redirectTo) router.push(redirectTo);
        return result.ok;
      }}
      trigger={
        compact ? (
          <Button variant="ghost" size="icon-sm" aria-label={t("cancelDoc")} title={t("cancelDoc")}>
            <XCircleIcon />
          </Button>
        ) : (
          <Button variant="outline" className="text-destructive hover:text-destructive">
            <XCircleIcon data-icon="inline-start" />
            {t("cancelDoc")}
          </Button>
        )
      }
    />
  );
}
