"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeftRightIcon, ClipboardListIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormDialog } from "@/components/shared/form-dialog";
import { FormError } from "@/components/shared/form-field";
import { LineItemsEditor } from "@/components/shared/line-items-editor";
import { SelectField } from "@/components/shared/select-field";
import type { ProductOption } from "@/features/products/service";
import { useAction } from "@/hooks/use-action";
import { useFormat } from "@/hooks/use-format";
import { todayInput } from "@/lib/dates";
import { createStockAdjustment, createStockTransfer } from "../actions";
import type { WarehouseOption } from "../service";

interface Props {
  products: ProductOption[];
  warehouses: WarehouseOption[];
}

function TransferForm({ products, warehouses, onDone }: Props & { onDone: () => void }) {
  const t = useTranslations();
  const fmt = useFormat();
  const [from, setFrom] = useState(warehouses[0]?.id ?? "");
  const [to, setTo] = useState(warehouses[1]?.id ?? "");
  const [date, setDate] = useState(todayInput());
  const [note, setNote] = useState("");
  const [items, setItems] = useState([{ productId: "", qty: 0 }]);
  const [error, setError] = useState<string>();
  const { run, pending } = useAction(createStockTransfer);
  const options = warehouses.map((w) => ({ value: w.id, label: fmt.name(w) }));

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field>
          <FieldLabel>{t("stock.fromWarehouse")}</FieldLabel>
          <SelectField value={from} onChange={(v) => setFrom(v ?? "")} options={options} />
        </Field>
        <Field>
          <FieldLabel>{t("stock.toWarehouse")}</FieldLabel>
          <SelectField value={to} onChange={(v) => setTo(v ?? "")} options={options} />
        </Field>
        <Field>
          <FieldLabel>{t("common.date")}</FieldLabel>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      <LineItemsEditor value={items} onChange={setItems} products={products} newLine={() => ({ productId: "", qty: 0 })} warehouseId={from} checkStock />
      <Field>
        <FieldLabel>{t("common.note")}</FieldLabel>
        <Input value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <FormError message={error} />
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onDone}>
          {t("common.cancel")}
        </Button>
        <Button
          disabled={pending}
          onClick={() => {
            const lines = items.filter((i) => i.productId && i.qty > 0);
            if (!lines.length) return setError(t("errors.noItems"));
            void run({ date, fromWarehouseId: from, toWarehouseId: to, items: lines, note }, { success: t("common.saved"), onSuccess: onDone });
          }}
        >
          {pending ? t("common.saving") : t("common.save")}
        </Button>
      </div>
    </div>
  );
}

type AdjType = "OPENING" | "DAMAGE" | "ADJUSTMENT";

function AdjustmentForm({ products, warehouses, onDone, showCost }: Props & { onDone: () => void; showCost: boolean }) {
  const t = useTranslations();
  const fmt = useFormat();
  const [type, setType] = useState<AdjType>("OPENING");
  const [warehouseId, setWarehouseId] = useState(warehouses.find((w) => w.isDefault)?.id ?? warehouses[0]?.id ?? "");
  const [date, setDate] = useState(todayInput());
  const [reason, setReason] = useState("");
  const [items, setItems] = useState([{ productId: "", qty: 0, unitCost: 0 }]);
  const [error, setError] = useState<string>();
  const { run, pending } = useAction(createStockAdjustment);

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field>
          <FieldLabel>{t("common.type")}</FieldLabel>
          <SelectField
            value={type}
            onChange={(v) => setType((v ?? "OPENING") as AdjType)}
            options={(["OPENING", "DAMAGE", "ADJUSTMENT"] as const).map((v) => ({ value: v, label: t(`enums.adjustmentType.${v}`) }))}
          />
        </Field>
        <Field>
          <FieldLabel>{t("common.warehouse")}</FieldLabel>
          <SelectField value={warehouseId} onChange={(v) => setWarehouseId(v ?? "")} options={warehouses.map((w) => ({ value: w.id, label: fmt.name(w) }))} />
        </Field>
        <Field>
          <FieldLabel>{t("common.date")}</FieldLabel>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      <FieldDescription>{t(`stock.adjustHint.${type}`)}</FieldDescription>
      <LineItemsEditor
        value={items}
        onChange={setItems}
        products={products}
        newLine={() => ({ productId: "", qty: 0, unitCost: 0 })}
        warehouseId={warehouseId}
        signedQty={type === "ADJUSTMENT"}
        checkStock={type === "DAMAGE"}
        priceFields={type === "OPENING" && showCost ? [{ key: "unitCost", label: t("stock.unitCost"), defaultFrom: "purchasePrice" }] : []}
        totalField={type === "OPENING" && showCost ? "unitCost" : undefined}
      />
      <Field>
        <FieldLabel>{t("returns.reason")}</FieldLabel>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <FormError message={error} />
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onDone}>
          {t("common.cancel")}
        </Button>
        <Button
          disabled={pending}
          onClick={() => {
            const lines = items.filter((i) => i.productId && i.qty !== 0);
            if (!lines.length) return setError(t("errors.noItems"));
            void run({ date, warehouseId, type, reason, items: lines }, { success: t("common.saved"), onSuccess: onDone });
          }}
        >
          {pending ? t("common.saving") : t("common.save")}
        </Button>
      </div>
    </div>
  );
}

export function NewTransferButton(props: Props) {
  const t = useTranslations("stock");
  return (
    <FormDialog
      title={t("newTransfer")}
      className="sm:max-w-3xl"
      trigger={
        <Button variant="outline">
          <ArrowLeftRightIcon data-icon="inline-start" />
          {t("newTransfer")}
        </Button>
      }
    >
      {({ close }) => <TransferForm {...props} onDone={close} />}
    </FormDialog>
  );
}

export function NewAdjustmentButton(props: Props & { showCost: boolean }) {
  const t = useTranslations("stock");
  return (
    <FormDialog
      title={t("newAdjustment")}
      className="sm:max-w-3xl"
      trigger={
        <Button variant="outline">
          <ClipboardListIcon data-icon="inline-start" />
          {t("newAdjustment")}
        </Button>
      }
    >
      {({ close }) => <AdjustmentForm {...props} onDone={close} />}
    </FormDialog>
  );
}
