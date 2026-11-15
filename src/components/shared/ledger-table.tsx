import Link from "next/link";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "./empty-state";
import { DateText, MoneyText } from "./money-text";

export interface LedgerLine {
  id: string;
  /** ISO date string. */
  date: string;
  /** Translated description of the entry type. */
  particulars: string;
  /** Counterparty or extra detail. */
  detail?: string | null;
  refNumber?: string;
  refHref?: string;
  /** paisa */
  debit: number;
  /** paisa */
  credit: number;
  /** Running balance after this line (paisa). */
  balance: number;
}

interface LedgerTableProps {
  opening: number;
  lines: LedgerLine[];
  /** Column names, e.g. Debit/Credit for parties or In/Out for accounts. */
  debitLabel: string;
  creditLabel: string;
  /** "balance" colours positive red (party dues); "signed" only colours negatives (accounts). */
  balanceTone?: "balance" | "signed";
}

/**
 * Statement table with opening row, running balance and totals. Used for
 * party ledgers and account statements; works on server and client.
 */
export function LedgerTable({ opening, lines, debitLabel, creditLabel, balanceTone = "balance" }: LedgerTableProps) {
  const t = useTranslations("common");
  const totalDebit = lines.reduce((s, l) => s + l.debit, 0);
  const totalCredit = lines.reduce((s, l) => s + l.credit, 0);
  const closing = lines.length ? lines[lines.length - 1].balance : opening;

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow className="hover:bg-transparent">
            <TableHead className="text-xs uppercase">{t("date")}</TableHead>
            <TableHead className="text-xs uppercase">{t("description")}</TableHead>
            <TableHead className="hidden text-xs uppercase sm:table-cell">{t("number")}</TableHead>
            <TableHead className="text-right text-xs uppercase">{debitLabel}</TableHead>
            <TableHead className="text-right text-xs uppercase">{creditLabel}</TableHead>
            <TableHead className="text-right text-xs uppercase">{t("balance")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow className="bg-muted/20">
            <TableCell />
            <TableCell className="font-medium">{t("openingBalance")}</TableCell>
            <TableCell className="hidden sm:table-cell" />
            <TableCell />
            <TableCell />
            <TableCell className="text-right">
              <MoneyText value={opening} tone={balanceTone} />
            </TableCell>
          </TableRow>
          {lines.map((l) => (
            <TableRow key={l.id} className="animate-in fade-in duration-300 motion-reduce:animate-none">
              <TableCell>
                <DateText value={l.date} />
              </TableCell>
              <TableCell>
                <div>{l.particulars}</div>
                {l.detail && <div className="text-xs text-muted-foreground">{l.detail}</div>}
                {l.refNumber && (
                  <div className="text-xs sm:hidden">
                    {l.refHref ? <Link href={l.refHref} className="text-primary hover:underline">{l.refNumber}</Link> : l.refNumber}
                  </div>
                )}
              </TableCell>
              <TableCell className="hidden sm:table-cell">
                {l.refNumber &&
                  (l.refHref ? (
                    <Link href={l.refHref} className="text-primary hover:underline">
                      {l.refNumber}
                    </Link>
                  ) : (
                    l.refNumber
                  ))}
              </TableCell>
              <TableCell className="text-right">{l.debit ? <MoneyText value={l.debit} /> : ""}</TableCell>
              <TableCell className="text-right">{l.credit ? <MoneyText value={l.credit} /> : ""}</TableCell>
              <TableCell className="text-right">
                <MoneyText value={l.balance} tone={balanceTone} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow className="font-semibold">
            <TableCell />
            <TableCell>{t("total")}</TableCell>
            <TableCell className="hidden sm:table-cell" />
            <TableCell className="text-right">
              <MoneyText value={totalDebit} />
            </TableCell>
            <TableCell className="text-right">
              <MoneyText value={totalCredit} />
            </TableCell>
            <TableCell className="text-right">
              <MoneyText value={closing} tone={balanceTone} />
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
      {lines.length === 0 && <EmptyState title={t("noResults")} className="py-8" />}
    </Card>
  );
}
