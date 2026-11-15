"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { PencilIcon, PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormDialog } from "@/components/shared/form-dialog";
import { FormField } from "@/components/shared/form-field";
import { MoneyInput } from "@/components/shared/money-input";
import { SelectField } from "@/components/shared/select-field";
import type { AccountOption } from "@/features/accounts/service";
import { applyFieldErrors, useAction } from "@/hooks/use-action";
import { useFormat } from "@/hooks/use-format";
import { todayInput } from "@/lib/dates";
import { createOwnerTxn, saveExpense } from "../actions";
import { expenseSchema, ownerTxnSchema, type ExpenseInput, type OwnerTxnInput } from "../schema";
import type { ExpenseRow } from "../service";

type Category = { id: string; name: string; nameBn: string | null };

function ExpenseForm({ categories, accounts, expense, onDone }: { categories: Category[]; accounts: AccountOption[]; expense?: ExpenseRow; onDone: () => void }) {
  const t = useTranslations();
  const fmt = useFormat();
  const form = useForm<ExpenseInput>({
    resolver: zodResolver(expenseSchema),
    defaultValues: {
      id: expense?.id,
      date: expense?.date ?? todayInput(),
      categoryId: expense?.categoryId ?? "",
      accountId: expense?.accountId ?? accounts.find((a) => a.type === "CASH")?.id ?? accounts[0]?.id ?? "",
      amount: expense?.amount ?? 0,
      paidTo: expense?.paidTo ?? "",
      note: expense?.note ?? "",
    },
  });
  const { run, pending } = useAction(saveExpense);
  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={form.handleSubmit((v) => run(v, { success: t("common.saved"), onSuccess: onDone, onError: (f) => void applyFieldErrors(form, f) }))}
    >
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <FormField control={form.control} name="categoryId" label={t("expenses.category")} required>
          {(field) => (
            <SelectField id={field.id} value={field.value} onChange={(v) => field.onChange(v ?? "")} options={categories.map((c) => ({ value: c.id, label: fmt.name(c) }))} placeholder={t("common.select")} />
          )}
        </FormField>
        <FormField control={form.control} name="amount" label={t("common.amount")} required>
          {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
        </FormField>
        <FormField control={form.control} name="accountId" label={t("expenses.paidFrom")} required>
          {(field) => (
            <SelectField id={field.id} value={field.value} onChange={(v) => field.onChange(v ?? "")} options={accounts.map((a) => ({ value: a.id, label: fmt.name(a) }))} />
          )}
        </FormField>
        <FormField control={form.control} name="date" label={t("common.date")} required>
          {(field) => <Input {...field} type="date" />}
        </FormField>
        <FormField control={form.control} name="paidTo" label={t("payments.paidTo")}>
          {(field) => <Input {...field} value={field.value ?? ""} />}
        </FormField>
        <FormField control={form.control} name="note" label={t("common.note")}>
          {(field) => <Input {...field} value={field.value ?? ""} />}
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

export function AddExpenseButton({ categories, accounts }: { categories: Category[]; accounts: AccountOption[] }) {
  const t = useTranslations("expenses");
  return (
    <FormDialog
      title={t("add")}
      trigger={
        <Button>
          <PlusIcon data-icon="inline-start" />
          {t("add")}
        </Button>
      }
    >
      {({ close }) => <ExpenseForm categories={categories} accounts={accounts} onDone={close} />}
    </FormDialog>
  );
}

export function EditExpenseButton({ categories, accounts, expense }: { categories: Category[]; accounts: AccountOption[]; expense: ExpenseRow }) {
  const t = useTranslations();
  return (
    <FormDialog
      title={`${t("common.edit")} ${expense.number}`}
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={t("common.edit")}>
          <PencilIcon />
        </Button>
      }
    >
      {({ close }) => <ExpenseForm categories={categories} accounts={accounts} expense={expense} onDone={close} />}
    </FormDialog>
  );
}

function OwnerForm({ accounts, type, onDone }: { accounts: AccountOption[]; type: "CAPITAL" | "DRAWING"; onDone: () => void }) {
  const t = useTranslations();
  const fmt = useFormat();
  const form = useForm<OwnerTxnInput>({
    resolver: zodResolver(ownerTxnSchema),
    defaultValues: { date: todayInput(), type, accountId: accounts.find((a) => a.isDefault)?.id ?? accounts[0]?.id ?? "", amount: 0, note: "" },
  });
  const { run, pending } = useAction(createOwnerTxn);
  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={form.handleSubmit((v) => run(v, { success: t("common.saved"), onSuccess: onDone, onError: (f) => void applyFieldErrors(form, f) }))}
    >
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <FormField control={form.control} name="amount" label={t("common.amount")} required>
          {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} autoFocus />}
        </FormField>
        <FormField control={form.control} name="date" label={t("common.date")} required>
          {(field) => <Input {...field} type="date" />}
        </FormField>
        <FormField control={form.control} name="accountId" label={t("common.account")} required className="sm:col-span-2">
          {(field) => <SelectField id={field.id} value={field.value} onChange={(v) => field.onChange(v ?? "")} options={accounts.map((a) => ({ value: a.id, label: fmt.name(a) }))} />}
        </FormField>
        <FormField control={form.control} name="note" label={t("common.note")} className="sm:col-span-2">
          {(field) => <Input {...field} value={field.value ?? ""} />}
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

export function OwnerTxnButton({ accounts, type }: { accounts: AccountOption[]; type: "CAPITAL" | "DRAWING" }) {
  const t = useTranslations("enums.ownerTxnType");
  return (
    <FormDialog
      title={t(type)}
      trigger={
        <Button variant={type === "CAPITAL" ? "default" : "outline"}>
          <PlusIcon data-icon="inline-start" />
          {t(type)}
        </Button>
      }
    >
      {({ close }) => <OwnerForm accounts={accounts} type={type} onDone={close} />}
    </FormDialog>
  );
}
