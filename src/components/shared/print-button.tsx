"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { PrinterIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Opens a print page in a new tab. */
export function PrintLink({ href, label, variant = "outline" }: { href: string; label?: string; variant?: "outline" | "default" | "ghost" }) {
  const t = useTranslations("common");
  return (
    <Button asChild variant={variant}>
      <Link href={href} target="_blank" rel="noopener">
        <PrinterIcon data-icon="inline-start" />
        {label ?? t("print")}
      </Link>
    </Button>
  );
}

/** Print button for print pages; with `auto` the dialog opens on load. */
export function PrintButton({ auto }: { auto?: boolean }) {
  const t = useTranslations("common");
  useEffect(() => {
    if (!auto) return;
    const timer = setTimeout(() => window.print(), 400);
    return () => clearTimeout(timer);
  }, [auto]);
  return (
    <Button onClick={() => window.print()} className="no-print">
      <PrinterIcon data-icon="inline-start" />
      {t("print")}
    </Button>
  );
}
