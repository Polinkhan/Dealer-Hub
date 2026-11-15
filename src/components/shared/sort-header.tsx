"use client";

import type { ReactNode } from "react";
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from "lucide-react";
import { useUrlState } from "@/hooks/use-url-state";
import { cn } from "@/lib/utils";

/** Clickable column header that toggles ?sort=<key>&dir=asc|desc. */
export function SortHeader({ sortKey, label, align }: { sortKey: string; label: ReactNode; align?: string }) {
  const { get, set } = useUrlState();
  const active = get("sort") === sortKey;
  const dir = get("dir") === "asc" ? "asc" : "desc";
  const Icon = !active ? ArrowUpDownIcon : dir === "asc" ? ArrowUpIcon : ArrowDownIcon;

  return (
    <button
      type="button"
      onClick={() => set({ sort: sortKey, dir: active && dir === "desc" ? "asc" : "desc" })}
      className={cn(
        "inline-flex items-center gap-1 uppercase hover:text-foreground",
        align === "right" && "flex-row-reverse",
        active && "text-foreground",
      )}
    >
      {label}
      <Icon className="size-3" />
    </button>
  );
}
