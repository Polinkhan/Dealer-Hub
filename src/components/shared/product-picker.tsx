"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { CheckIcon, ChevronsUpDownIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ProductOption } from "@/features/products/service";
import { useFormat } from "@/hooks/use-format";
import { cn } from "@/lib/utils";

interface ProductPickerProps {
  products: ProductOption[];
  value: string;
  onChange: (product: ProductOption) => void;
  /** Show stock for this godown next to each product. */
  warehouseId?: string | null;
  id?: string;
  "aria-invalid"?: boolean;
}

export function ProductPicker({ products, value, onChange, warehouseId, id, "aria-invalid": invalid }: ProductPickerProps) {
  const t = useTranslations("common");
  const fmt = useFormat();
  const [open, setOpen] = useState(false);
  const selected = products.find((p) => p.id === value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid}
          className="w-full min-w-0 justify-between font-normal"
        >
          <span className={cn("truncate", !selected && "text-muted-foreground")}>{selected ? fmt.name(selected) : t("select")}</span>
          <ChevronsUpDownIcon className="size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="start">
        <Command
          filter={(itemValue, search) => {
            const p = products.find((x) => x.id === itemValue);
            const hay = `${p?.name ?? ""} ${p?.nameBn ?? ""} ${p?.sku ?? ""}`.toLowerCase();
            return hay.includes(search.toLowerCase()) ? 1 : 0;
          }}
        >
          <CommandInput placeholder={t("searchPlaceholder")} />
          <CommandList>
            <CommandEmpty>{t("noResults")}</CommandEmpty>
            <CommandGroup>
              {products.map((p) => (
                <CommandItem
                  key={p.id}
                  value={p.id}
                  onSelect={() => {
                    onChange(p);
                    setOpen(false);
                  }}
                  className="flex items-center gap-2"
                >
                  <CheckIcon className={cn("size-4", value === p.id ? "opacity-100" : "opacity-0")} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{fmt.name(p)}</span>
                    {p.sku && <span className="block text-xs text-muted-foreground">{p.sku}</span>}
                  </span>
                  {warehouseId && (
                    <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                      {fmt.qty(p.stock[warehouseId] ?? 0)} {fmt.unit(p.unitShort, p.unitBn)}
                    </span>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
