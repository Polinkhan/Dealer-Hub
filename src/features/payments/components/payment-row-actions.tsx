"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BanIcon, CheckCircle2Icon, PencilIcon, PrinterIcon, RotateCcwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { CancelDocButton } from "@/components/shared/cancel-doc-button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FormDialog } from "@/components/shared/form-dialog";
import type { AccountOption } from "@/features/accounts/service";
import { useAction } from "@/hooks/use-action";
import { todayInput } from "@/lib/dates";
import { cancelPayment, chequeAction } from "../actions";
import type { PaymentRow } from "../service";
import { PaymentForm } from "./payment-form";

/** Print receipt, edit and cancel for one row of the payments list. */
export function PaymentRowActions({ row, accounts, canManage }: { row: PaymentRow; accounts: AccountOption[]; canManage: boolean }) {
  const t = useTranslations();
  const [editing, setEditing] = useState(false);
  if (row.status === "CANCELLED") return null;
  return (
    <div className="flex justify-end gap-1">
      {row.direction === "IN" && (
        <Button asChild variant="ghost" size="icon-sm" title={t("payments.printReceipt")}>
          <Link href={`/print/payment/${row.id}`} target="_blank" aria-label={t("payments.printReceipt")}>
            <PrinterIcon />
          </Link>
        </Button>
      )}
      {canManage && row.partyId && (
        <>
          <Button variant="ghost" size="icon-sm" onClick={() => setEditing(true)} aria-label={t("common.edit")}>
            <PencilIcon />
          </Button>
          <FormDialog title={`${t("common.edit")} ${row.number}`} open={editing} onOpenChange={setEditing}>
            {() => (
              <PaymentForm
                direction={row.direction}
                accounts={accounts}
                initial={{
                  id: row.id,
                  party: { id: row.partyId!, name: row.partyName ?? "", nameBn: null, code: null, phone: null, address: null, balance: 0, creditLimit: 0 },
                  values: {
                    date: row.date,
                    direction: row.direction,
                    partyId: row.partyId!,
                    accountId: row.accountId,
                    amount: row.amount,
                    method: row.method,
                    chequeNo: row.chequeNo ?? "",
                    chequeBank: row.chequeBank ?? "",
                    chequeDate: row.chequeDate ?? "",
                    txnRef: row.txnRef ?? "",
                    note: row.note ?? "",
                    saleId: row.saleId,
                    purchaseId: row.purchaseId,
                  },
                }}
                onDone={() => setEditing(false)}
              />
            )}
          </FormDialog>
        </>
      )}
      {canManage && <CancelDocButton action={cancelPayment} id={row.id} compact />}
    </div>
  );
}

/** Clear / bounce / revert buttons for the cheque register. */
export function ChequeActions({ row }: { row: PaymentRow }) {
  const t = useTranslations();
  const [date, setDate] = useState(row.chequeDate && row.chequeDate <= todayInput() ? todayInput() : (row.chequeDate ?? todayInput()));
  const { run } = useAction(chequeAction);
  const act = (action: "CLEAR" | "BOUNCE" | "REVERT") => run({ id: row.id, action, date }, { success: t("common.updated") }).then((r) => r.ok);

  if (row.status === "PENDING") {
    return (
      <div className="flex justify-end gap-1">
        <ConfirmDialog
          title={t("cheques.clearTitle", { number: row.chequeNo ?? row.number })}
          description={t("cheques.clearHint")}
          confirmLabel={t("cheques.markCleared")}
          onConfirm={() => act("CLEAR")}
          trigger={
            <Button variant="outline" size="sm">
              <CheckCircle2Icon data-icon="inline-start" />
              {t("cheques.clear")}
            </Button>
          }
        >
          <Field>
            <FieldLabel>{t("cheques.clearedOn")}</FieldLabel>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </ConfirmDialog>
        <ConfirmDialog
          destructive
          title={t("cheques.bounceTitle")}
          description={t("cheques.bounceHint")}
          confirmLabel={t("cheques.markBounced")}
          onConfirm={() => act("BOUNCE")}
          trigger={
            <Button variant="ghost" size="sm" className="text-destructive">
              <BanIcon data-icon="inline-start" />
              {t("cheques.bounce")}
            </Button>
          }
        />
      </div>
    );
  }
  if (row.status === "CLEARED" || row.status === "BOUNCED") {
    return (
      <ConfirmDialog
        title={t("cheques.revertTitle")}
        description={t("cheques.revertHint")}
        onConfirm={() => act("REVERT")}
        trigger={
          <Button variant="ghost" size="sm">
            <RotateCcwIcon data-icon="inline-start" />
            {t("cheques.revert")}
          </Button>
        }
      />
    );
  }
  return null;
}
