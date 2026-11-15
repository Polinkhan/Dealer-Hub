"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { LanguagesIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { setLocale } from "@/features/auth/actions";

/** One-click EN ⇄ বাং toggle. */
export function LocaleSwitcher() {
  const locale = useLocale();
  const t = useTranslations("nav");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const nextLocale = locale === "bn" ? "en" : "bn";

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              await setLocale(nextLocale);
              router.refresh();
            })
          }
          aria-label={t("language")}
        >
          <LanguagesIcon data-icon="inline-start" />
          {nextLocale === "bn" ? "বাং" : "EN"}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{t("language")}</TooltipContent>
    </Tooltip>
  );
}
