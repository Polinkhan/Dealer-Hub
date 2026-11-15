"use client";

import { useTranslations } from "next-intl";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { useFormat } from "@/hooks/use-format";

/** 30-day sales vs collection. Values are paisa. */
export function SalesChart({ data }: { data: Array<{ day: string; sales: number; collection: number }> }) {
  const t = useTranslations("dashboard");
  const fmt = useFormat();
  const config = {
    sales: { label: t("sales"), color: "var(--chart-1)" },
    collection: { label: t("collection"), color: "var(--chart-2)" },
  } satisfies ChartConfig;
  const rows = data.map((d) => ({ ...d, sales: d.sales / 100, collection: d.collection / 100 }));

  return (
    <ChartContainer config={config} className="aspect-auto h-64 w-full">
      <AreaChart data={rows} margin={{ left: 4, right: 8, top: 8 }}>
        <defs>
          <linearGradient id="fillSales" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--color-sales)" stopOpacity={0.35} />
            <stop offset="95%" stopColor="var(--color-sales)" stopOpacity={0.02} />
          </linearGradient>
          <linearGradient id="fillCollection" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--color-collection)" stopOpacity={0.3} />
            <stop offset="95%" stopColor="var(--color-collection)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tickFormatter={(v: string) => fmt.date(v).replace(/,? \d{4}$/, "").replace(/ [০-৯]{4}$/, "")} />
        <YAxis tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => fmt.money(v * 100, { symbol: false, decimals: false })} />
        <ChartTooltip
          content={
            <ChartTooltipContent
              labelFormatter={(value) => fmt.date(String(value))}
              formatter={(value, name) => (
                <div className="flex w-full justify-between gap-4">
                  <span className="text-muted-foreground">{config[name as keyof typeof config]?.label}</span>
                  <span className="font-medium tabular-nums">{fmt.money(Number(value) * 100, { decimals: false })}</span>
                </div>
              )}
            />
          }
        />
        <Area dataKey="sales" type="monotone" stroke="var(--color-sales)" fill="url(#fillSales)" strokeWidth={2} />
        <Area dataKey="collection" type="monotone" stroke="var(--color-collection)" fill="url(#fillCollection)" strokeWidth={2} />
        <ChartLegend content={<ChartLegendContent />} />
      </AreaChart>
    </ChartContainer>
  );
}
