"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { SaveIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FormField } from "@/components/shared/form-field";
import { LineItemsEditor } from "@/components/shared/line-items-editor";
import { MoneyInput } from "@/components/shared/money-input";
import { SelectField } from "@/components/shared/select-field";
import { PartyCombobox } from "@/features/parties/components/party-combobox";
import type { PartyOption } from "@/features/parties/service";
import { emptyPayment, PaymentFields } from "@/features/payments/components/payment-fields";
import { applyFieldErrors, useAction } from "@/hooks/use-action";
import { useFormat } from "@/hooks/use-format";
import { todayInput } from "@/lib/dates";
import { lineTotal } from "@/lib/money";
import { createDirectDelivery } from "../actions";
import { directDeliverySchema, type DirectDeliveryInput } from "../schema";
import { DocSummary } from "./doc-summary";
import type { SaleFormOptions } from "./sale-form";

const emptyLine = () => ({ productId: "", qty: 0, buyPrice: 0, sellPrice: 0 });

/** Goods go straight from the company's truck to the customer's site: one purchase + one memo. */
export function DirectDeliveryForm({ options }: { options: SaleFormOptions }) {
  const t = useTranslations();
  const fmt = useFormat();
  const router = useRouter();
  const [supplier, setSupplier] = useState<PartyOption | null>(null);
  const [customer, setCustomer] = useState<PartyOption | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const cash = options.accounts.find((a) => a.type === "CASH") ?? options.accounts[0];

  const form = useForm<DirectDeliveryInput>({
    resolver: zodResolver(directDeliverySchema),
    defaultValues: {
      date: todayInput(),
      supplierId: "",
      customerId: "",
      salesmanId: options.defaultSalesmanId,
      doNo: "",
      supplierInvoiceNo: "",
      items: [emptyLine()],
      discount: 0,
      transportCharge: 0,
      labourCharge: 0,
      transportCost: 0,
      labourCost: 0,
      costAccountId: cash?.id ?? null,
      deliveryAddress: "",
      vehicleNo: "",
      driverName: "",
      driverPhone: "",
      note: "",
      payment: emptyPayment(options.accounts),
      overrideCreditLimit: false,
    },
  });
  const [items, discount, transportCharge, labourCharge, transportCost, labourCost] = useWatch({
    control: form.control,
    name: ["items", "discount", "transportCharge", "labourCharge", "transportCost", "labourCost"],
  });
  const valid = items.filter((l) => l.productId);
  const buy = valid.reduce((s, l) => s + lineTotal(l.qty, l.buyPrice), 0);
  const sell = valid.reduce((s, l) => s + lineTotal(l.qty, l.sellPrice), 0);
  const saleTotal = sell - discount + transportCharge + labourCharge;
  const margin = sell - discount - buy - transportCost - labourCost;

  const { run, pending } = useAction(createDirectDelivery);
  const submit = (override: boolean) =>
    form.handleSubmit((values) =>
      run(
        {
          ...values,
          supplierId: supplier?.id ?? "",
          customerId: customer?.id ?? "",
          payment: values.payment && values.payment.amount > 0 ? values.payment : null,
          overrideCreditLimit: override,
        },
        {
          success: t("sales.savedMemo"),
          onSuccess: (d) => router.push(`/sales/${d.saleId}`),
          onError: (f) => {
            if (f.code === "creditLimitConfirm") {
              setConfirm(f.error);
              return true;
            }
            applyFieldErrors(form, f);
          },
        },
      ),
    );

  return (
    <form noValidate onSubmit={submit(false)} className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <div className="min-w-0 space-y-6">
        <Card>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <FormField control={form.control} name="supplierId" label={t("direct.from")} required>
              {(field) => (
                <PartyCombobox
                  id={field.id}
                  side="SUPPLIER"
                  value={supplier}
                  aria-invalid={field["aria-invalid"]}
                  onChange={(p) => {
                    setSupplier(p);
                    field.onChange(p?.id ?? "");
                  }}
                />
              )}
            </FormField>
            <FormField control={form.control} name="customerId" label={t("direct.to")} required>
              {(field) => (
                <PartyCombobox
                  id={field.id}
                  side="CUSTOMER"
                  value={customer}
                  aria-invalid={field["aria-invalid"]}
                  allowCreate={{ areas: options.areas, trusted: options.trusted }}
                  onChange={(p) => {
                    setCustomer(p);
                    field.onChange(p?.id ?? "");
                    if (p?.address && !form.getValues("deliveryAddress")) form.setValue("deliveryAddress", p.address);
                  }}
                />
              )}
            </FormField>
            <FieldGroup className="grid gap-4 sm:col-span-2 sm:grid-cols-4">
              <FormField control={form.control} name="date" label={t("common.date")} required>
                {(field) => <Input {...field} type="date" />}
              </FormField>
              <FormField control={form.control} name="doNo" label={t("purchases.doNo")}>
                {(field) => <Input {...field} value={field.value ?? ""} />}
              </FormField>
              <FormField control={form.control} name="supplierInvoiceNo" label={t("purchases.invoiceNo")}>
                {(field) => <Input {...field} value={field.value ?? ""} />}
              </FormField>
              <FormField control={form.control} name="salesmanId" label={t("sales.salesman")}>
                {(field) => (
                  <SelectField
                    id={field.id}
                    value={field.value}
                    onChange={field.onChange}
                    noneLabel={t("common.none")}
                    options={options.employees.map((e) => ({ value: e.id, label: fmt.name(e) }))}
                  />
                )}
              </FormField>
            </FieldGroup>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("sales.items")}</CardTitle>
            <CardDescription>{t("direct.itemsHint")}</CardDescription>
          </CardHeader>
          <CardContent>
            <FormField control={form.control} name="items">
              {(field) => (
                <LineItemsEditor
                  value={field.value}
                  onChange={field.onChange}
                  products={options.products}
                  newLine={emptyLine}
                  priceFields={[
                    { key: "buyPrice", label: t("purchases.buyRate"), defaultFrom: "purchasePrice" },
                    { key: "sellPrice", label: t("direct.sellRate"), defaultFrom: "salePrice" },
                  ]}
                  totalField="sellPrice"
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
              <FormField control={form.control} name="transportCharge" label={t("direct.chargeTransport")}>
                {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
              </FormField>
              <FormField control={form.control} name="labourCharge" label={t("direct.chargeLabour")}>
                {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
              </FormField>
              <FormField control={form.control} name="transportCost" label={t("purchases.transportCost")}>
                {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
              </FormField>
              <FormField control={form.control} name="labourCost" label={t("purchases.labourCost")}>
                {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
              </FormField>
              {transportCost + labourCost > 0 ? (
                <FormField control={form.control} name="costAccountId" label={t("purchases.costPaidFrom")}>
                  {(field) => (
                    <SelectField id={field.id} value={field.value} onChange={field.onChange} options={options.accounts.map((a) => ({ value: a.id, label: fmt.name(a) }))} />
                  )}
                </FormField>
              ) : (
                <div className="hidden sm:block" />
              )}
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
                {(field) => <Input {...field} value={field.value ?? ""} />}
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
                { label: t("direct.customerPays"), value: saleTotal, kind: "strong" },
                { label: t("direct.companyBill"), value: buy, kind: "muted" },
                ...(transportCost + labourCost ? [{ label: t("purchases.ourCosts"), value: transportCost + labourCost, kind: "muted" as const }] : []),
                { label: t("direct.margin"), value: margin, kind: "strong", separatorBefore: true, tone: margin < 0 ? "danger" : "success" },
              ]}
            />
            <FormField control={form.control} name="payment">
              {(field) =>
                field.value ? (
                  <div className="space-y-3 rounded-lg bg-muted/50 p-3">
                    <span className="text-sm font-medium">{t("sales.receivedNow")}</span>
                    <PaymentFields value={field.value} onChange={field.onChange} accounts={options.accounts} amountLabel={t("common.amount")} compact />
                  </div>
                ) : (
                  <span />
                )
              }
            </FormField>
            <Button type="submit" size="lg" className="w-full" disabled={pending}>
              <SaveIcon data-icon="inline-start" />
              {pending ? t("common.saving") : t("common.save")}
            </Button>
          </CardContent>
        </Card>
      </div>
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={t("sales.overLimitTitle")}
        description={confirm}
        confirmLabel={t("sales.saveAnyway")}
        destructive
        onConfirm={async () => {
          setConfirm(null);
          await submit(true)();
        }}
      />
    </form>
  );
}
