"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { HandCoinsIcon, SendIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/shared/form-dialog";
import { PaymentForm, type PaymentFormProps } from "./payment-form";

type Props = Omit<PaymentFormProps, "onDone"> & {
  /** Open the money receipt after saving. */
  printAfter?: boolean;
  variant?: "default" | "outline";
  label?: string;
};

/** "Receive payment" / "Make payment" button with its dialog. */
export function PaymentDialogButton({ printAfter, variant = "default", label, ...props }: Props) {
  const t = useTranslations("payments");
  const router = useRouter();
  const title = label ?? (props.direction === "IN" ? t("receive") : t("pay"));
  const Icon = props.direction === "IN" ? HandCoinsIcon : SendIcon;
  return (
    <FormDialog
      title={title}
      trigger={
        <Button variant={variant}>
          <Icon data-icon="inline-start" />
          {title}
        </Button>
      }
    >
      {({ close }) => (
        <PaymentForm
          {...props}
          onDone={(result) => {
            close();
            if (result && printAfter && props.direction === "IN") router.push(`/print/payment/${result.id}?auto=1`);
          }}
        />
      )}
    </FormDialog>
  );
}
