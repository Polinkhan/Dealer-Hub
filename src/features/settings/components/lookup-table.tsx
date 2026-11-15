"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { PencilIcon, PlusIcon, PowerIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { DataTable, type Column } from "@/components/shared/data-table";
import { FormDialog } from "@/components/shared/form-dialog";
import { FormField } from "@/components/shared/form-field";
import { applyFieldErrors, useAction } from "@/hooks/use-action";
import { saveLookup, setLookupActive } from "../actions";
import { LOOKUP_CONFIG, type LookupKind, type LookupRow } from "../lookups";
import { lookupSchema, type LookupInput } from "../schema";

function LookupForm({ kind, row, onDone }: { kind: LookupKind; row?: LookupRow; onDone: () => void }) {
  const t = useTranslations();
  const extra = LOOKUP_CONFIG[kind].extra;
  const form = useForm<LookupInput>({
    resolver: zodResolver(lookupSchema),
    defaultValues: {
      kind,
      id: row?.id,
      name: row?.name ?? "",
      nameBn: row?.nameBn ?? "",
      shortName: row?.shortName ?? "",
      allowDecimal: row?.allowDecimal ?? false,
      address: row?.address ?? "",
      isDefault: row?.isDefault ?? false,
    },
  });
  const { run, pending } = useAction(saveLookup);

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit((values) =>
        run(values, {
          success: t("common.saved"),
          onSuccess: onDone,
          onError: (f) => void applyFieldErrors(form, f),
        }),
      )}
      className="space-y-5"
    >
      <FieldGroup>
        <FormField control={form.control} name="name" label={t("common.name")} required>
          {(field) => <Input {...field} autoFocus />}
        </FormField>
        <FormField control={form.control} name="nameBn" label={t("common.nameBn")}>
          {(field) => <Input {...field} value={field.value ?? ""} lang="bn" />}
        </FormField>
        {extra.includes("shortName") && (
          <FormField control={form.control} name="shortName" label={t("settings.shortName")} description={t("settings.shortNameHint")}>
            {(field) => <Input {...field} value={field.value ?? ""} />}
          </FormField>
        )}
        {extra.includes("allowDecimal") && (
          <FormField control={form.control} name="allowDecimal" label={t("settings.allowDecimal")} orientation="horizontal">
            {({ value, onChange, ...field }) => <Switch id={field.id} checked={!!value} onCheckedChange={onChange} />}
          </FormField>
        )}
        {extra.includes("address") && (
          <FormField control={form.control} name="address" label={t("common.address")}>
            {(field) => <Input {...field} value={field.value ?? ""} />}
          </FormField>
        )}
        {extra.includes("isDefault") && !row?.isVirtual && (
          <FormField control={form.control} name="isDefault" label={t("settings.isDefault")} orientation="horizontal">
            {({ value, onChange, ...field }) => <Switch id={field.id} checked={!!value} onCheckedChange={onChange} />}
          </FormField>
        )}
      </FieldGroup>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? t("common.saving") : t("common.save")}
        </Button>
      </div>
    </form>
  );
}

/** Add/edit/deactivate table for any lookup kind (areas, units, godowns…). */
export function LookupTable({ kind, rows, title }: { kind: LookupKind; rows: LookupRow[]; title: string }) {
  const t = useTranslations();
  const [editing, setEditing] = useState<LookupRow | null>(null);
  const { run } = useAction(setLookupActive);
  const extra = LOOKUP_CONFIG[kind].extra;

  const columns: Column<LookupRow>[] = [
    {
      key: "name",
      header: t("common.name"),
      cell: (r) => (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{r.name}</span>
          {r.isDefault && <Badge variant="secondary">{t("settings.default")}</Badge>}
          {r.isVirtual && <Badge variant="outline">{t("settings.virtual")}</Badge>}
        </div>
      ),
    },
    { key: "nameBn", header: t("common.nameBn"), cell: (r) => r.nameBn ?? "—", hideOnMobile: true },
    ...(extra.includes("shortName")
      ? [
          {
            key: "shortName",
            header: t("settings.shortName"),
            cell: (r: LookupRow) => (
              <span>
                {r.shortName}
                {r.allowDecimal && <span className="ml-2 text-xs text-muted-foreground">{t("settings.decimalOk")}</span>}
              </span>
            ),
          },
        ]
      : []),
    ...(extra.includes("address")
      ? [{ key: "address", header: t("common.address"), cell: (r: LookupRow) => r.address ?? "—", hideOnMobile: true }]
      : []),
    { key: "usage", header: t("settings.usage"), cell: (r) => r.usage ?? 0, align: "right", hideOnMobile: true },
    {
      key: "status",
      header: t("common.status"),
      cell: (r) =>
        r.isActive ? (
          <Badge variant="secondary" className="bg-success/12 text-success">
            {t("common.active")}
          </Badge>
        ) : (
          <Badge variant="outline">{t("common.inactive")}</Badge>
        ),
    },
    {
      key: "actions",
      header: <span className="sr-only">{t("common.actions")}</span>,
      align: "right",
      cell: (r) => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="icon-sm" onClick={() => setEditing(r)} aria-label={t("common.edit")}>
            <PencilIcon />
          </Button>
          {!r.isVirtual && !(r.isDefault && r.isActive) && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() =>
                run({ kind, id: r.id, isActive: !r.isActive }, { success: t("common.updated") })
              }
              aria-label={r.isActive ? t("common.deactivate") : t("common.activate")}
              title={r.isActive ? t("common.deactivate") : t("common.activate")}
            >
              <PowerIcon className={r.isActive ? "text-muted-foreground" : "text-success"} />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        <FormDialog
          title={t("settings.addItem", { item: title })}
          trigger={
            <Button size="sm">
              <PlusIcon data-icon="inline-start" />
              {t("common.add")}
            </Button>
          }
        >
          {({ close }) => <LookupForm kind={kind} onDone={close} />}
        </FormDialog>
      </div>
      <DataTable columns={columns} data={rows} rowKey={(r) => r.id} rowMuted={(r) => !r.isActive} />
      <FormDialog
        title={t("settings.editItem", { item: title })}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      >
        {() => editing && <LookupForm kind={kind} row={editing} onDone={() => setEditing(null)} />}
      </FormDialog>
    </div>
  );
}
