"use client";

import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormError, FormField } from "@/components/shared/form-field";
import { MoneyInput } from "@/components/shared/money-input";
import { PartyBalance } from "@/components/shared/party-balance";
import type { AccountOption } from "@/features/accounts/service";
import { PartyCombobox } from "@/features/parties/components/party-combobox";
import type { PartyOption } from "@/features/parties/service";
import { applyFieldErrors, useAction } from "@/hooks/use-action";
import { todayInput } from "@/lib/dates";
import { createPayment, updatePayment } from "../actions";
import { paymentSchema, type PaymentInput } from "../schema";
import { emptyPayment, PaymentFields } from "./payment-fields";

export interface PaymentFormProps {
  direction: "IN" | "OUT";
  accounts: AccountOption[];
  /** Fixed party (e.g. from a customer profile or memo). */
  party?: PartyOption | null;
  /** Link to a memo or purchase. */
  saleId?: string | null;
  purchaseId?: string | null;
  /** Suggested amount (e.g. the memo's due). */
  suggestedAmount?: number;
  /** Editing an existing payment. */
  initial?: { id: string; values: PaymentInput; party: PartyOption | null };
  onDone: (result?: { id: string }) => void;
}

/** Receive money from a customer or pay a supplier. Who is chosen depends on direction. */
export function PaymentForm({ direction, accounts, party: fixedParty, saleId, purchaseId, suggestedAmount, initial, onDone }: PaymentFormProps) {
  const t = useTranslations();
  const side = direction === "IN" ? "CUSTOMER" : "SUPPLIER";
  const [party, setParty] = useState<PartyOption | null>(initial?.party ?? fixedParty ?? null);
  const base = emptyPayment(accounts);
  const form = useForm<PaymentInput>({
    resolver: zodResolver(paymentSchema),
    defaultValues: initial?.values ?? {
      ...base,
      date: todayInput(),
      direction,
      partyId: fixedParty?.id ?? "",
      amount: suggestedAmount ?? 0,
      saleId: saleId ?? null,
      purchaseId: purchaseId ?? null,
      note: "",
    },
  });
  const values = useWatch({ control: form.control });
  const { run: runCreate, pending: creating } = useAction(createPayment);
  const { run: runUpdate, pending: updating } = useAction(updatePayment);

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={form.handleSubmit((v) => {
        const options = {
          success: t("common.saved"),
          onError: (f: Parameters<typeof applyFieldErrors>[1]) => void applyFieldErrors(form, f),
        };
        return initial
          ? runUpdate({ ...v, id: initial.id }, { ...options, onSuccess: () => onDone({ id: initial.id }) })
          : runCreate(v, { ...options, onSuccess: (data) => onDone({ id: data.id }) });
      })}
    >
      <FieldGroup>
        <FormField control={form.control} name="partyId" label={direction === "IN" ? t("payments.receivedFrom") : t("payments.paidTo")} required>
          {(field) =>
            fixedParty || initial ? (
              <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                <span className="font-medium">{party?.name}</span>
                {party && fixedParty && <PartyBalance value={party.balance} side={side} />}
              </div>
            ) : (
              <PartyCombobox
                id={field.id}
                side={side}
                value={party}
                aria-invalid={field["aria-invalid"]}
                onChange={(p) => {
                  setParty(p);
                  field.onChange(p?.id ?? "");
                  // Suggest settling the whole balance.
                  if (p && !form.getValues("amount")) {
                    const owed = direction === "IN" ? p.balance : -p.balance;
                    if (owed > 0) form.setValue("amount", owed);
                  }
                }}
              />
            )
          }
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField control={form.control} name="amount" label={t("common.amount")} required>
            {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} autoFocus={!!fixedParty} />}
          </FormField>
          <FormField control={form.control} name="date" label={t("common.date")} required>
            {(field) => <Input {...field} type="date" />}
          </FormField>
        </div>
        <PaymentFields
          value={{
            amount: values.amount ?? 0,
            accountId: values.accountId ?? "",
            method: values.method ?? "CASH",
            chequeNo: values.chequeNo ?? "",
            chequeBank: values.chequeBank ?? "",
            chequeDate: values.chequeDate ?? "",
            txnRef: values.txnRef ?? "",
          }}
          onChange={(p) => {
            form.setValue("accountId", p.accountId, { shouldValidate: form.formState.isSubmitted });
            form.setValue("method", p.method);
            form.setValue("chequeNo", p.chequeNo);
            form.setValue("chequeBank", p.chequeBank);
            form.setValue("chequeDate", p.chequeDate);
            form.setValue("txnRef", p.txnRef);
          }}
          accounts={accounts}
          amountLabel={t("common.amount")}
          hideAmount
        />
        <FormError message={form.formState.errors.accountId?.message} />
        <FormField control={form.control} name="note" label={t("common.note")}>
          {(field) => <Input {...field} value={field.value ?? ""} />}
        </FormField>
      </FieldGroup>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => onDone()}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" disabled={creating || updating}>
          {creating || updating ? t("common.saving") : t("common.save")}
        </Button>
      </div>
    </form>
  );
}
