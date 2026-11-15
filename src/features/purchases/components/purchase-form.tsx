"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { SaveIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormError, FormField } from "@/components/shared/form-field";
import { LineItemsEditor } from "@/components/shared/line-items-editor";
import { MoneyInput } from "@/components/shared/money-input";
import { SelectField } from "@/components/shared/select-field";
import { PartyCombobox } from "@/features/parties/components/party-combobox";
import type { PartyOption } from "@/features/parties/service";
import { emptyPayment, PaymentFields } from "@/features/payments/components/payment-fields";
import { DocSummary } from "@/features/sales/components/doc-summary";
import type { SaleFormOptions } from "@/features/sales/components/sale-form";
import { applyFieldErrors, useAction } from "@/hooks/use-action";
import { useFormat } from "@/hooks/use-format";
import { subTotal } from "@/lib/costing";
import { todayInput } from "@/lib/dates";
import { createPurchase, updatePurchase } from "../actions";
import { purchaseSchema, type PurchaseInput } from "../schema";

interface PurchaseFormProps {
  options: SaleFormOptions;
  initial?: { id: string; values: PurchaseInput; supplier: PartyOption | null };
  presetSupplier?: PartyOption | null;
}

const emptyLine = () => ({ productId: "", qty: 0, unitPrice: 0 });

export function PurchaseForm({ options, initial, presetSupplier }: PurchaseFormProps) {
  const t = useTranslations();
  const fmt = useFormat();
  const router = useRouter();
  const editing = !!initial;
  const [supplier, setSupplier] = useState<PartyOption | null>(initial?.supplier ?? presetSupplier ?? null);
  const defaultWarehouse = options.warehouses.find((w) => w.isDefault) ?? options.warehouses[0];
  const cashAccount = options.accounts.find((a) => a.type === "CASH") ?? options.accounts[0];
  const bankAccount = options.accounts.find((a) => a.type === "BANK") ?? options.accounts[0];

  const form = useForm<PurchaseInput>({
    resolver: zodResolver(purchaseSchema),
    defaultValues: initial?.values ?? {
      date: todayInput(),
      supplierId: presetSupplier?.id ?? "",
      warehouseId: defaultWarehouse?.id ?? "",
      supplierInvoiceNo: "",
      doNo: "",
      vehicleNo: "",
      driverName: "",
      driverPhone: "",
      items: [emptyLine()],
      discount: 0,
      transportCost: 0,
      labourCost: 0,
      costAccountId: cashAccount?.id ?? null,
      note: "",
      // Payments to the company usually go from the bank.
      payment: { ...emptyPayment(options.accounts), accountId: bankAccount?.id ?? "", method: bankAccount?.type === "BANK" ? "BANK_TRANSFER" : "CASH" },
    },
  });
  const [items, discount, transportCost, labourCost, payment, warehouseId] = useWatch({
    control: form.control,
    name: ["items", "discount", "transportCost", "labourCost", "payment", "warehouseId"],
  });
  const sub = subTotal(items.filter((l) => l.productId));
  const total = sub - discount;
  const extra = transportCost + labourCost;
  const paid = payment?.method === "CHEQUE" ? 0 : (payment?.amount ?? 0);
  const previous = editing ? null : (supplier?.balance ?? 0);

  const { run: runCreate, pending: creating } = useAction(createPurchase);
  const { run: runUpdate, pending: updating } = useAction(updatePurchase);

  return (
    <form
      noValidate
      className="grid gap-6 lg:grid-cols-[1fr_22rem]"
      onSubmit={form.handleSubmit((values) => {
        const input: PurchaseInput = {
          ...values,
          supplierId: supplier?.id ?? "",
          payment: editing || !values.payment || values.payment.amount <= 0 ? null : values.payment,
        };
        const onError = (f: Parameters<typeof applyFieldErrors>[1]) => void applyFieldErrors(form, f);
        return editing
          ? runUpdate({ ...input, id: initial.id }, { success: t("common.saved"), onError, onSuccess: () => router.push(`/purchases/${initial.id}`) })
          : runCreate(input, { success: t("common.saved"), onError, onSuccess: (d) => router.push(`/purchases/${d.id}`) });
      })}
    >
      <div className="min-w-0 space-y-6">
        <Card>
          <CardContent className="space-y-4">
            <FormField control={form.control} name="supplierId" label={t("common.supplier")} required>
              {(field) => (
                <PartyCombobox
                  id={field.id}
                  side="SUPPLIER"
                  value={supplier}
                  aria-invalid={field["aria-invalid"]}
                  onChange={(s) => {
                    setSupplier(s);
                    field.onChange(s?.id ?? "");
                  }}
                  placeholder={t("purchases.chooseSupplier")}
                />
              )}
            </FormField>
            <FieldGroup className="grid gap-4 sm:grid-cols-3">
              <FormField control={form.control} name="date" label={t("common.date")} required>
                {(field) => <Input {...field} type="date" />}
              </FormField>
              <FormField control={form.control} name="warehouseId" label={t("purchases.receivedAt")} required>
                {(field) => (
                  <SelectField
                    id={field.id}
                    value={field.value}
                    onChange={(v) => field.onChange(v ?? "")}
                    options={options.warehouses.map((w) => ({ value: w.id, label: fmt.name(w) }))}
                  />
                )}
              </FormField>
              <FormField control={form.control} name="doNo" label={t("purchases.doNo")}>
                {(field) => <Input {...field} value={field.value ?? ""} />}
              </FormField>
              <FormField control={form.control} name="supplierInvoiceNo" label={t("purchases.invoiceNo")}>
                {(field) => <Input {...field} value={field.value ?? ""} />}
              </FormField>
              <FormField control={form.control} name="vehicleNo" label={t("sales.vehicleNo")}>
                {(field) => <Input {...field} value={field.value ?? ""} />}
              </FormField>
              <FormField control={form.control} name="driverName" label={t("sales.driverName")}>
                {(field) => <Input {...field} value={field.value ?? ""} />}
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
                  priceFields={[{ key: "unitPrice", label: t("purchases.buyRate"), defaultFrom: "purchasePrice" }]}
                  totalField="unitPrice"
                  warehouseId={warehouseId}
                  errors={form.formState.errors.items}
                />
              )}
            </FormField>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("purchases.costs")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <FieldGroup className="grid gap-4 sm:grid-cols-3">
              <FormField control={form.control} name="discount" label={t("sales.discount")}>
                {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
              </FormField>
              <FormField control={form.control} name="transportCost" label={t("purchases.transportCost")}>
                {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
              </FormField>
              <FormField control={form.control} name="labourCost" label={t("purchases.labourCost")}>
                {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
              </FormField>
              {extra > 0 && (
                <FormField control={form.control} name="costAccountId" label={t("purchases.costPaidFrom")} className="sm:col-span-3">
                  {(field) => (
                    <SelectField
                      id={field.id}
                      value={field.value}
                      onChange={field.onChange}
                      options={options.accounts.map((a) => ({ value: a.id, label: fmt.name(a) }))}
                    />
                  )}
                </FormField>
              )}
            </FieldGroup>
            <p className="text-xs text-muted-foreground">{t("purchases.landedHint")}</p>
            <FormField control={form.control} name="note" label={t("common.note")}>
              {(field) => <Textarea {...field} value={field.value ?? ""} rows={2} />}
            </FormField>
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
                { label: t("purchases.payableTotal"), value: total, kind: "strong", separatorBefore: true },
                ...(extra ? [{ label: t("purchases.ourCosts"), value: extra, kind: "muted" as const }] : []),
                ...(previous !== null && supplier
                  ? [
                      { label: t("purchases.previousBalance"), value: -previous, kind: "muted" as const, separatorBefore: true },
                      { label: t("purchases.paidNow"), value: paid, kind: "minus" as const },
                      { label: t("purchases.weOweAfter"), value: -previous + total - paid, kind: "strong" as const },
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
                        <span className="text-sm font-medium">{t("purchases.paidNow")}</span>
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
            <FormError message={form.formState.errors.root?.message} />
            <Button type="submit" size="lg" className="w-full" disabled={creating || updating}>
              <SaveIcon data-icon="inline-start" />
              {creating || updating ? t("common.saving") : t("common.save")}
            </Button>
          </CardContent>
        </Card>
      </div>
    </form>
  );
}
