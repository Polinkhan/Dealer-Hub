"use client";

import { useState, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { milliToInputString, parseQtyInput } from "@/lib/qty";
import { cn } from "@/lib/utils";

type InputProps = Omit<ComponentProps<"input">, "value" | "onChange" | "type">;

interface QtyInputProps extends InputProps {
  /** Integer milli-units. */
  value: number | null | undefined;
  onChange: (milli: number) => void;
  /** When false only whole numbers are accepted (e.g. bags). */
  allowDecimal?: boolean;
  allowNegative?: boolean;
  /** Short unit label shown after the number. */
  unit?: string;
}

const toText = (milli: number | null | undefined) => (milli ? milliToInputString(milli) : "");

/** Quantity input that reports integer milli-units. Empty means 0. */
export function QtyInput({ value, onChange, allowDecimal = true, allowNegative, unit, className, ...props }: QtyInputProps) {
  const [text, setText] = useState(() => toText(value));
  const [prevValue, setPrevValue] = useState(value);

  if (value !== prevValue) {
    setPrevValue(value);
    if ((parseQtyInput(text, true) ?? 0) !== (value ?? 0)) setText(toText(value));
  }

  const inputProps = {
    ...props,
    inputMode: (allowDecimal ? "decimal" : "numeric") as "decimal" | "numeric",
    autoComplete: "off",
    value: text,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const next = e.target.value;
      if (!allowNegative && next.includes("-")) return;
      if (!allowDecimal && next.includes(".")) return;
      setText(next);
      if (next.trim() === "" || next.trim() === "-") onChange(0);
      else {
        const parsed = parseQtyInput(next, allowDecimal);
        if (parsed !== null) onChange(parsed);
      }
    },
  };

  if (!unit) return <Input {...inputProps} className={cn("text-right tabular-nums", className)} />;
  return (
    <InputGroup className={className}>
      <InputGroupInput {...inputProps} className="text-right tabular-nums" />
      <InputGroupAddon align="inline-end">
        <InputGroupText>{unit}</InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  );
}
