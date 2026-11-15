"use client";

import { useTranslations } from "next-intl";
import { PencilIcon, PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/shared/form-dialog";
import type { ProductFormOptions, ProductRow } from "../service";
import { ProductForm } from "./product-form";

export function AddProductButton({ options, showCost }: { options: ProductFormOptions; showCost: boolean }) {
  const t = useTranslations("products");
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
      {({ close }) => <ProductForm options={options} showCost={showCost} onDone={close} />}
    </FormDialog>
  );
}

export function EditProductButton({ product, options, showCost }: { product: ProductRow; options: ProductFormOptions; showCost: boolean }) {
  const t = useTranslations();
  return (
    <FormDialog
      title={t("products.edit")}
      className="sm:max-w-2xl"
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={t("common.edit")}>
          <PencilIcon />
        </Button>
      }
    >
      {({ close }) => <ProductForm product={product} options={options} showCost={showCost} onDone={close} />}
    </FormDialog>
  );
}
