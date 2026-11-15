"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { CheckIcon, ChevronsUpDownIcon, PlusIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { FormDialog } from "@/components/shared/form-dialog";
import { PartyBalance } from "@/components/shared/party-balance";
import { useFormat } from "@/hooks/use-format";
import { cn } from "@/lib/utils";
import { getPartyOption, searchParties } from "../actions";
import type { PartyOption, PartySide } from "../service";
import { PartyForm } from "./party-form";

interface PartyComboboxProps {
  side: PartySide;
  value: PartyOption | null;
  onChange: (party: PartyOption | null) => void;
  id?: string;
  placeholder?: string;
  /** Show "add new" (needs the areas list for the form). */
  allowCreate?: { areas: Array<{ id: string; name: string; nameBn: string | null }>; trusted: boolean };
  disabled?: boolean;
  "aria-invalid"?: boolean;
}

/** Search customers or suppliers by name, phone or code; shows each one's balance. */
export function PartyCombobox({ side, value, onChange, id, placeholder, allowCreate, disabled, "aria-invalid": invalid }: PartyComboboxProps) {
  const t = useTranslations();
  const fmt = useFormat();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PartyOption[]>([]);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      startTransition(async () => {
        const res = await searchParties({ q: query, kind: side });
        if (res.ok) setResults(res.data);
      });
    }, 200);
    return () => clearTimeout(timer);
  }, [open, query, side]);

  return (
    <div className="flex gap-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-invalid={invalid}
            disabled={disabled}
            className="h-auto min-h-8 flex-1 justify-between py-1.5 font-normal"
          >
            {value ? (
              <span className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left">
                <span className="truncate">
                  {fmt.name(value)}
                  {value.phone && <span className="ml-2 text-xs text-muted-foreground">{value.phone}</span>}
                </span>
                <PartyBalance value={value.balance} side={side} className="text-xs" />
              </span>
            ) : (
              <span className="text-muted-foreground">{placeholder ?? t("common.select")}</span>
            )}
            <ChevronsUpDownIcon className="ml-1 size-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) min-w-72 p-0" align="start">
          <Command shouldFilter={false}>
            <CommandInput value={query} onValueChange={setQuery} placeholder={t("parties.searchHint")} />
            <CommandList>
              <CommandEmpty>{pending ? t("common.loading") : t("common.noResults")}</CommandEmpty>
              <CommandGroup>
                {results.map((p) => (
                  <CommandItem
                    key={p.id}
                    value={p.id}
                    onSelect={() => {
                      onChange(p);
                      setOpen(false);
                    }}
                    className="flex items-center gap-2"
                  >
                    <CheckIcon className={cn("size-4", value?.id === p.id ? "opacity-100" : "opacity-0")} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{fmt.name(p)}</span>
                      <span className="block truncate text-xs text-muted-foreground">{[p.code, p.phone].filter(Boolean).join(" · ")}</span>
                    </span>
                    <PartyBalance value={p.balance} side={side} className="text-xs" showLabel={false} />
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
            {allowCreate && (
              <div className="border-t p-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-full justify-start"
                  onClick={() => {
                    setOpen(false);
                    setCreating(true);
                  }}
                >
                  <PlusIcon data-icon="inline-start" />
                  {side === "CUSTOMER" ? t("parties.addCustomer") : t("parties.addSupplier")}
                </Button>
              </div>
            )}
          </Command>
        </PopoverContent>
      </Popover>
      {value && !disabled && (
        <Button type="button" variant="ghost" size="icon" onClick={() => onChange(null)} aria-label={t("common.clear")}>
          <XIcon />
        </Button>
      )}
      {allowCreate && (
        <FormDialog
          variant="sheet"
          title={side === "CUSTOMER" ? t("parties.addCustomer") : t("parties.addSupplier")}
          open={creating}
          onOpenChange={setCreating}
        >
          {({ close }) => (
            <PartyForm
              side={side}
              areas={allowCreate.areas}
              trusted={allowCreate.trusted}
              onDone={async (newId) => {
                close();
                if (!newId) return;
                const res = await getPartyOption({ id: newId });
                if (res.ok && res.data) onChange(res.data);
              }}
            />
          )}
        </FormDialog>
      )}
    </div>
  );
}
