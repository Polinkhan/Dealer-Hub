import type { ReactNode } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeftIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PrintButton } from "@/components/shared/print-button";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { getFormat } from "@/lib/format-server";

interface PrintShellProps {
  ctx: Ctx;
  /** Document title, e.g. "Cash memo". */
  title: string;
  /** Number and date shown under the title. */
  meta?: ReactNode;
  children: ReactNode;
  backHref: string;
  /** Open the print dialog on load (?auto=1). */
  auto?: boolean;
  /** Show the memo footer text from settings. */
  showFooter?: boolean;
}

/** A4 page with the business letterhead. Every printed document uses it. */
export async function PrintShell({ ctx, title, meta, children, backHref, auto, showFooter = true }: PrintShellProps) {
  const [business, t, fmt] = await Promise.all([
    db.business.findUniqueOrThrow({ where: { id: ctx.businessId } }),
    getTranslations("print"),
    getFormat(),
  ]);
  const bn = fmt.locale === "bn";
  const address = (bn && business.addressBn) || business.address;
  const footer = (bn && business.memoFooterBn) || business.memoFooter;

  return (
    <div className="min-h-svh bg-muted/40 py-6 print:bg-white print:py-0">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] items-center justify-between px-4">
        <Button asChild variant="ghost">
          <Link href={backHref}>
            <ArrowLeftIcon data-icon="inline-start" />
            {t("back")}
          </Link>
        </Button>
        <PrintButton auto={auto} />
      </div>
      <article className="mx-auto min-h-[270mm] max-w-[210mm] bg-white p-[12mm] text-[13px] leading-relaxed text-black shadow-sm print:min-h-0 print:max-w-none print:p-0 print:shadow-none">
        <header className="flex items-start justify-between gap-6 border-b-2 border-black pb-3">
          <div className="flex items-start gap-3">
            {business.logoPath && (
              // eslint-disable-next-line @next/next/no-img-element -- served by a route handler
              <img src="/api/logo" alt="" className="h-16 w-16 object-contain" />
            )}
            <div>
              <h1 className="text-2xl leading-tight font-bold">{fmt.name(business)}</h1>
              {address && <p>{address}</p>}
              <p>
                {[business.phone && `${t("phone")}: ${business.phone}`, business.email].filter(Boolean).join(" · ")}
              </p>
              {(business.tradeLicenseNo || business.binNo) && (
                <p className="text-xs">
                  {[business.tradeLicenseNo && `${t("tradeLicense")}: ${business.tradeLicenseNo}`, business.binNo && `BIN: ${business.binNo}`].filter(Boolean).join(" · ")}
                </p>
              )}
            </div>
          </div>
          <div className="text-right">
            <p className="inline-block rounded border-2 border-black px-3 py-1 text-base font-bold tracking-wide uppercase">{title}</p>
            {meta && <div className="mt-2 text-sm">{meta}</div>}
          </div>
        </header>
        <main className="py-4">{children}</main>
        {showFooter && footer && <footer className="mt-6 border-t pt-2 text-center text-xs text-neutral-600">{footer}</footer>}
        <p className="mt-2 text-right text-[10px] text-neutral-500">
          {t("printedOn", { date: fmt.dateTime(new Date()) })}
        </p>
      </article>
    </div>
  );
}

/** Two signature lines at the bottom of a document. */
export function Signatures({ left, right }: { left: string; right: string }) {
  return (
    <div className="mt-16 grid grid-cols-2 gap-16 text-center text-xs">
      <div className="border-t border-black pt-1">{left}</div>
      <div className="border-t border-black pt-1">{right}</div>
    </div>
  );
}
