"use client";

import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { HandCoinsIcon, PencilIcon, PlusIcon, WalletIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { FormDialog } from "@/components/shared/form-dialog";
import { FormField } from "@/components/shared/form-field";
import { MoneyInput } from "@/components/shared/money-input";
import { SelectField } from "@/components/shared/select-field";
import type { AccountOption } from "@/features/accounts/service";
import { applyFieldErrors, useAction } from "@/hooks/use-action";
import { useFormat } from "@/hooks/use-format";
import { todayInput } from "@/lib/dates";
import { giveAdvance, paySalary, saveEmployee } from "../actions";
import { advanceSchema, employeeSchema, salarySchema, type AdvanceInput, type EmployeeInput, type SalaryInput } from "../schema";
import type { EmployeeRow, SalarySheetRow } from "../service";

type UserOption = { id: string; name: string; username: string };

function Actions({ pending, onCancel }: { pending: boolean; onCancel: () => void }) {
  const t = useTranslations("common");
  return (
    <div className="flex justify-end gap-2">
      <Button type="button" variant="outline" onClick={onCancel}>
        {t("cancel")}
      </Button>
      <Button type="submit" disabled={pending}>
        {pending ? t("saving") : t("save")}
      </Button>
    </div>
  );
}

function EmployeeForm({ employee, users, onDone }: { employee?: EmployeeRow; users: UserOption[]; onDone: () => void }) {
  const t = useTranslations();
  const form = useForm<EmployeeInput>({
    resolver: zodResolver(employeeSchema),
    defaultValues: {
      id: employee?.id,
      name: employee?.name ?? "",
      nameBn: employee?.nameBn ?? "",
      designation: employee?.designation ?? "",
      phone: employee?.phone ?? "",
      address: employee?.address ?? "",
      nidNo: employee?.nidNo ?? "",
      joinDate: employee?.joinDate ?? "",
      monthlySalary: employee?.monthlySalary ?? 0,
      userId: employee?.userId ?? null,
      isActive: employee?.isActive ?? true,
    },
  });
  const { run, pending } = useAction(saveEmployee);
  return (
    <form noValidate className="space-y-5" onSubmit={form.handleSubmit((v) => run(v, { success: t("common.saved"), onSuccess: onDone, onError: (f) => void applyFieldErrors(form, f) }))}>
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <FormField control={form.control} name="name" label={t("common.name")} required>
          {(field) => <Input {...field} autoFocus />}
        </FormField>
        <FormField control={form.control} name="nameBn" label={t("common.nameBn")}>
          {(field) => <Input {...field} value={field.value ?? ""} />}
        </FormField>
        <FormField control={form.control} name="designation" label={t("staff.designation")} description={t("staff.designationHint")}>
          {(field) => <Input {...field} value={field.value ?? ""} />}
        </FormField>
        <FormField control={form.control} name="phone" label={t("common.phone")}>
          {(field) => <Input {...field} value={field.value ?? ""} type="tel" />}
        </FormField>
        <FormField control={form.control} name="monthlySalary" label={t("staff.monthlySalary")}>
          {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
        </FormField>
        <FormField control={form.control} name="joinDate" label={t("staff.joinDate")}>
          {(field) => <Input {...field} value={field.value ?? ""} type="date" />}
        </FormField>
        <FormField control={form.control} name="nidNo" label={t("parties.nid")}>
          {(field) => <Input {...field} value={field.value ?? ""} />}
        </FormField>
        <FormField control={form.control} name="userId" label={t("staff.login")} description={t("staff.loginHint")}>
          {(field) => (
            <SelectField
              id={field.id}
              value={field.value}
              onChange={field.onChange}
              noneLabel={t("common.none")}
              options={users.map((u) => ({ value: u.id, label: u.name, hint: u.username }))}
            />
          )}
        </FormField>
        <FormField control={form.control} name="address" label={t("common.address")} className="sm:col-span-2">
          {(field) => <Input {...field} value={field.value ?? ""} />}
        </FormField>
      </FieldGroup>
      {employee && (
        <FormField control={form.control} name="isActive" label={t("common.active")} orientation="horizontal">
          {({ value, onChange, ...field }) => <Switch id={field.id} checked={value} onCheckedChange={onChange} />}
        </FormField>
      )}
      <Actions pending={pending} onCancel={onDone} />
    </form>
  );
}

export function EmployeeDialogButton({ employee, users }: { employee?: EmployeeRow; users: UserOption[] }) {
  const t = useTranslations();
  return (
    <FormDialog
      title={employee ? t("common.edit") : t("staff.add")}
      className="sm:max-w-2xl"
      trigger={
        employee ? (
          <Button variant="outline">
            <PencilIcon data-icon="inline-start" />
            {t("common.edit")}
          </Button>
        ) : (
          <Button>
            <PlusIcon data-icon="inline-start" />
            {t("staff.add")}
          </Button>
        )
      }
    >
      {({ close }) => <EmployeeForm employee={employee} users={users} onDone={close} />}
    </FormDialog>
  );
}

function AdvanceForm({ employeeId, accounts, onDone }: { employeeId: string; accounts: AccountOption[]; onDone: () => void }) {
  const t = useTranslations();
  const fmt = useFormat();
  const form = useForm<AdvanceInput>({
    resolver: zodResolver(advanceSchema),
    defaultValues: { employeeId, date: todayInput(), amount: 0, accountId: accounts.find((a) => a.type === "CASH")?.id ?? accounts[0]?.id ?? "", note: "" },
  });
  const { run, pending } = useAction(giveAdvance);
  return (
    <form noValidate className="space-y-5" onSubmit={form.handleSubmit((v) => run(v, { success: t("common.saved"), onSuccess: onDone, onError: (f) => void applyFieldErrors(form, f) }))}>
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <FormField control={form.control} name="amount" label={t("common.amount")} required>
          {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} autoFocus />}
        </FormField>
        <FormField control={form.control} name="date" label={t("common.date")} required>
          {(field) => <Input {...field} type="date" />}
        </FormField>
        <FormField control={form.control} name="accountId" label={t("expenses.paidFrom")} required className="sm:col-span-2">
          {(field) => <SelectField id={field.id} value={field.value} onChange={(v) => field.onChange(v ?? "")} options={accounts.map((a) => ({ value: a.id, label: fmt.name(a) }))} />}
        </FormField>
        <FormField control={form.control} name="note" label={t("common.note")} className="sm:col-span-2">
          {(field) => <Input {...field} value={field.value ?? ""} />}
        </FormField>
      </FieldGroup>
      <Actions pending={pending} onCancel={onDone} />
    </form>
  );
}

export function AdvanceButton({ employeeId, accounts }: { employeeId: string; accounts: AccountOption[] }) {
  const t = useTranslations("staff");
  return (
    <FormDialog
      title={t("giveAdvance")}
      trigger={
        <Button variant="outline">
          <HandCoinsIcon data-icon="inline-start" />
          {t("giveAdvance")}
        </Button>
      }
    >
      {({ close }) => <AdvanceForm employeeId={employeeId} accounts={accounts} onDone={close} />}
    </FormDialog>
  );
}

function SalaryForm({ row, month, accounts, onDone }: { row: SalarySheetRow; month: string; accounts: AccountOption[]; onDone: () => void }) {
  const t = useTranslations();
  const fmt = useFormat();
  const form = useForm<SalaryInput>({
    resolver: zodResolver(salarySchema),
    defaultValues: {
      employeeId: row.employeeId,
      month,
      date: todayInput(),
      basic: row.monthlySalary,
      bonus: 0,
      deduction: 0,
      advanceDeducted: Math.min(row.advanceBalance, row.monthlySalary),
      accountId: accounts.find((a) => a.type === "CASH")?.id ?? accounts[0]?.id ?? "",
      note: "",
    },
  });
  const [basic, bonus, deduction, advanceDeducted] = useWatch({ control: form.control, name: ["basic", "bonus", "deduction", "advanceDeducted"] });
  const net = basic + bonus - deduction - advanceDeducted;
  const { run, pending } = useAction(paySalary);
  return (
    <form noValidate className="space-y-5" onSubmit={form.handleSubmit((v) => run(v, { success: t("common.saved"), onSuccess: onDone, onError: (f) => void applyFieldErrors(form, f) }))}>
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <FormField control={form.control} name="basic" label={t("staff.basic")}>
          {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
        </FormField>
        <FormField control={form.control} name="bonus" label={t("staff.bonus")}>
          {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
        </FormField>
        <FormField control={form.control} name="deduction" label={t("staff.deduction")} description={t("staff.deductionHint")}>
          {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
        </FormField>
        <FormField
          control={form.control}
          name="advanceDeducted"
          label={t("staff.advanceDeducted")}
          description={t("staff.advanceOutstanding", { amount: fmt.money(row.advanceBalance) })}
        >
          {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
        </FormField>
        <FormField control={form.control} name="accountId" label={t("expenses.paidFrom")} required>
          {(field) => <SelectField id={field.id} value={field.value} onChange={(v) => field.onChange(v ?? "")} options={accounts.map((a) => ({ value: a.id, label: fmt.name(a) }))} />}
        </FormField>
        <FormField control={form.control} name="date" label={t("common.date")} required>
          {(field) => <Input {...field} type="date" />}
        </FormField>
      </FieldGroup>
      <div className="flex items-center justify-between rounded-lg bg-muted/50 p-3">
        <span className="text-sm">{t("staff.netPay")}</span>
        <span className={net < 0 ? "font-semibold text-destructive" : "font-semibold"}>{fmt.money(net)}</span>
      </div>
      <Actions pending={pending} onCancel={onDone} />
    </form>
  );
}

export function PaySalaryButton({ row, month, accounts }: { row: SalarySheetRow; month: string; accounts: AccountOption[] }) {
  const t = useTranslations("staff");
  const fmt = useFormat();
  return (
    <FormDialog
      title={t("paySalaryFor", { name: fmt.name(row), month })}
      trigger={
        <Button size="sm">
          <WalletIcon data-icon="inline-start" />
          {t("pay")}
        </Button>
      }
    >
      {({ close }) => <SalaryForm row={row} month={month} accounts={accounts} onDone={close} />}
    </FormDialog>
  );
}
