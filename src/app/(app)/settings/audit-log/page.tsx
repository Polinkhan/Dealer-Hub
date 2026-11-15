import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column } from "@/components/shared/data-table";
import { SearchInput } from "@/components/shared/search-input";
import { listAuditLog, type AuditRow } from "@/features/settings/service";
import { requirePermission } from "@/lib/auth";
import { getFormat } from "@/lib/format-server";
import { parseListParams } from "@/lib/list-params";

export default async function AuditLogPage({ searchParams }: PageProps<"/settings/audit-log">) {
  const ctx = await requirePermission("audit.view");
  const params = parseListParams(await searchParams, { pageSize: 50 });
  const [data, t, fmt] = await Promise.all([listAuditLog(ctx, params), getTranslations("settings"), getFormat()]);

  const columns: Column<AuditRow>[] = [
    { key: "time", header: t("audit.time"), cell: (r) => <span className="whitespace-nowrap">{fmt.dateTime(new Date(r.createdAt))}</span> },
    { key: "user", header: t("audit.user"), cell: (r) => r.userName },
    { key: "action", header: t("audit.action"), cell: (r) => <Badge variant="outline">{r.action}</Badge> },
    { key: "entity", header: t("audit.entity"), cell: (r) => r.entity },
    { key: "summary", header: t("audit.summary"), cell: (r) => r.summary ?? "—", hideOnMobile: true },
  ];

  return (
    <div className="space-y-3">
      <h2 className="text-lg font-semibold">{t("tabs.auditLog")}</h2>
      <DataTable columns={columns} data={data} rowKey={(r) => r.id} toolbar={<SearchInput />} />
    </div>
  );
}
