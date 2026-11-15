"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useTranslations } from "next-intl";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ProductOption } from "@/features/products/service";
import { useFormat } from "@/hooks/use-format";
import { lineTotal } from "@/lib/money";
import { cn } from "@/lib/utils";
import { FormError } from "./form-field";
import { MoneyInput } from "./money-input";
import { ProductPicker } from "./product-picker";
import { QtyInput } from "./qty-input";

/** Any line with a product and a quantity, plus price-like fields named in `priceFields`. */
export type EditorLine = { productId: string; qty: number } & Record<string, string | number>;

export interface PriceField<L> {
  key: Extract<keyof L, string>;
  label: string;
  /** Which product price to fill in when a product is picked. */
  defaultFrom?: "salePrice" | "purchasePrice";
}

interface LineItemsEditorProps<L extends EditorLine> {
  value: L[];
  onChange: (lines: L[]) => void;
  products: ProductOption[];
  /** A fresh empty line. */
  newLine: () => L;
  priceFields?: PriceField<L>[];
  /** qty × this field = line total. Omit for quantity-only documents (transfers). */
  totalField?: Extract<keyof L, string>;
  /** Show stock in this godown, and warn when a line needs more. */
  warehouseId?: string | null;
  checkStock?: boolean;
  /** Allow negative quantities (stock corrections). */
  signedQty?: boolean;
  /** Per-product maximum (returns). */
  maxQty?: Record<string, number>;
  /** Restrict choice to these products (returns against a memo). */
  productIds?: string[];
  /** react-hook-form errors for the array: errors.items */
  errors?: unknown;
}

type RowErrors = Array<Record<string, { message?: string } | undefined> | undefined> & { message?: string; root?: { message?: string } };

let keySeed = 0;
const nextKey = () => `line-${++keySeed}`;

/**
 * Editable document lines: product, quantity, price(s) and line total, with a
 * running subtotal. Shared by sales, purchases, returns, direct delivery,
 * stock transfers and adjustments.
 */
export function LineItemsEditor<L extends EditorLine>({
  value,
  onChange,
  products,
  newLine,
  priceFields = [],
  totalField,
  warehouseId,
  checkStock,
  signedQty,
  maxQty,
  productIds,
  errors,
}: LineItemsEditorProps<L>) {
  const t = useTranslations("common");
  const fmt = useFormat();
  const rowErrors = errors as RowErrors | undefined;
  const choices = productIds ? products.filter((p) => productIds.includes(p.id)) : products;

  // Stable keys so inputs keep their typed text when another row is removed.
  const [keys, setKeys] = useState<string[]>(() => value.map(() => nextKey()));
  if (keys.length !== value.length) {
    setKeys(value.length > keys.length ? [...keys, ...value.slice(keys.length).map(() => nextKey())] : keys.slice(0, value.length));
  }

  const update = (index: number, patch: Partial<L>) => onChange(value.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  const remove = (index: number) => {
    setKeys(keys.filter((_, i) => i !== index));
    onChange(value.filter((_, i) => i !== index));
  };
  const add = () => {
    setKeys([...keys, nextKey()]);
    onChange([...value, newLine()]);
  };

  const subtotal = totalField ? value.reduce((s, l) => s + lineTotal(l.qty, Number(l[totalField] ?? 0)), 0) : 0;
  // Product, qty, one column per price field, line total, remove button.
  const template = ["minmax(12rem,2fr)", "7.5rem", ...priceFields.map(() => "8.5rem"), "7.5rem", "2rem"].join(" ");
  const cols = "grid gap-2 items-start grid-cols-[1fr_auto] sm:grid-cols-(--line-cols)";
  const style = { "--line-cols": template } as React.CSSProperties;

  return (
    <div className="space-y-3" style={style}>
      <div className={cn(cols, "hidden px-1 text-xs font-medium text-muted-foreground uppercase sm:grid")}>
        <span>{t("product")}</span>
        <span className="text-right">{t("qty")}</span>
        {priceFields.map((f) => (
          <span key={f.key} className="text-right">
            {f.label}
          </span>
        ))}
        <span className="text-right">{totalField ? t("amount") : ""}</span>
        <span />
      </div>

      <AnimatePresence initial={false}>
        {value.map((line, index) => {
          const product = products.find((p) => p.id === line.productId);
          const inStock = product && warehouseId ? (product.stock[warehouseId] ?? 0) : null;
          const short = checkStock && inStock !== null && line.qty > inStock;
          const max = maxQty?.[line.productId];
          const tooMany = max !== undefined && line.qty > max;
          const err = rowErrors?.[index];
          return (
            <motion.div
              key={keys[index]}
              layout
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18 }}
              className={cn(cols, "rounded-lg border bg-card p-2 sm:border-0 sm:bg-transparent sm:p-1")}
            >
              <div className="col-span-1 min-w-0 space-y-1">
                <ProductPicker
                  products={choices}
                  value={line.productId}
                  warehouseId={warehouseId}
                  aria-invalid={!!err?.productId}
                  onChange={(p) => {
                    const patch: Record<string, string | number> = { productId: p.id };
                    for (const f of priceFields) if (f.defaultFrom) patch[f.key] = p[f.defaultFrom];
                    update(index, patch as Partial<L>);
                  }}
                />
                {product && (
                  <p className={cn("px-1 text-xs text-muted-foreground", (short || tooMany) && "text-destructive")}>
                    {inStock !== null && t("inStock", { qty: `${fmt.qty(inStock)} ${fmt.unit(product.unitShort, product.unitBn)}` })}
                    {max !== undefined && ` · max ${fmt.qty(max)}`}
                  </p>
                )}
                <FormError message={err?.productId?.message} />
              </div>

              <Button type="button" variant="ghost" size="icon-sm" className="justify-self-end sm:hidden" onClick={() => remove(index)} aria-label={t("removeRow")}>
                <Trash2Icon />
              </Button>

              <div className="col-span-2 grid grid-cols-2 gap-2 sm:contents">
                <div className="space-y-1">
                  <span className="text-xs text-muted-foreground sm:hidden">{t("qty")}</span>
                  <QtyInput
                    value={line.qty}
                    onChange={(qty) => update(index, { qty } as Partial<L>)}
                    allowDecimal={product?.allowDecimal ?? true}
                    allowNegative={signedQty}
                    unit={product ? fmt.unit(product.unitShort, product.unitBn) : undefined}
                    aria-invalid={!!err?.qty || short || tooMany}
                  />
                  <FormError message={err?.qty?.message} />
                </div>
                {priceFields.map((f) => (
                  <div key={f.key} className="space-y-1">
                    <span className="text-xs text-muted-foreground sm:hidden">{f.label}</span>
                    <MoneyInput
                      value={Number(line[f.key] ?? 0)}
                      onChange={(paisa) => update(index, { [f.key]: paisa } as Partial<L>)}
                      aria-invalid={!!err?.[f.key]}
                    />
                    <FormError message={err?.[f.key]?.message} />
                  </div>
                ))}
                <div className="col-span-2 flex h-8 items-center justify-end font-medium tabular-nums sm:col-span-1">
                  {totalField ? fmt.money(lineTotal(line.qty, Number(line[totalField] ?? 0))) : ""}
                </div>
              </div>

              <Button type="button" variant="ghost" size="icon-sm" className="hidden sm:inline-flex" onClick={() => remove(index)} aria-label={t("removeRow")}>
                <Trash2Icon />
              </Button>
            </motion.div>
          );
        })}
      </AnimatePresence>

      <FormError message={rowErrors?.message ?? rowErrors?.root?.message} />

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <Button type="button" variant="outline" size="sm" onClick={add}>
          <PlusIcon data-icon="inline-start" />
          {t("addRow")}
        </Button>
        {totalField && (
          <p className="text-sm">
            <span className="text-muted-foreground">{t("subtotal")}: </span>
            <span className="font-semibold tabular-nums">{fmt.money(subtotal)}</span>
          </p>
        )}
      </div>
    </div>
  );
}
