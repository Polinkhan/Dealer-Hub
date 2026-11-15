import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ShieldAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export default async function ForbiddenPage() {
  const t = await getTranslations("auth");
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4 p-6 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <ShieldAlertIcon className="size-6" />
      </div>
      <h1 className="text-xl font-semibold">{t("forbiddenTitle")}</h1>
      <p className="max-w-md text-muted-foreground">{t("forbiddenBody")}</p>
      <Button asChild>
        <Link href="/dashboard">{t("goToDashboard")}</Link>
      </Button>
    </main>
  );
}
