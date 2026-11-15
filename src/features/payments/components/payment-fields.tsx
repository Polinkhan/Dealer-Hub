"use client";

import { useTranslations } from "next-intl";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/shared/money-input";
import { SelectField } from "@/components/shared/select-field";
import type { AccountOption } from "@/features/accounts/service";
import { useFormat } from "@/hooks/use-format";
import { cn } from "@/lib/utils";
import { PAYMENT_METHODS, type InlinePaymentInput } from "../schema";

/** The method each account type usually takes, so picking an account picks a sensible method. */
const METHOD_FOR_TYPE = { CASH: "CASH", BANK: "BANK_TRANSFER", MOBILE: "MOBILE_BANKING" } as const;

export function emptyPayment(accounts: AccountOption[]): InlinePaymentInput {
  const account = accounts.find((a) => a.isDefault) ?? accounts[0];
  return {
    amount: 0,
    accountId: account?.id ?? "",
    method: account ? METHOD_FOR_TYPE[account.type] : "CASH",
    chequeNo: "",
    chequeBank: "",
    chequeDate: "",
    txnRef: "",
  };
}

interface PaymentFieldsProps {
  value: InlinePaymentInput;
  onChange: (value: InlinePaymentInput) => void;
  accounts: AccountOption[];
  /** Label for the amount, e.g. "Received now". */
  amountLabel: string;
  /** Hide the amount input (the parent shows it). */
  hideAmount?: boolean;
  compact?: boolean;
}

/**
 * Account, method and the cheque / transaction-reference details that go
 * with a payment. Used inside memos and in the payment dialog.
 */
export function PaymentFields({ value, onChange, accounts, amountLabel, hideAmount, compact }: PaymentFieldsProps) {
  const t = useTranslations();
  const fmt = useFormat();
  const set = (patch: Partial<InlinePaymentInput>) => onChange({ ...value, ...patch });
  const isCheque = value.method === "CHEQUE";

  return (
    <div className={cn("grid gap-3", compact ? "grid-cols-1" : "sm:grid-cols-2")}>
      {!hideAmount && (
        <Field>
          <FieldLabel>{amountLabel}</FieldLabel>
          <MoneyInput value={value.amount} onChange={(amount) => set({ amount })} />
        </Field>
      )}
      <Field>
        <FieldLabel>{t("common.account")}</FieldLabel>
        <SelectField
          value={value.accountId}
          onChange={(accountId) => {
            const account = accounts.find((a) => a.id === accountId);
            set({ accountId: accountId ?? "", ...(account && !isCheque ? { method: METHOD_FOR_TYPE[account.type] } : {}) });
          }}
          options={accounts.map((a) => ({ value: a.id, label: fmt.name(a), hint: t(`enums.accountType.${a.type}`) }))}
        />
      </Field>
      <Field>
        <FieldLabel>{t("payments.method")}</FieldLabel>
        <SelectField
          value={value.method}
          onChange={(method) => set({ method: (method ?? "CASH") as InlinePaymentInput["method"] })}
          options={PAYMENT_METHODS.map((m) => ({ value: m, label: t(`enums.paymentMethod.${m}`) }))}
        />
      </Field>
      {isCheque ? (
        <>
          <Field>
            <FieldLabel>{t("payments.chequeNo")}</FieldLabel>
            <Input value={value.chequeNo ?? ""} onChange={(e) => set({ chequeNo: e.target.value })} />
          </Field>
          <Field>
            <FieldLabel>{t("payments.chequeBank")}</FieldLabel>
            <Input value={value.chequeBank ?? ""} onChange={(e) => set({ chequeBank: e.target.value })} />
          </Field>
          <Field>
            <FieldLabel>{t("payments.chequeDate")}</FieldLabel>
            <Input type="date" value={value.chequeDate ?? ""} onChange={(e) => set({ chequeDate: e.target.value })} />
          </Field>
        </>
      ) : (
        value.method !== "CASH" && (
          <Field>
            <FieldLabel>{t("payments.txnRef")}</FieldLabel>
            <Input value={value.txnRef ?? ""} onChange={(e) => set({ txnRef: e.target.value })} placeholder={t("payments.txnRefHint")} />
          </Field>
        )
      )}
      {isCheque && <p className="text-xs text-muted-foreground sm:col-span-2">{t("payments.chequePendingHint")}</p>}
    </div>
  );
}
