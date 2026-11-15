import type { ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Paged } from "@/lib/list-params";
import { cn } from "@/lib/utils";
import { EmptyState } from "./empty-state";
import { TablePagination } from "./table-pagination";
import { SortHeader } from "./sort-header";

export interface Column<T> {
  /** Stable id; also the sort key when `sortable`. */
  key: string;
  header: ReactNode;
  cell: (row: T, index: number) => ReactNode;
  align?: "left" | "right" | "center";
  className?: string;
  /** Hide below the sm breakpoint. */
  hideOnMobile?: boolean;
  sortable?: boolean;
  /** Footer cell (totals). */
  footer?: ReactNode;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  /** Either a paged result (shows pagination) or a plain array. */
  data: Paged<T> | T[];
  rowKey: (row: T) => string;
  /** Makes the first cell a link to this row's page. */
  rowHref?: (row: T) => string;
  /** Greys out a row, e.g. cancelled documents. */
  rowMuted?: (row: T) => boolean;
  /** Filters and buttons above the table. */
  toolbar?: ReactNode;
  empty?: ReactNode;
  className?: string;
}

const alignClass = { left: "text-left", right: "text-right", center: "text-center" } as const;

/**
 * Generic table. It has no hooks of its own beyond translations, so it works
 * both as a server component (pages pass `cell` functions that return any
 * JSX, including client components for row actions) and inside client
 * components. Pagination and sorting are URL-driven client controls.
 */
export function DataTable<T>({
  columns,
  data,
  rowKey,
  rowHref,
  rowMuted,
  toolbar,
  empty,
  className,
}: DataTableProps<T>) {
  const t = useTranslations("common");
  const paged = Array.isArray(data) ? null : data;
  const rows = Array.isArray(data) ? data : data.rows;
  const hasFooter = columns.some((c) => c.footer !== undefined);

  return (
    <div className={cn("space-y-3", className)}>
      {toolbar && <div className="no-print flex flex-wrap items-center gap-2">{toolbar}</div>}
      <Card className="gap-0 overflow-hidden py-0">
        {rows.length === 0 ? (
          (empty ?? <EmptyState title={t("noResults")} description={t("noResultsHint")} />)
        ) : (
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow className="hover:bg-transparent">
                {columns.map((c) => (
                  <TableHead
                    key={c.key}
                    className={cn(
                      "h-10 whitespace-nowrap text-xs font-medium tracking-wide text-muted-foreground uppercase",
                      alignClass[c.align ?? "left"],
                      c.hideOnMobile && "hidden sm:table-cell",
                      c.className,
                    )}
                  >
                    {c.sortable ? <SortHeader sortKey={c.key} label={c.header} align={c.align} /> : c.header}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row, index) => {
                const href = rowHref?.(row);
                return (
                  <TableRow
                    key={rowKey(row)}
                    className={cn(
                      "animate-in fade-in duration-300 motion-reduce:animate-none",
                      rowMuted?.(row) && "text-muted-foreground line-through decoration-muted-foreground/40",
                    )}
                  >
                    {columns.map((c, ci) => {
                      const content = c.cell(row, index);
                      return (
                        <TableCell
                          key={c.key}
                          className={cn(
                            "py-2.5",
                            alignClass[c.align ?? "left"],
                            c.hideOnMobile && "hidden sm:table-cell",
                            c.className,
                          )}
                        >
                          {href && ci === 0 ? (
                            <Link href={href} className="font-medium text-primary hover:underline">
                              {content}
                            </Link>
                          ) : (
                            content
                          )}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                );
              })}
            </TableBody>
            {hasFooter && (
              <TableFooter>
                <TableRow className="font-semibold">
                  {columns.map((c) => (
                    <TableCell
                      key={c.key}
                      className={cn(alignClass[c.align ?? "left"], c.hideOnMobile && "hidden sm:table-cell", c.className)}
                    >
                      {c.footer}
                    </TableCell>
                  ))}
                </TableRow>
              </TableFooter>
            )}
          </Table>
        )}
      </Card>
      {paged && paged.total > 0 && (
        <TablePagination page={paged.page} pageSize={paged.pageSize} total={paged.total} />
      )}
    </div>
  );
}
