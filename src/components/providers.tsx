"use client";

import { useEffect } from "react";
import { MotionConfig } from "motion/react";
import { ThemeProvider } from "next-themes";
import { useLocale } from "next-intl";
import { z } from "zod";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

/** Keep zod's built-in validation messages in the UI language. */
function ZodLocale() {
  const locale = useLocale();
  useEffect(() => {
    z.config(locale === "bn" ? z.locales.bn() : z.locales.en());
  }, [locale]);
  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {/* "user": every animation respects the OS reduced-motion setting. */}
      <MotionConfig reducedMotion="user">
        <TooltipProvider delayDuration={300}>
          <ZodLocale />
          {children}
          <Toaster richColors position="top-right" />
        </TooltipProvider>
      </MotionConfig>
    </ThemeProvider>
  );
}
