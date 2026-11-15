"use client";

import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { PencilIcon, PlusIcon, TargetIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormDialog } from "@/components/shared/form-dialog";
import { FormField } from "@/components/shared/form-field";
import { MoneyInput } from "@/components/shared/money-input";
import { QtyInput } from "@/components/shared/qty-input";
import { SelectField } from "@/components/shared/select-field";
import type { AccountOption } from "@/features/accounts/service";
import { applyFieldErrors, useAction } from "@/hooks/use-action";
import { useFormat } from "@/hooks/use-format";
import { monthRange, todayInput } from "@/lib/dates";
import { createIncentive, saveTarget } from "../actions";
import { incentiveSchema, targetSchema, type IncentiveInput, type TargetInput } from "../schema";
import type { TargetRow } from "../service";

type Named = { id: string; name: string; nameBn: string | null };

export interface IncentiveFormOptions {
  suppliers: Named[];
  products: Named[];
  categories: Named[];
  accounts: AccountOption[];
  targets: Array<{ id: string; title: string; supplierId: string }>;
}

function FormButtons({ pending, onCancel }: { pending: boolean; onCancel: () => void }) {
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

function TargetForm({ options, target, onDone }: { options: IncentiveFormOptions; target?: TargetRow; onDone: () => void }) {
  const t = useTranslations();
  const fmt = useFormat();
  const month = monthRange(todayInput().slice(0, 7));
  const form = useForm<TargetInput>({
    resolver: zodResolver(targetSchema),
    defaultValues: {
      id: target?.id,
      supplierId: target?.supplierId ?? options.suppliers[0]?.id ?? "",
      title: target?.title ?? "",
      periodStart: target?.periodStart ?? month.from,
      periodEnd: target?.periodEnd ?? month.to,
      metric: target?.metric ?? "QUANTITY",
      targetValue: target?.targetValue ?? 0,
      productId: target?.productId ?? null,
      categoryId: target?.categoryId ?? null,
      rewardNote: target?.rewardNote ?? "",
    },
  });
  const metric = useWatch({ control: form.control, name: "metric" });
  const { run, pending } = useAction(saveTarget);
  const named = (rows: Named[]) => rows.map((r) => ({ value: r.id, label: fmt.name(r) }));
  return (
    <form noValidate className="space-y-5" onSubmit={form.handleSubmit((v) => run(v, { success: t("common.saved"), onSuccess: onDone, onError: (f) => void applyFieldErrors(form, f) }))}>
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <FormField control={form.control} name="title" label={t("incentives.targetTitle")} required className="sm:col-span-2">
          {(field) => <Input {...field} placeholder={t("incentives.targetTitleHint")} autoFocus />}
        </FormField>
        <FormField control={form.control} name="supplierId" label={t("common.supplier")} required>
          {(field) => <SelectField id={field.id} value={field.value} onChange={(v) => field.onChange(v ?? "")} options={named(options.suppliers)} />}
        </FormField>
        <FormField control={form.control} name="metric" label={t("incentives.metric")}>
          {(field) => (
            <SelectField
              id={field.id}
              value={field.value}
              onChange={(v) => field.onChange(v ?? "QUANTITY")}
              options={(["QUANTITY", "AMOUNT"] as const).map((m) => ({ value: m, label: t(`enums.targetMetric.${m}`) }))}
            />
          )}
        </FormField>
        <FormField control={form.control} name="periodStart" label={t("common.from")} required>
          {(field) => <Input {...field} type="date" />}
        </FormField>
        <FormField control={form.control} name="periodEnd" label={t("common.to")} required>
          {(field) => <Input {...field} type="date" />}
        </FormField>
        <FormField control={form.control} name="targetValue" label={t("incentives.targetValue")} required>
          {(field) =>
            metric === "QUANTITY" ? (
              <QtyInput id={field.id} value={field.value} onChange={field.onChange} />
            ) : (
              <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />
            )
          }
        </FormField>
        <FormField control={form.control} name="productId" label={t("incentives.onlyProduct")}>
          {(field) => <SelectField id={field.id} value={field.value} onChange={field.onChange} options={named(options.products)} noneLabel={t("incentives.allProducts")} />}
        </FormField>
        <FormField control={form.control} name="categoryId" label={t("incentives.onlyCategory")}>
          {(field) => <SelectField id={field.id} value={field.value} onChange={field.onChange} options={named(options.categories)} noneLabel={t("incentives.allProducts")} />}
        </FormField>
        <FormField control={form.control} name="rewardNote" label={t("incentives.reward")} description={t("incentives.rewardHint")}>
          {(field) => <Input {...field} value={field.value ?? ""} />}
        </FormField>
      </FieldGroup>
      <FormButtons pending={pending} onCancel={onDone} />
    </form>
  );
}

export function TargetDialogButton({ options, target }: { options: IncentiveFormOptions; target?: TargetRow }) {
  const t = useTranslations();
  return (
    <FormDialog
      title={target ? t("common.edit") : t("incentives.addTarget")}
      className="sm:max-w-2xl"
      trigger={
        target ? (
          <Button variant="ghost" size="icon-sm" aria-label={t("common.edit")}>
            <PencilIcon />
          </Button>
        ) : (
          <Button>
            <TargetIcon data-icon="inline-start" />
            {t("incentives.addTarget")}
          </Button>
        )
      }
    >
      {({ close }) => <TargetForm options={options} target={target} onDone={close} />}
    </FormDialog>
  );
}

function IncentiveForm({ options, onDone }: { options: IncentiveFormOptions; onDone: () => void }) {
  const t = useTranslations();
  const fmt = useFormat();
  const form = useForm<IncentiveInput>({
    resolver: zodResolver(incentiveSchema),
    defaultValues: {
      supplierId: options.suppliers[0]?.id ?? "",
      date: todayInput(),
      type: "COMMISSION",
      periodLabel: "",
      amount: 0,
      settlement: "LEDGER_CREDIT",
      accountId: options.accounts.find((a) => a.type === "BANK")?.id ?? options.accounts[0]?.id ?? null,
      targetId: null,
      note: "",
    },
  });
  const [settlement, supplierId] = useWatch({ control: form.control, name: ["settlement", "supplierId"] });
  const { run, pending } = useAction(createIncentive);
  return (
    <form noValidate className="space-y-5" onSubmit={form.handleSubmit((v) => run(v, { success: t("common.saved"), onSuccess: onDone, onError: (f) => void applyFieldErrors(form, f) }))}>
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <FormField control={form.control} name="supplierId" label={t("common.supplier")} required>
          {(field) => (
            <SelectField id={field.id} value={field.value} onChange={(v) => field.onChange(v ?? "")} options={options.suppliers.map((s) => ({ value: s.id, label: fmt.name(s) }))} />
          )}
        </FormField>
        <FormField control={form.control} name="type" label={t("common.type")}>
          {(field) => (
            <SelectField
              id={field.id}
              value={field.value}
              onChange={(v) => field.onChange(v ?? "COMMISSION")}
              options={(["COMMISSION", "TARGET_BONUS", "OTHER"] as const).map((v) => ({ value: v, label: t(`enums.incentiveType.${v}`) }))}
            />
          )}
        </FormField>
        <FormField control={form.control} name="amount" label={t("common.amount")} required>
          {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
        </FormField>
        <FormField control={form.control} name="date" label={t("common.date")} required>
          {(field) => <Input {...field} type="date" />}
        </FormField>
        <FormField control={form.control} name="periodLabel" label={t("incentives.period")} description={t("incentives.periodHint")}>
          {(field) => <Input {...field} value={field.value ?? ""} />}
        </FormField>
        <FormField control={form.control} name="targetId" label={t("incentives.forTarget")}>
          {(field) => (
            <SelectField
              id={field.id}
              value={field.value}
              onChange={field.onChange}
              noneLabel={t("common.none")}
              options={options.targets.filter((tg) => tg.supplierId === supplierId).map((tg) => ({ value: tg.id, label: tg.title }))}
            />
          )}
        </FormField>
        <FormField control={form.control} name="settlement" label={t("incentives.settlement")} className="sm:col-span-2">
          {(field) => (
            <SelectField
              id={field.id}
              value={field.value}
              onChange={(v) => field.onChange(v ?? "LEDGER_CREDIT")}
              options={(["LEDGER_CREDIT", "MONEY_RECEIVED"] as const).map((v) => ({ value: v, label: t(`enums.incentiveSettlement.${v}`) }))}
            />
          )}
        </FormField>
        {settlement === "MONEY_RECEIVED" && (
          <FormField control={form.control} name="accountId" label={t("incentives.receivedInto")} className="sm:col-span-2">
            {(field) => <SelectField id={field.id} value={field.value} onChange={field.onChange} options={options.accounts.map((a) => ({ value: a.id, label: fmt.name(a) }))} />}
          </FormField>
        )}
        <FormField control={form.control} name="note" label={t("common.note")} className="sm:col-span-2">
          {(field) => <Input {...field} value={field.value ?? ""} />}
        </FormField>
      </FieldGroup>
      <FormButtons pending={pending} onCancel={onDone} />
    </form>
  );
}

export function AddIncentiveButton({ options }: { options: IncentiveFormOptions }) {
  const t = useTranslations("incentives");
  return (
    <FormDialog
      title={t("add")}
      className="sm:max-w-2xl"
      trigger={
        <Button>
          <PlusIcon data-icon="inline-start" />
          {t("add")}
        </Button>
      }
    >
      {({ close }) => <IncentiveForm options={options} onDone={close} />}
    </FormDialog>
  );
}
