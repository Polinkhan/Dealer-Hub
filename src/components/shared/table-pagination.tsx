"use client";

import { useTranslations } from "next-intl";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useUrlState } from "@/hooks/use-url-state";
import { PAGE_SIZES } from "@/lib/list-params";

export function TablePagination({ page, pageSize, total }: { page: number; pageSize: number; total: number }) {
  const t = useTranslations("common");
  const { set, pending } = useUrlState();
  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="no-print flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
      <span>{t("rowsTotal", { count: total })}</span>
      <div className="flex items-center gap-2">
        <Select value={String(pageSize)} onValueChange={(v) => set({ pageSize: v })}>
          <SelectTrigger size="sm" className="w-20" aria-label="Rows per page">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAGE_SIZES.map((size) => (
              <SelectItem key={size} value={String(size)}>
                {size}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="whitespace-nowrap">{t("pageOf", { page, pages })}</span>
        <Button
          variant="outline"
          size="icon-sm"
          disabled={page <= 1 || pending}
          onClick={() => set({ page: page - 1 })}
          aria-label={t("previous")}
        >
          <ChevronLeftIcon />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          disabled={page >= pages || pending}
          onClick={() => set({ page: page + 1 })}
          aria-label={t("next")}
        >
          <ChevronRightIcon />
        </Button>
      </div>
    </div>
  );
}
