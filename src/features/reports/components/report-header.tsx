import type { ReactNode } from "react";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { ExportCsvButton } from "@/components/shared/export-csv-button";
import { PageHeader } from "@/components/shared/page-header";
import { PrintButton } from "@/components/shared/print-button";
import type { CsvTable } from "@/lib/csv";

interface ReportHeaderProps {
  title: string;
  description?: ReactNode;
  range?: { from: string; to: string };
  filters?: ReactNode;
  csv?: CsvTable;
}

/** Title, date range, extra filters, CSV export and print, the same on every report. */
export function ReportHeader({ title, description, range, filters, csv }: ReportHeaderProps) {
  return (
    <>
      <PageHeader backHref="/reports" title={title} description={description} actions={<PrintButton />} />
      <div className="no-print mb-4 flex flex-wrap items-center gap-2">
        {range && <DateRangeFilter from={range.from} to={range.to} />}
        {filters}
        {csv && <ExportCsvButton table={csv} />}
      </div>
      {range && <p className="mb-3 hidden text-sm print:block">{`${range.from} → ${range.to}`}</p>}
    </>
  );
}
