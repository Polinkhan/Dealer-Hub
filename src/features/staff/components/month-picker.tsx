"use client";

import { Input } from "@/components/ui/input";
import { useUrlState } from "@/hooks/use-url-state";

/** <input type="month"> bound to ?month=YYYY-MM. */
export function MonthPicker({ value, param = "month" }: { value: string; param?: string }) {
  const { set } = useUrlState();
  return <Input type="month" value={value} onChange={(e) => e.target.value && set({ [param]: e.target.value })} className="w-44" />;
}
