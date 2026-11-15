"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { useTranslations } from "next-intl";
import { ArrowLeftRightIcon, BanknoteIcon, LandmarkIcon, PencilIcon, PlusIcon, SmartphoneIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { FormDialog } from "@/components/shared/form-dialog";
import { MoneyText } from "@/components/shared/money-text";
import { useFormat } from "@/hooks/use-format";
import { cn } from "@/lib/utils";
import type { AccountOption, AccountRow } from "../service";
import { AccountForm } from "./account-form";
import { TransferForm } from "./transfer-form";

const ICONS = { CASH: BanknoteIcon, BANK: LandmarkIcon, MOBILE: SmartphoneIcon } as const;

export function AccountsToolbar({ accounts }: { accounts: AccountOption[] }) {
  const t = useTranslations();
  return (
    <>
      <Button asChild variant="outline">
        <Link href="/accounts/transfers">{t("accounts.transfers")}</Link>
      </Button>
      <FormDialog
        title={t("accounts.newTransfer")}
        description={t("accounts.newTransferHint")}
        trigger={
          <Button variant="outline">
            <ArrowLeftRightIcon data-icon="inline-start" />
            {t("accounts.transfer")}
          </Button>
        }
      >
        {({ close }) => <TransferForm accounts={accounts} onDone={close} />}
      </FormDialog>
      <FormDialog
        title={t("accounts.addAccount")}
        className="sm:max-w-2xl"
        trigger={
          <Button>
            <PlusIcon data-icon="inline-start" />
            {t("accounts.addAccount")}
          </Button>
        }
      >
        {({ close }) => <AccountForm onDone={close} />}
      </FormDialog>
    </>
  );
}

export function AccountCards({ accounts }: { accounts: AccountRow[] }) {
  const t = useTranslations();
  const fmt = useFormat();
  const [editing, setEditing] = useState<AccountRow | null>(null);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {accounts.map((a, i) => {
          const Icon = ICONS[a.type];
          const detail =
            a.type === "BANK"
              ? [a.bankName, a.branch, a.accountNo].filter(Boolean).join(" · ")
              : a.type === "MOBILE"
                ? [a.mobileProvider, a.mobileNo].filter(Boolean).join(" · ")
                : t("enums.accountType.CASH");
          return (
            <motion.div key={a.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
              <Card className={cn("hover-lift h-full gap-0 py-0", !a.isActive && "opacity-60")}>
                <CardContent className="space-y-4 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Icon className="size-4.5" />
                      </div>
                      <div className="min-w-0">
                        <Link href={`/accounts/${a.id}`} className="block truncate font-medium hover:underline">
                          {fmt.name(a)}
                        </Link>
                        <p className="truncate text-xs text-muted-foreground">{detail || t(`enums.accountType.${a.type}`)}</p>
                      </div>
                    </div>
                    <Button variant="ghost" size="icon-sm" onClick={() => setEditing(a)} aria-label={t("common.edit")}>
                      <PencilIcon />
                    </Button>
                  </div>
                  <div className="flex items-end justify-between gap-2">
                    <MoneyText value={a.balance} tone="signed" className="text-2xl font-semibold tracking-tight" />
                    <div className="flex gap-1">
                      {a.isDefault && <Badge variant="secondary">{t("settings.default")}</Badge>}
                      {!a.isActive && <Badge variant="outline">{t("common.inactive")}</Badge>}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          );
        })}
      </div>
      <FormDialog
        title={t("accounts.editAccount")}
        className="sm:max-w-2xl"
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
      >
        {() => editing && <AccountForm account={editing} onDone={() => setEditing(null)} />}
      </FormDialog>
    </>
  );
}
