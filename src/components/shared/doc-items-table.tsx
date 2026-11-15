import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MoneyText, QtyText } from "./money-text";

export interface DocItem {
  id: string;
  name: ReactNode;
  qty: number;
  unit: string;
  unitPrice?: number;
  lineTotal?: number;
  extra?: ReactNode;
}

/** Read-only item list for document pages (memo, purchase, transfer). */
export function DocItemsTable({ items, showPrices = true, extraHeader }: { items: DocItem[]; showPrices?: boolean; extraHeader?: string }) {
  const t = useTranslations("common");
  return (
    <Table>
      <TableHeader className="bg-muted/40">
        <TableRow className="hover:bg-transparent">
          <TableHead className="w-8 text-xs">#</TableHead>
          <TableHead className="text-xs uppercase">{t("product")}</TableHead>
          <TableHead className="text-right text-xs uppercase">{t("qty")}</TableHead>
          {showPrices && <TableHead className="text-right text-xs uppercase">{t("rate")}</TableHead>}
          {extraHeader && <TableHead className="hidden text-right text-xs uppercase sm:table-cell">{extraHeader}</TableHead>}
          {showPrices && <TableHead className="text-right text-xs uppercase">{t("amount")}</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((i, index) => (
          <TableRow key={i.id}>
            <TableCell className="text-muted-foreground">{index + 1}</TableCell>
            <TableCell className="font-medium">{i.name}</TableCell>
            <TableCell className="text-right">
              <QtyText value={i.qty} unit={i.unit} />
            </TableCell>
            {showPrices && (
              <TableCell className="text-right">
                <MoneyText value={i.unitPrice ?? 0} />
              </TableCell>
            )}
            {extraHeader && <TableCell className="hidden text-right sm:table-cell">{i.extra}</TableCell>}
            {showPrices && (
              <TableCell className="text-right">
                <MoneyText value={i.lineTotal ?? 0} />
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
