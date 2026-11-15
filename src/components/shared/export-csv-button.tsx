"use client";

import { useTranslations } from "next-intl";
import { DownloadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toCsv, type CsvTable } from "@/lib/csv";

/** Downloads the given rows as a UTF-8 CSV (opens correctly in Excel, Bangla included). */
export function ExportCsvButton({ table }: { table: CsvTable }) {
  const t = useTranslations("common");
  function download() {
    const blob = new Blob(["﻿", toCsv(table)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = table.filename.endsWith(".csv") ? table.filename : `${table.filename}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <Button variant="outline" onClick={download}>
      <DownloadIcon data-icon="inline-start" />
      {t("exportCsv")}
    </Button>
  );
}
