"use client";

import { useTranslations } from "next-intl";
import { CalendarRangeIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useFormat } from "@/hooks/use-format";
import { useUrlState } from "@/hooks/use-url-state";
import { presetRange, RANGE_PRESETS } from "@/lib/dates";

/**
 * Date range bound to ?from=&to=. The page passes the effective range it is
 * showing (so defaults display correctly when the URL has none).
 */
export function DateRangeFilter({ from, to }: { from: string; to: string }) {
  const t = useTranslations();
  const fmt = useFormat();
  const { set } = useUrlState();

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" className="w-full justify-start font-normal sm:w-auto">
          <CalendarRangeIcon data-icon="inline-start" />
          {from === to ? fmt.date(from) : `${fmt.date(from)} – ${fmt.date(to)}`}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 space-y-3">
        <div className="grid grid-cols-2 gap-1.5">
          {RANGE_PRESETS.map((preset) => (
            <Button
              key={preset}
              variant="ghost"
              size="sm"
              className="justify-start"
              onClick={() => set(presetRange(preset))}
            >
              {t(`enums.rangePreset.${preset}`)}
            </Button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1 text-xs text-muted-foreground">
            {t("common.from")}
            <Input type="date" value={from} max={to} onChange={(e) => e.target.value && set({ from: e.target.value, to })} />
          </label>
          <label className="space-y-1 text-xs text-muted-foreground">
            {t("common.to")}
            <Input type="date" value={to} min={from} onChange={(e) => e.target.value && set({ from, to: e.target.value })} />
          </label>
        </div>
      </PopoverContent>
    </Popover>
  );
}
