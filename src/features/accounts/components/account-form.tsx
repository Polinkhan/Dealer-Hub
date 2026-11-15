"use client";

import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { FormField } from "@/components/shared/form-field";
import { MoneyInput } from "@/components/shared/money-input";
import { SelectField } from "@/components/shared/select-field";
import { applyFieldErrors, useAction } from "@/hooks/use-action";
import { todayInput } from "@/lib/dates";
import { saveAccount } from "../actions";
import { accountSchema, type AccountInput } from "../schema";
import type { AccountRow } from "../service";

export function AccountForm({ account, onDone }: { account?: AccountRow; onDone: () => void }) {
  const t = useTranslations();
  const form = useForm<AccountInput>({
    resolver: zodResolver(accountSchema),
    defaultValues: {
      id: account?.id,
      name: account?.name ?? "",
      nameBn: account?.nameBn ?? "",
      type: account?.type ?? "BANK",
      bankName: account?.bankName ?? "",
      branch: account?.branch ?? "",
      accountNo: account?.accountNo ?? "",
      mobileProvider: account?.mobileProvider ?? "",
      mobileNo: account?.mobileNo ?? "",
      isDefault: account?.isDefault ?? false,
      isActive: account?.isActive ?? true,
      openingBalance: account?.openingBalance ?? 0,
      openingDate: account?.openingDate ?? todayInput(),
    },
  });
  const type = useWatch({ control: form.control, name: "type" });
  const { run, pending } = useAction(saveAccount);
  const typeOptions = (["CASH", "BANK", "MOBILE"] as const).map((v) => ({ value: v, label: t(`enums.accountType.${v}`) }));

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={form.handleSubmit((v) =>
        run(v, { success: t("common.saved"), onSuccess: onDone, onError: (f) => void applyFieldErrors(form, f) }),
      )}
    >
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <FormField control={form.control} name="name" label={t("common.name")} required>
          {(field) => <Input {...field} autoFocus />}
        </FormField>
        <FormField control={form.control} name="nameBn" label={t("common.nameBn")}>
          {(field) => <Input {...field} value={field.value ?? ""} />}
        </FormField>
        <FormField control={form.control} name="type" label={t("common.type")} required>
          {(field) => <SelectField id={field.id} value={field.value} onChange={(v) => field.onChange(v)} options={typeOptions} />}
        </FormField>
        <div className="hidden sm:block" />
        {type === "BANK" && (
          <>
            <FormField control={form.control} name="bankName" label={t("accounts.bankName")}>
              {(field) => <Input {...field} value={field.value ?? ""} />}
            </FormField>
            <FormField control={form.control} name="branch" label={t("accounts.branch")}>
              {(field) => <Input {...field} value={field.value ?? ""} />}
            </FormField>
            <FormField control={form.control} name="accountNo" label={t("accounts.accountNo")}>
              {(field) => <Input {...field} value={field.value ?? ""} />}
            </FormField>
          </>
        )}
        {type === "MOBILE" && (
          <>
            <FormField control={form.control} name="mobileProvider" label={t("accounts.provider")} description="bKash, Nagad, Rocket">
              {(field) => <Input {...field} value={field.value ?? ""} />}
            </FormField>
            <FormField control={form.control} name="mobileNo" label={t("accounts.mobileNo")}>
              {(field) => <Input {...field} value={field.value ?? ""} />}
            </FormField>
          </>
        )}
      </FieldGroup>
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <FormField control={form.control} name="openingBalance" label={t("common.openingBalance")} description={t("accounts.openingHint")}>
          {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} allowNegative />}
        </FormField>
        <FormField control={form.control} name="openingDate" label={t("accounts.openingDate")}>
          {(field) => <Input {...field} type="date" />}
        </FormField>
      </FieldGroup>
      <FieldGroup className="gap-3">
        <FormField control={form.control} name="isDefault" label={t("accounts.isDefault")} description={t("accounts.isDefaultHint")} orientation="horizontal">
          {({ value, onChange, ...field }) => <Switch id={field.id} checked={value} onCheckedChange={onChange} />}
        </FormField>
        {account && (
          <FormField control={form.control} name="isActive" label={t("common.active")} orientation="horizontal">
            {({ value, onChange, ...field }) => <Switch id={field.id} checked={value} onCheckedChange={onChange} />}
          </FormField>
        )}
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
