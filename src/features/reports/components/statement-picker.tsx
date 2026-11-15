"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { FileTextIcon, PrinterIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/shared/select-field";
import { PartyCombobox } from "@/features/parties/components/party-combobox";
import type { PartyOption } from "@/features/parties/service";
import { presetRange } from "@/lib/dates";

export function StatementPicker({ allowSuppliers }: { allowSuppliers: boolean }) {
  const t = useTranslations();
  const [side, setSide] = useState<"CUSTOMER" | "SUPPLIER">("CUSTOMER");
  const [party, setParty] = useState<PartyOption | null>(null);
  const initial = presetRange("thisFiscalYear");
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const query = `from=${from}&to=${to}`;
  const profile = party ? `/${side === "CUSTOMER" ? "customers" : "suppliers"}/${party.id}?${query}` : "";

  return (
    <div className="space-y-4">
      {allowSuppliers && (
        <Field>
          <FieldLabel>{t("parties.kind")}</FieldLabel>
          <SelectField
            value={side}
            onChange={(v) => {
              setSide((v ?? "CUSTOMER") as "CUSTOMER" | "SUPPLIER");
              setParty(null);
            }}
            options={[
              { value: "CUSTOMER", label: t("enums.partyKind.CUSTOMER") },
              { value: "SUPPLIER", label: t("enums.partyKind.SUPPLIER") },
            ]}
          />
        </Field>
      )}
      <Field>
        <FieldLabel>{side === "CUSTOMER" ? t("common.customer") : t("common.supplier")}</FieldLabel>
        <PartyCombobox key={side} side={side} value={party} onChange={setParty} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field>
          <FieldLabel>{t("common.from")}</FieldLabel>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field>
          <FieldLabel>{t("common.to")}</FieldLabel>
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button asChild disabled={!party}>
          <Link href={party ? `/print/statement/${party.id}?${query}` : "#"} target="_blank" aria-disabled={!party} className={!party ? "pointer-events-none opacity-50" : undefined}>
            <PrinterIcon data-icon="inline-start" />
            {t("parties.printStatement")}
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link href={profile || "#"} aria-disabled={!party} className={!party ? "pointer-events-none opacity-50" : undefined}>
            <FileTextIcon data-icon="inline-start" />
            {t("parties.ledger")}
          </Link>
        </Button>
      </div>
    </div>
  );
}
