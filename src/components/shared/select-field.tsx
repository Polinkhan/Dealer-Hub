"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface Option {
  value: string;
  label: string;
  hint?: string;
}

const NONE = "__none__";

interface SelectFieldProps {
  id?: string;
  value: string | null | undefined;
  onChange: (value: string | null) => void;
  options: Option[];
  placeholder?: string;
  /** Adds a "None" option that sets the value to null. */
  noneLabel?: string;
  disabled?: boolean;
  className?: string;
  "aria-invalid"?: boolean;
}

/** Form select over a list of options; pairs with <FormField>. */
export function SelectField({
  id,
  value,
  onChange,
  options,
  placeholder,
  noneLabel,
  disabled,
  className,
  "aria-invalid": invalid,
}: SelectFieldProps) {
  return (
    <Select
      value={value ?? (noneLabel ? NONE : "")}
      onValueChange={(v) => onChange(v === NONE ? null : v)}
      disabled={disabled}
    >
      <SelectTrigger id={id} className={cn("w-full", className)} aria-invalid={invalid}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {noneLabel && <SelectItem value={NONE}>{noneLabel}</SelectItem>}
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
            {o.hint && <span className="ml-auto pl-2 text-xs text-muted-foreground">{o.hint}</span>}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
