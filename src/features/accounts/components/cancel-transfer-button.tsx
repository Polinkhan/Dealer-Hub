"use client";

import { useTranslations } from "next-intl";
import { XCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useAction } from "@/hooks/use-action";
import { cancelTransfer } from "../actions";

export function CancelTransferButton({ id }: { id: string }) {
  const t = useTranslations("common");
  const { run } = useAction(cancelTransfer);
  return (
    <ConfirmDialog
      destructive
      title={t("cancelDoc")}
      description={t("cancelDocConfirm")}
      confirmLabel={t("cancelDoc")}
      onConfirm={async () => (await run({ id }, { success: t("cancelled") })).ok}
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={t("cancelDoc")} title={t("cancelDoc")}>
          <XCircleIcon />
        </Button>
      }
    />
  );
}
