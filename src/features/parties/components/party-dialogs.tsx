"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { PencilIcon, PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/shared/form-dialog";
import type { PartyDetail, PartySide } from "../service";
import { PartyForm } from "./party-form";

type Areas = Array<{ id: string; name: string; nameBn: string | null }>;

export function AddPartyButton({ side, areas, trusted }: { side: PartySide; areas: Areas; trusted: boolean }) {
  const t = useTranslations("parties");
  const router = useRouter();
  const title = side === "CUSTOMER" ? t("addCustomer") : t("addSupplier");
  return (
    <FormDialog
      variant="sheet"
      title={title}
      trigger={
        <Button>
          <PlusIcon data-icon="inline-start" />
          {title}
        </Button>
      }
    >
      {({ close }) => (
        <PartyForm
          side={side}
          areas={areas}
          trusted={trusted}
          onDone={(id) => {
            close();
            if (id) router.push(`/${side === "CUSTOMER" ? "customers" : "suppliers"}/${id}`);
          }}
        />
      )}
    </FormDialog>
  );
}

export function EditPartyButton({ side, party, areas, trusted }: { side: PartySide; party: PartyDetail; areas: Areas; trusted: boolean }) {
  const t = useTranslations();
  return (
    <FormDialog
      variant="sheet"
      title={t("common.edit")}
      description={party.name}
      trigger={
        <Button variant="outline">
          <PencilIcon data-icon="inline-start" />
          {t("common.edit")}
        </Button>
      }
    >
      {({ close }) => <PartyForm side={side} party={party} areas={areas} trusted={trusted} onDone={() => close()} />}
    </FormDialog>
  );
}
