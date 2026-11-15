"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { AlertTriangleIcon, PrinterIcon, SaveIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FormField } from "@/components/shared/form-field";
import { LineItemsEditor } from "@/components/shared/line-items-editor";
import { MoneyInput } from "@/components/shared/money-input";
import { SelectField } from "@/components/shared/select-field";
import type { AccountOption } from "@/features/accounts/service";
import { PartyCombobox } from "@/features/parties/components/party-combobox";
import type { PartyOption } from "@/features/parties/service";
import { emptyPayment, PaymentFields } from "@/features/payments/components/payment-fields";
import type { ProductOption } from "@/features/products/service";
import type { EmployeeOption } from "@/features/staff/service";
import type { WarehouseOption } from "@/features/stock/service";
import { applyFieldErrors, useAction } from "@/hooks/use-action";
import { useFormat } from "@/hooks/use-format";
import { subTotal } from "@/lib/costing";
import { todayInput } from "@/lib/dates";
import { createSale, updateSale } from "../actions";
import { saleSchema, type SaleInput } from "../schema";
import { DocSummary } from "./doc-summary";

export interface SaleFormOptions {
  products: ProductOption[];
  warehouses: WarehouseOption[];
  accounts: AccountOption[];
  employees: EmployeeOption[];
  areas: Array<{ id: string; name: string; nameBn: string | null }>;
  /** May set credit terms when adding a customer inline. */
  trusted: boolean;
  /** Salesman pre-selected for staff who are also employees. */
  defaultSalesmanId: string | null;
}

interface SaleFormProps {
  options: SaleFormOptions;
  /** Present when editing. */
  initial?: { id: string; values: SaleInput; customer: PartyOption | null };
  /** Customer pre-selected from ?customer=. */
  presetCustomer?: PartyOption | null;
}

const emptyLine = () => ({ productId: "", qty: 0, unitPrice: 0 });

export function SaleForm({ options, initial, presetCustomer }: SaleFormProps) {
  const t = useTranslations();
  const fmt = useFormat();
  const router = useRouter();
  const editing = !!initial;
  const defaultWarehouse = options.warehouses.find((w) => w.isDefault) ?? options.warehouses[0];

  const [customer, setCustomer] = useState<PartyOption | null>(initial?.customer ?? presetCustomer ?? null);
  const [walkIn, setWalkIn] = useState(editing ? !initial.customer : false);
  const [confirmOverride, setConfirmOverride] = useState<{ message: string; print: boolean } | null>(null);

  const form = useForm<SaleInput>({
    resolver: zodResolver(saleSchema),
    defaultValues: initial?.values ?? {
      date: todayInput(),
      customerId: presetCustomer?.id ?? null,
      walkInName: "",
      walkInPhone: "",
      warehouseId: defaultWarehouse?.id ?? "",
      salesmanId: options.defaultSalesmanId,
      items: [emptyLine()],
      discount: 0,
      transportCharge: 0,
      labourCharge: 0,
      deliveryAddress: presetCustomer?.address ?? "",
      vehicleNo: "",
      driverName: "",
      driverPhone: "",
      note: "",
      payment: emptyPayment(options.accounts),
      overrideCreditLimit: false,
    },
  });

  const [items, discount, transportCharge, labourCharge, payment, warehouseId] = useWatch({
    control: form.control,
    name: ["items", "discount", "transportCharge", "labourCharge", "payment", "warehouseId"],
  });
  const sub = subTotal(items.filter((l) => l.productId));
  const total = sub - discount + transportCharge + labourCharge;
  const received = payment?.amount ?? 0;
  const previous = editing ? null : (customer?.balance ?? 0);
  const newBalance = (previous ?? 0) + total - (payment?.method === "CHEQUE" ? 0 : received);
  const overLimit = !!customer && customer.creditLimit > 0 && newBalance > customer.creditLimit;

  const { run: runCreate, pending: creating } = useAction(createSale);
  const { run: runUpdate, pending: updating } = useAction(updateSale);
  const pending = creating || updating;

  const submit = (print: boolean, override = false) =>
    form.handleSubmit(async (values) => {
      const input: SaleInput = {
        ...values,
        customerId: walkIn ? null : (customer?.id ?? null),
        payment: editing || !values.payment || values.payment.amount <= 0 ? null : values.payment,
        overrideCreditLimit: override,
      };
      const onError = (failure: { code?: string; error: string }) => {
        if (failure.code === "creditLimitConfirm") {
          setConfirmOverride({ message: failure.error, print });
          return true;
        }
        applyFieldErrors(form, failure as never);
        return false;
      };
      if (editing) {
        await runUpdate(
          { ...input, id: initial.id },
          { success: t("common.saved"), onError, onSuccess: () => router.push(print ? `/print/sale/${initial.id}?auto=1` : `/sales/${initial.id}`) },
        );
      } else {
        await runCreate(input, {
          success: t("sales.savedMemo"),
          onError,
          onSuccess: (data) => router.push(print ? `/print/sale/${data.id}?auto=1` : `/sales/${data.id}`),
        });
      }
    });

  const warehouseOptions = options.warehouses.map((w) => ({ value: w.id, label: fmt.name(w) }));
  const employeeOptions = options.employees.map((e) => ({ value: e.id, label: fmt.name(e) }));

  return (
    <form noValidate onSubmit={submit(false)} className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <div className="min-w-0 space-y-6">
        <Card>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium">{t("common.customer")}</span>
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <Switch
                  checked={walkIn}
                  onCheckedChange={(on) => {
                    setWalkIn(on);
                    if (on) setCustomer(null);
                  }}
                  disabled={editing && !!initial?.customer}
                />
                {t("sales.walkIn")}
              </label>
            </div>
            {walkIn ? (
              <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <FormField control={form.control} name="walkInName" label={t("sales.walkInName")}>
                  {(field) => <Input {...field} value={field.value ?? ""} />}
                </FormField>
                <FormField control={form.control} name="walkInPhone" label={t("common.phone")}>
                  {(field) => <Input {...field} value={field.value ?? ""} type="tel" />}
                </FormField>
              </FieldGroup>
            ) : (
              <PartyCombobox
                side="CUSTOMER"
                value={customer}
                onChange={(c) => {
                  setCustomer(c);
                  form.setValue("customerId", c?.id ?? null);
                  if (c?.address && !form.getValues("deliveryAddress")) form.setValue("deliveryAddress", c.address);
                }}
                placeholder={t("sales.chooseCustomer")}
                allowCreate={{ areas: options.areas, trusted: options.trusted }}
              />
            )}
            <FieldGroup className="grid gap-4 sm:grid-cols-3">
              <FormField control={form.control} name="date" label={t("common.date")} required>
                {(field) => <Input {...field} type="date" />}
              </FormField>
              <FormField control={form.control} name="warehouseId" label={t("common.warehouse")} required>
                {(field) => <SelectField id={field.id} value={field.value} onChange={(v) => field.onChange(v ?? "")} options={warehouseOptions} />}
              </FormField>
              <FormField control={form.control} name="salesmanId" label={t("sales.salesman")}>
                {(field) => (
                  <SelectField id={field.id} value={field.value} onChange={field.onChange} options={employeeOptions} noneLabel={t("common.none")} />
                )}
              </FormField>
            </FieldGroup>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("sales.items")}</CardTitle>
          </CardHeader>
          <CardContent>
            <FormField control={form.control} name="items">
              {(field) => (
                <LineItemsEditor
                  value={field.value}
                  onChange={field.onChange}
                  products={options.products}
                  newLine={emptyLine}
                  priceFields={[{ key: "unitPrice", label: t("common.rate"), defaultFrom: "salePrice" }]}
                  totalField="unitPrice"
                  warehouseId={warehouseId}
                  checkStock
                  errors={form.formState.errors.items}
                />
              )}
            </FormField>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("sales.chargesAndDelivery")}</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup className="grid gap-4 sm:grid-cols-3">
              <FormField control={form.control} name="discount" label={t("sales.discount")}>
                {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
              </FormField>
              <FormField control={form.control} name="transportCharge" label={t("sales.transportCharge")}>
                {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
              </FormField>
              <FormField control={form.control} name="labourCharge" label={t("sales.labourCharge")}>
                {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
              </FormField>
              <FormField control={form.control} name="deliveryAddress" label={t("sales.deliveryAddress")} className="sm:col-span-3">
                {(field) => <Input {...field} value={field.value ?? ""} />}
              </FormField>
              <FormField control={form.control} name="vehicleNo" label={t("sales.vehicleNo")}>
                {(field) => <Input {...field} value={field.value ?? ""} />}
              </FormField>
              <FormField control={form.control} name="driverName" label={t("sales.driverName")}>
                {(field) => <Input {...field} value={field.value ?? ""} />}
              </FormField>
              <FormField control={form.control} name="driverPhone" label={t("sales.driverPhone")}>
                {(field) => <Input {...field} value={field.value ?? ""} type="tel" />}
              </FormField>
              <FormField control={form.control} name="note" label={t("common.note")} className="sm:col-span-3">
                {(field) => <Textarea {...field} value={field.value ?? ""} rows={2} />}
              </FormField>
            </FieldGroup>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <Card>
          <CardHeader>
            <CardTitle>{t("sales.summary")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <DocSummary
              rows={[
                { label: t("common.subtotal"), value: sub },
                ...(discount ? [{ label: t("sales.discount"), value: discount, kind: "minus" as const }] : []),
                ...(transportCharge ? [{ label: t("sales.transportCharge"), value: transportCharge }] : []),
                ...(labourCharge ? [{ label: t("sales.labourCharge"), value: labourCharge }] : []),
                { label: t("common.total"), value: total, kind: "strong", separatorBefore: true },
                ...(previous !== null && customer
                  ? [
                      { label: t("sales.previousBalance"), value: previous, kind: "muted" as const, separatorBefore: true },
                      { label: t("sales.receivedNow"), value: received, kind: "minus" as const },
                      { label: t("sales.newBalance"), value: newBalance, kind: "strong" as const, tone: newBalance > 0 ? ("danger" as const) : undefined },
                    ]
                  : []),
              ]}
            />
            {!editing && (
              <FormField control={form.control} name="payment">
                {(field) =>
                  field.value ? (
                    <div className="space-y-3 rounded-lg bg-muted/50 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium">{t("sales.receivedNow")}</span>
                        <Button type="button" variant="link" size="xs" onClick={() => field.onChange({ ...field.value!, amount: total })}>
                          {t("sales.fullAmount")}
                        </Button>
                      </div>
                      <PaymentFields value={field.value} onChange={field.onChange} accounts={options.accounts} amountLabel={t("common.amount")} compact />
                    </div>
                  ) : (
                    <span />
                  )
                }
              </FormField>
            )}
            {overLimit && (
              <p className="flex gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
                {t("sales.overLimit", { limit: fmt.money(customer!.creditLimit, { decimals: false }) })}
              </p>
            )}
            {walkIn && !editing && received < total && total > 0 && (
              <p className="rounded-lg bg-warning/15 p-3 text-sm">{t("errors.walkInMustPayFull")}</p>
            )}
            <div className="grid gap-2">
              <Button type="submit" size="lg" disabled={pending}>
                <SaveIcon data-icon="inline-start" />
                {pending ? t("common.saving") : t("common.save")}
              </Button>
              <Button type="button" variant="outline" size="lg" disabled={pending} onClick={submit(true)}>
                <PrinterIcon data-icon="inline-start" />
                {t("common.saveAndPrint")}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={!!confirmOverride}
        onOpenChange={(o) => !o && setConfirmOverride(null)}
        title={t("sales.overLimitTitle")}
        description={confirmOverride?.message}
        confirmLabel={t("sales.saveAnyway")}
        destructive
        onConfirm={async () => {
          const print = confirmOverride?.print ?? false;
          setConfirmOverride(null);
          await submit(print, true)();
        }}
      />
    </form>
  );
}
