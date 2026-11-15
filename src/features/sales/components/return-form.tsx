"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { SaveIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/shared/form-field";
import { LineItemsEditor } from "@/components/shared/line-items-editor";
import { SelectField } from "@/components/shared/select-field";
import { createPurchaseReturn } from "@/features/purchases/actions";
import { PartyCombobox } from "@/features/parties/components/party-combobox";
import type { PartyOption } from "@/features/parties/service";
import { emptyPayment, PaymentFields } from "@/features/payments/components/payment-fields";
import type { InlinePaymentInput } from "@/features/payments/schema";
import { useAction } from "@/hooks/use-action";
import { useFormat } from "@/hooks/use-format";
import { subTotal } from "@/lib/costing";
import { todayInput } from "@/lib/dates";
import { createSaleReturn } from "../actions";
import { DocSummary } from "./doc-summary";
import type { SaleFormOptions } from "./sale-form";

export interface ReturnSource {
  /** Memo or purchase id. */
  id: string;
  number: string;
  party: { id: string; name: string } | null;
  warehouseId: string | null;
  items: Array<{ productId: string; unitPrice: number; max: number }>;
}

interface ReturnFormProps {
  side: "SALE" | "PURCHASE";
  options: SaleFormOptions;
  source: ReturnSource | null;
  /** Party option for the source (so the balance shows). */
  sourceParty: PartyOption | null;
}

type Line = { productId: string; qty: number; unitPrice: number };

/**
 * Goods coming back. Against a memo/purchase the products and maximum
 * quantities are fixed; without one, pick the party and any products.
 */
export function ReturnForm({ side, options, source, sourceParty }: ReturnFormProps) {
  const t = useTranslations();
  const fmt = useFormat();
  const router = useRouter();
  const isSale = side === "SALE";
  const [party, setParty] = useState<PartyOption | null>(sourceParty);
  const [date, setDate] = useState(todayInput());
  const [warehouseId, setWarehouseId] = useState(source?.warehouseId ?? options.warehouses.find((w) => w.isDefault)?.id ?? options.warehouses[0]?.id ?? "");
  const [items, setItems] = useState<Line[]>(
    source ? source.items.map((i) => ({ productId: i.productId, qty: 0, unitPrice: i.unitPrice })) : [{ productId: "", qty: 0, unitPrice: 0 }],
  );
  const [note, setNote] = useState("");
  const [refund, setRefund] = useState<InlinePaymentInput>(emptyPayment(options.accounts));
  const [error, setError] = useState<string>();
  const { run: runSale, pending: p1 } = useAction(createSaleReturn);
  const { run: runPurchase, pending: p2 } = useAction(createPurchaseReturn);
  const total = subTotal(items.filter((l) => l.productId));
  const maxQty = source ? Object.fromEntries(source.items.map((i) => [i.productId, i.max])) : undefined;

  const save = async () => {
    setError(undefined);
    const lines = items.filter((l) => l.productId && l.qty > 0);
    if (lines.length === 0) return setError(t("errors.noItems"));
    const common = { date, warehouseId, items: lines, note, refund: refund.amount > 0 ? refund : null };
    const listHref = isSale ? "/sales/returns" : "/purchases/returns";
    if (isSale) {
      await runSale({ ...common, saleId: source?.id ?? null, customerId: source ? null : (party?.id ?? null) }, { success: t("common.saved"), onSuccess: () => router.push(listHref) });
    } else {
      if (!party) return setError(t("returns.choosePartyFirst"));
      await runPurchase({ ...common, purchaseId: source?.id ?? null, supplierId: party.id }, { success: t("common.saved"), onSuccess: () => router.push(listHref) });
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <div className="min-w-0 space-y-6">
        <Card>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <Field className="sm:col-span-3">
              <FieldLabel>{isSale ? t("common.customer") : t("common.supplier")}</FieldLabel>
              {source ? (
                <p className="text-sm">
                  <span className="font-medium">{source.party?.name ?? t("sales.walkIn")}</span>
                  <span className="text-muted-foreground"> · {t("returns.against", { number: source.number })}</span>
                </p>
              ) : (
                <PartyCombobox side={isSale ? "CUSTOMER" : "SUPPLIER"} value={party} onChange={setParty} />
              )}
            </Field>
            <Field>
              <FieldLabel>{t("common.date")}</FieldLabel>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>{isSale ? t("returns.backInto") : t("returns.sendFrom")}</FieldLabel>
              <SelectField value={warehouseId} onChange={(v) => setWarehouseId(v ?? "")} options={options.warehouses.map((w) => ({ value: w.id, label: fmt.name(w) }))} />
            </Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("sales.items")}</CardTitle>
          </CardHeader>
          <CardContent>
            <LineItemsEditor
              value={items}
              onChange={setItems}
              products={options.products}
              newLine={() => ({ productId: "", qty: 0, unitPrice: 0 })}
              priceFields={[{ key: "unitPrice", label: t("common.rate"), defaultFrom: isSale ? "salePrice" : "purchasePrice" }]}
              totalField="unitPrice"
              warehouseId={warehouseId}
              checkStock={!isSale}
              maxQty={maxQty}
              productIds={source ? source.items.map((i) => i.productId) : undefined}
            />
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <Field>
              <FieldLabel>{t("returns.reason")}</FieldLabel>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
            </Field>
          </CardContent>
        </Card>
      </div>
      <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <Card>
          <CardHeader>
            <CardTitle>{t("sales.summary")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <DocSummary rows={[{ label: isSale ? t("returns.creditToCustomer") : t("returns.debitToSupplier"), value: total, kind: "strong" }]} />
            <div className="space-y-3 rounded-lg bg-muted/50 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">{isSale ? t("returns.refundNow") : t("returns.receivedNow")}</span>
                <Button type="button" variant="link" size="xs" onClick={() => setRefund({ ...refund, amount: total })}>
                  {t("sales.fullAmount")}
                </Button>
              </div>
              <PaymentFields value={refund} onChange={setRefund} accounts={options.accounts} amountLabel={t("common.amount")} compact />
              <p className="text-xs text-muted-foreground">{isSale ? t("returns.refundHint") : t("returns.receivedHint")}</p>
            </div>
            <FormError message={error} />
            <Button size="lg" className="w-full" disabled={p1 || p2} onClick={save}>
              <SaveIcon data-icon="inline-start" />
              {p1 || p2 ? t("common.saving") : t("common.save")}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
