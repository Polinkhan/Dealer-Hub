"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/form-field";
import { MoneyInput } from "@/components/shared/money-input";
import { SelectField } from "@/components/shared/select-field";
import { applyFieldErrors, useAction } from "@/hooks/use-action";
import { useFormat } from "@/hooks/use-format";
import { todayInput } from "@/lib/dates";
import { createTransfer } from "../actions";
import { transferSchema, type TransferInput } from "../schema";
import type { AccountOption } from "../service";

export function TransferForm({ accounts, onDone }: { accounts: AccountOption[]; onDone: () => void }) {
  const t = useTranslations();
  const fmt = useFormat();
  const form = useForm<TransferInput>({
    resolver: zodResolver(transferSchema),
    defaultValues: { date: todayInput(), fromAccountId: accounts.find((a) => a.type === "CASH")?.id ?? "", toAccountId: "", amount: 0, note: "" },
  });
  const { run, pending } = useAction(createTransfer);
  const options = accounts.map((a) => ({ value: a.id, label: fmt.name(a), hint: t(`enums.accountType.${a.type}`) }));

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={form.handleSubmit((v) =>
        run(v, { success: t("common.saved"), onSuccess: onDone, onError: (f) => void applyFieldErrors(form, f) }),
      )}
    >
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <FormField control={form.control} name="fromAccountId" label={t("accounts.fromAccount")} required>
          {(field) => <SelectField id={field.id} value={field.value} onChange={(v) => field.onChange(v ?? "")} options={options} placeholder={t("common.select")} />}
        </FormField>
        <FormField control={form.control} name="toAccountId" label={t("accounts.toAccount")} required>
          {(field) => <SelectField id={field.id} value={field.value} onChange={(v) => field.onChange(v ?? "")} options={options} placeholder={t("common.select")} />}
        </FormField>
        <FormField control={form.control} name="amount" label={t("common.amount")} required>
          {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
        </FormField>
        <FormField control={form.control} name="date" label={t("common.date")} required>
          {(field) => <Input {...field} type="date" />}
        </FormField>
        <FormField control={form.control} name="note" label={t("common.note")} className="sm:col-span-2">
          {(field) => <Input {...field} value={field.value ?? ""} placeholder={t("accounts.transferNoteHint")} />}
        </FormField>
      </FieldGroup>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? t("common.saving") : t("common.save")}
        </Button>
      </div>
    </form>
  );
}
