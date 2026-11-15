/** A table ready for CSV export. Cells are plain strings or numbers. */
export interface CsvTable {
  filename: string;
  headers: string[];
  rows: Array<Array<string | number | null | undefined>>;
}

function escape(cell: string | number | null | undefined): string {
  if (cell === null || cell === undefined) return "";
  const text = String(cell);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(table: CsvTable): string {
  return [table.headers, ...table.rows].map((row) => row.map(escape).join(",")).join("\r\n");
}
