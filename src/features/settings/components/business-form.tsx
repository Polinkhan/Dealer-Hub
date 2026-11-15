"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { DownloadIcon, ImageUpIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/shared/form-field";
import { applyFieldErrors, useAction } from "@/hooks/use-action";
import { DEFAULT_PREFIXES, DOC_KEYS } from "@/lib/doc-number";
import { removeLogo, updateBusiness, uploadLogo } from "../actions";
import { businessSchema, type BusinessInput } from "../schema";
import type { BusinessSettings } from "../service";

function LogoCard({ hasLogo }: { hasLogo: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [version, setVersion] = useState(0);
  const { run: runRemove } = useAction(removeLogo);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("settings.logo")}</CardTitle>
        <CardDescription>{t("settings.logoHint")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-4">
        <div className="flex size-20 items-center justify-center overflow-hidden rounded-lg border bg-muted/40">
          {hasLogo ? (
            // eslint-disable-next-line @next/next/no-img-element -- served by a route handler, not static
            <img src={`/api/logo?v=${version}`} alt="" className="size-full object-contain" />
          ) : (
            <ImageUpIcon className="size-6 text-muted-foreground" />
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const data = new FormData();
            data.set("logo", file);
            startTransition(async () => {
              const result = await uploadLogo(data);
              if (result.ok) {
                toast.success(t("common.saved"));
                setVersion((v) => v + 1);
                router.refresh();
              } else toast.error(result.error);
              if (input.current) input.current.value = "";
            });
          }}
        />
        <Button variant="outline" disabled={pending} onClick={() => input.current?.click()}>
          <ImageUpIcon data-icon="inline-start" />
          {t("settings.uploadLogo")}
        </Button>
        {hasLogo && (
          <Button variant="ghost" onClick={() => runRemove({}, { success: t("common.saved") })}>
            <Trash2Icon data-icon="inline-start" />
            {t("common.delete")}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function BackupCard() {
  const t = useTranslations("settings");
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("backup")}</CardTitle>
        <CardDescription>{t("backupHint")}</CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild variant="outline">
          <a href="/api/backup" download>
            <DownloadIcon data-icon="inline-start" />
            {t("downloadBackup")}
          </a>
        </Button>
      </CardContent>
    </Card>
  );
}

export function BusinessForm({ settings }: { settings: BusinessSettings }) {
  const t = useTranslations();
  const form = useForm<BusinessInput>({
    resolver: zodResolver(businessSchema),
    defaultValues: {
      name: settings.name,
      nameBn: settings.nameBn ?? "",
      ownerName: settings.ownerName ?? "",
      phone: settings.phone ?? "",
      email: settings.email ?? "",
      address: settings.address ?? "",
      addressBn: settings.addressBn ?? "",
      tradeLicenseNo: settings.tradeLicenseNo ?? "",
      binNo: settings.binNo ?? "",
      memoFooter: settings.memoFooter ?? "",
      memoFooterBn: settings.memoFooterBn ?? "",
      allowNegativeStock: settings.allowNegativeStock,
      docPrefixes: settings.docPrefixes,
    },
  });
  const { run, pending } = useAction(updateBusiness);

  const text = (name: keyof BusinessInput, label: string, opts: { required?: boolean; bn?: boolean } = {}) => (
    <FormField control={form.control} name={name} label={label} required={opts.required}>
      {(field) => <Input {...field} value={(field.value as string | null) ?? ""} lang={opts.bn ? "bn" : undefined} />}
    </FormField>
  );

  return (
    <div className="space-y-6">
      <LogoCard hasLogo={!!settings.logoPath} />
      <form
        noValidate
        onSubmit={form.handleSubmit((values) =>
          run(values, { success: t("common.saved"), onError: (f) => void applyFieldErrors(form, f) }),
        )}
        className="space-y-6"
      >
        <Card>
          <CardHeader>
            <CardTitle>{t("settings.profile")}</CardTitle>
            <CardDescription>{t("settings.profileHint")}</CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              {text("name", t("settings.businessName"), { required: true })}
              {text("nameBn", t("settings.businessNameBn"), { bn: true })}
              {text("ownerName", t("settings.ownerName"))}
              {text("phone", t("common.phone"))}
              {text("email", t("settings.email"))}
              {text("tradeLicenseNo", t("settings.tradeLicenseNo"))}
              {text("binNo", t("settings.binNo"))}
              <div className="hidden sm:block" />
              {text("address", t("common.address"))}
              {text("addressBn", t("settings.addressBn"), { bn: true })}
            </FieldGroup>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("settings.memo")}</CardTitle>
            <CardDescription>{t("settings.memoHint")}</CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <FormField control={form.control} name="memoFooter" label={t("settings.memoFooter")}>
                {(field) => <Textarea {...field} value={field.value ?? ""} rows={3} />}
              </FormField>
              <FormField control={form.control} name="memoFooterBn" label={t("settings.memoFooterBn")}>
                {(field) => <Textarea {...field} value={field.value ?? ""} rows={3} lang="bn" />}
              </FormField>
            </FieldGroup>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("settings.documents")}</CardTitle>
            <CardDescription>{t("settings.documentsHint")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {DOC_KEYS.map((key) => (
                <FormField key={key} control={form.control} name={`docPrefixes.${key}`} label={t(`settings.docKeys.${key}`)}>
                  {(field) => <Input {...field} placeholder={DEFAULT_PREFIXES[key]} className="uppercase" />}
                </FormField>
              ))}
            </div>
            <FormField
              control={form.control}
              name="allowNegativeStock"
              label={t("settings.allowNegativeStock")}
              description={t("settings.allowNegativeStockHint")}
              orientation="horizontal"
            >
              {({ value, onChange, ...field }) => <Switch id={field.id} checked={value} onCheckedChange={onChange} />}
            </FormField>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" disabled={pending}>
            {pending ? t("common.saving") : t("common.save")}
          </Button>
        </div>
      </form>
      <BackupCard />
    </div>
  );
}
