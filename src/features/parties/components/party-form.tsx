"use client";

import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/shared/form-field";
import { MoneyInput } from "@/components/shared/money-input";
import { SelectField } from "@/components/shared/select-field";
import { applyFieldErrors, useAction } from "@/hooks/use-action";
import { useFormat } from "@/hooks/use-format";
import { todayInput } from "@/lib/dates";
import { saveParty } from "../actions";
import { partySchema, type PartyInput } from "../schema";
import type { PartyDetail, PartySide } from "../service";

const CUSTOMER_TYPES = ["RETAILER", "CONTRACTOR", "END_USER", "SUB_DEALER", "OTHER"] as const;

interface PartyFormProps {
  side: PartySide;
  party?: PartyDetail;
  areas: Array<{ id: string; name: string; nameBn: string | null }>;
  /** Owner/manager: may set credit terms and opening balance. */
  trusted: boolean;
  onDone: (id?: string) => void;
}

export function PartyForm({ side, party, areas, trusted, onDone }: PartyFormProps) {
  const t = useTranslations();
  const fmt = useFormat();
  const form = useForm<PartyInput>({
    resolver: zodResolver(partySchema),
    defaultValues: {
      id: party?.id,
      kind: party?.kind ?? side,
      name: party?.name ?? "",
      nameBn: party?.nameBn ?? "",
      contactPerson: party?.contactPerson ?? "",
      phone: party?.phone ?? "",
      altPhone: party?.altPhone ?? "",
      email: party?.email ?? "",
      address: party?.address ?? "",
      areaId: party?.areaId ?? null,
      nidNo: party?.nidNo ?? "",
      customerType: party?.customerType ?? (side === "CUSTOMER" ? "RETAILER" : null),
      creditLimit: party?.creditLimit ?? 0,
      creditDays: party?.creditDays ?? 0,
      dealerCode: party?.dealerCode ?? "",
      officerName: party?.officerName ?? "",
      officerPhone: party?.officerPhone ?? "",
      securityDeposit: party?.securityDeposit ?? 0,
      note: party?.note ?? "",
      isActive: party?.isActive ?? true,
      openingBalance: party?.openingBalance ?? 0,
      openingDate: party?.openingDate ?? todayInput(),
    },
  });
  const kind = useWatch({ control: form.control, name: "kind" });
  const isCustomer = kind !== "SUPPLIER";
  const isSupplier = kind !== "CUSTOMER";
  const { run, pending } = useAction(saveParty);

  const kindOptions = (side === "CUSTOMER" ? (["CUSTOMER", "BOTH"] as const) : (["SUPPLIER", "BOTH"] as const)).map((k) => ({
    value: k,
    label: t(`enums.partyKind.${k}`),
  }));

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={form.handleSubmit((v) =>
        run(v, {
          success: t("common.saved"),
          onSuccess: (data) => onDone(data.id),
          onError: (f) => void applyFieldErrors(form, f),
        }),
      )}
    >
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <FormField control={form.control} name="name" label={t("common.name")} required className="sm:col-span-2">
          {(field) => <Input {...field} autoFocus />}
        </FormField>
        <FormField control={form.control} name="nameBn" label={t("common.nameBn")}>
          {(field) => <Input {...field} value={field.value ?? ""} />}
        </FormField>
        <FormField control={form.control} name="kind" label={t("parties.kind")}>
          {(field) => <SelectField id={field.id} value={field.value} onChange={(v) => field.onChange(v)} options={kindOptions} />}
        </FormField>
        <FormField control={form.control} name="phone" label={t("common.phone")}>
          {(field) => <Input {...field} value={field.value ?? ""} type="tel" />}
        </FormField>
        <FormField control={form.control} name="altPhone" label={t("parties.altPhone")}>
          {(field) => <Input {...field} value={field.value ?? ""} type="tel" />}
        </FormField>
        <FormField control={form.control} name="contactPerson" label={t("parties.contactPerson")}>
          {(field) => <Input {...field} value={field.value ?? ""} />}
        </FormField>
        <FormField control={form.control} name="areaId" label={t("parties.area")}>
          {(field) => (
            <SelectField
              id={field.id}
              value={field.value}
              onChange={field.onChange}
              options={areas.map((a) => ({ value: a.id, label: fmt.name(a) }))}
              noneLabel={t("common.none")}
            />
          )}
        </FormField>
        <FormField control={form.control} name="address" label={t("common.address")} className="sm:col-span-2">
          {(field) => <Input {...field} value={field.value ?? ""} />}
        </FormField>
      </FieldGroup>

      {isCustomer && (
        <FieldSet>
          <FieldLegend>{t("parties.customerTerms")}</FieldLegend>
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <FormField control={form.control} name="customerType" label={t("parties.customerType")}>
              {(field) => (
                <SelectField
                  id={field.id}
                  value={field.value}
                  onChange={(v) => field.onChange(v)}
                  options={CUSTOMER_TYPES.map((c) => ({ value: c, label: t(`enums.customerType.${c}`) }))}
                />
              )}
            </FormField>
            <FormField control={form.control} name="nidNo" label={t("parties.nid")}>
              {(field) => <Input {...field} value={field.value ?? ""} />}
            </FormField>
            {trusted && (
              <>
                <FormField control={form.control} name="creditLimit" label={t("parties.creditLimit")} description={t("parties.creditLimitHint")}>
                  {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
                </FormField>
                <FormField control={form.control} name="creditDays" label={t("parties.creditDays")} description={t("parties.creditDaysHint")}>
                  {(field) => (
                    <Input
                      {...field}
                      type="number"
                      min={0}
                      max={365}
                      value={field.value || ""}
                      onChange={(e) => field.onChange(Number(e.target.value) || 0)}
                    />
                  )}
                </FormField>
              </>
            )}
          </FieldGroup>
        </FieldSet>
      )}

      {isSupplier && (
        <FieldSet>
          <FieldLegend>{t("parties.companyDetails")}</FieldLegend>
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <FormField control={form.control} name="dealerCode" label={t("parties.dealerCode")} description={t("parties.dealerCodeHint")}>
              {(field) => <Input {...field} value={field.value ?? ""} />}
            </FormField>
            <FormField control={form.control} name="securityDeposit" label={t("parties.securityDeposit")} description={t("parties.securityDepositHint")}>
              {(field) => <MoneyInput id={field.id} value={field.value} onChange={field.onChange} />}
            </FormField>
            <FormField control={form.control} name="officerName" label={t("parties.officerName")}>
              {(field) => <Input {...field} value={field.value ?? ""} />}
            </FormField>
            <FormField control={form.control} name="officerPhone" label={t("parties.officerPhone")}>
              {(field) => <Input {...field} value={field.value ?? ""} type="tel" />}
            </FormField>
          </FieldGroup>
        </FieldSet>
      )}

      {trusted && (
        <FieldSet>
          <FieldLegend>{t("common.openingBalance")}</FieldLegend>
          <FormField control={form.control} name="openingBalance" description={t("parties.openingHint")}>
            {(field) => {
              const owesUs = field.value >= 0;
              return (
                <div className="grid gap-3 sm:grid-cols-[1fr_1fr_10rem]">
                  <SelectField
                    value={owesUs ? "receivable" : "payable"}
                    onChange={(v) => field.onChange(v === "payable" ? -Math.abs(field.value) : Math.abs(field.value))}
                    options={[
                      { value: "receivable", label: t("parties.theyOweUs") },
                      { value: "payable", label: t("parties.weOweThem") },
                    ]}
                  />
                  <MoneyInput
                    id={field.id}
                    value={Math.abs(field.value)}
                    onChange={(paisa) => field.onChange(owesUs ? paisa : -paisa)}
                  />
                  <Input
                    type="date"
                    aria-label={t("accounts.openingDate")}
                    value={form.getValues("openingDate")}
                    onChange={(e) => form.setValue("openingDate", e.target.value)}
                  />
                </div>
              );
            }}
          </FormField>
        </FieldSet>
      )}

      <FormField control={form.control} name="note" label={t("common.note")}>
        {(field) => <Textarea {...field} value={field.value ?? ""} rows={2} />}
      </FormField>
      {party && (
        <FormField control={form.control} name="isActive" label={t("common.active")} orientation="horizontal">
          {({ value, onChange, ...field }) => <Switch id={field.id} checked={value} onCheckedChange={onChange} />}
        </FormField>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => onDone()}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? t("common.saving") : t("common.save")}
        </Button>
      </div>
    </form>
  );
}
