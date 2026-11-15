import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Locale comes from a cookie (no /en or /bn URL prefix); see src/i18n/request.ts.
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // Self-contained server in .next/standalone, built on GitHub and copied to
  // the VPS (see docs/DEPLOY.md). Only the traced node_modules are included.
  output: "standalone",
  // Cache Components is deliberately off. Every page is behind login and reads
  // live ledger balances, so there is no static shell worth prerendering, and
  // the previous (fully dynamic) model keeps data access simple.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
