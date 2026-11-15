import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { BUSINESS_TIMEZONE } from "@/lib/dates";
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE } from "./config";

// The UI language is a cookie (no /en or /bn URL prefix). The locale switcher
// sets it, and login sets it from the user's saved preference.
export default getRequestConfig(async () => {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(value) ? value : DEFAULT_LOCALE;
  return {
    locale,
    timeZone: BUSINESS_TIMEZONE,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
