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
import { QtyInput } from "@/components/shared/qty-input";
import { SelectField } from "@/components/shared/select-field";
import { applyFieldErrors, useAction } from "@/hooks/use-action";
import { useFormat } from "@/hooks/use-format";
import { saveProduct } from "../actions";
import { productSchema, type ProductInput } from "../schema";
import type { ProductFormOptions, ProductRow } from "../service";

interface ProductFormProps {
  product?: ProductRow;
  options: ProductFormOptions;
  showCost: boolean;
  onDone: () => void;
}

export function ProductForm({ product, options, showCost, onDone }: ProductFormProps) {
  const t = useTranslations();
  const fmt = useFormat();
  const form = useForm<ProductInput>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      id: product?.id,
      name: product?.name ?? "",
      nameBn: product?.nameBn ?? "",
      sku: product?.sku ?? "",
      categoryId: product?.categoryId ?? null,
      brandId: product?.brandId ?? null,
      supplierId: product?.supplierId ?? null,
      unitId: product?.unitId ?? options.units[0]?.id ?? "",
      purchasePrice: product?.purchasePrice ?? 0,
      salePrice: product?.salePrice ?? 0,
      lowStockLevel: product?.lowStockLevel ?? 0,
      isActive: product?.isActive ?? true,
    },
  });
  const unitId = useWatch({ control: form.control, name: "unitId" });
  const unit = options.units.find((u) => u.id === unitId);
  const { run, pending } = useAction(saveProduct);
  const toOptions = (rows: Array<{ id: string; name: string; nameBn: string | null }>) =>
    rows.map((r) => ({ value: r.id, label: fmt.name(r) }));

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={form.handleSubmit((v) =>
        run(v, { success: t("common.saved"), onSuccess: onDone, onError: (f) => void applyFieldErrors(form, f) }),
      )}
    >
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <FormField control={form.control} name="name" label={t("common.name")} required className="sm:col-span-2">
          {(field) => <Input {...field} autoFocus />}
        </FormField>
        <FormField control={form.control} name="nameBn" label={t("common.nameBn")} className="sm:col-span-2">
          {(field) => <Input {...field} value={field.value ?? ""} />}
        </FormField>
        <FormField control={form.control} name="sku" label={t("products.sku")} description={t("products.skuHint")}>
          {(field) => <Input {...field} value={field.value ?? ""} className="uppercase" />}
        </FormField>
        <FormField control={form.control} name="unitId" label={t("common.unit")} required>
          {(field) => (
            <SelectField id={field.id} value={field.value} onChange={(v) => field.onChange(v ?? "")} options={toOptions(options.units)} />
          )}
        </FormField>
        <FormField control={form.control} name="categoryId" label={t("products.category")}>
          {(field) => (
            <SelectField id={field.id} value={field.value} onChange={field.onChange} options={toOptions(options.categories)} noneLabel={t("common.none")} />
          )}
        </FormField>
        <FormField control={form.control} name="brandId" label={t("products.brand")}>
          {(field) => (
            <SelectField id={field.id} value={field.value} onChange={field.onChange} options={toOptions(options.brands)} noneLabel={t("common.none")} />
          )}
        </FormField>
        <FormField control={form.control} name="supplierId" label={t("products.supplier")} className="sm:col-span-2">
          {(field) => (
            <SelectField id={field.id} value={field.value} onChange={field.onChange} options={toOptions(options.suppliers)} noneLabel={t("common.none")} />
          )}
        </FormField>
        {showCost && (
          <FormField control={form.control} name="purchasePrice" label={t("products.purchasePrice")} description={t("products.perUnit")}>
            {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
          </FormField>
        )}
        <FormField control={form.control} name="salePrice" label={t("products.salePrice")} description={t("products.perUnit")}>
          {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
        </FormField>
        <FormField control={form.control} name="lowStockLevel" label={t("products.lowStockLevel")} description={t("products.lowStockHint")}>
          {(field) => (
            <QtyInput id={field.id} value={field.value} onChange={field.onChange} allowDecimal={unit?.allowDecimal ?? false} unit={unit ? fmt.name(unit) : undefined} />
          )}
        </FormField>
      </FieldGroup>
      {product && (
        <FormField control={form.control} name="isActive" label={t("common.active")} description={t("products.inactiveHint")} orientation="horizontal">
          {({ value, onChange, ...field }) => <Switch id={field.id} checked={value} onCheckedChange={onChange} />}
        </FormField>
      )}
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
