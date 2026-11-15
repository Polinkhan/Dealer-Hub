import { redirect } from "next/navigation";

/** The stock report is the stock levels page (it has CSV export and print). */
export default function StockReportPage() {
  redirect("/stock");
}
