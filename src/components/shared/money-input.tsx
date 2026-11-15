"use client";

import { useState, type ComponentProps } from "react";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { paisaToInputString, parseMoneyInput } from "@/lib/money";
import { cn } from "@/lib/utils";

type InputProps = Omit<ComponentProps<"input">, "value" | "onChange" | "type">;

interface MoneyInputProps extends InputProps {
  /** Integer paisa. */
  value: number | null | undefined;
  onChange: (paisa: number) => void;
  /** Allow negative amounts (opening balances). */
  allowNegative?: boolean;
}

const toText = (paisa: number | null | undefined) => (paisa ? paisaToInputString(paisa) : "");

/** Taka input that reports integer paisa. Accepts Bangla digits and commas. Empty means 0. */
export function MoneyInput({ value, onChange, allowNegative, className, ...props }: MoneyInputProps) {
  const [text, setText] = useState(() => toText(value));
  const [prevValue, setPrevValue] = useState(value);

  // The parent changed the value (e.g. a default price): show it, unless it already matches what was typed.
  if (value !== prevValue) {
    setPrevValue(value);
    if ((parseMoneyInput(text) ?? 0) !== (value ?? 0)) setText(toText(value));
  }

  return (
    <InputGroup className={cn(className)}>
      <InputGroupAddon>
        <InputGroupText>৳</InputGroupText>
      </InputGroupAddon>
      <InputGroupInput
        {...props}
        inputMode="decimal"
        autoComplete="off"
        className="text-right tabular-nums"
        value={text}
        onChange={(e) => {
          const next = e.target.value;
          if (!allowNegative && next.includes("-")) return;
          setText(next);
          const parsed = parseMoneyInput(next);
          if (next.trim() === "") onChange(0);
          else if (parsed !== null) onChange(parsed);
        }}
        onBlur={(e) => {
          const parsed = parseMoneyInput(text);
          setText(parsed === null ? toText(value) : toText(parsed));
          props.onBlur?.(e);
        }}
      />
    </InputGroup>
  );
}
