import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      // `server-only` throws outside React Server Components; services are plain modules in tests.
      "server-only": path.resolve(import.meta.dirname, "tests/stubs/server-only.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/global-setup.ts"],
    env: { DATABASE_URL: "file:./prisma/test.db", SESSION_SECRET: "test-secret-test-secret-test-secret" },
    // Posting tests share one SQLite file, so run test files one at a time.
    fileParallelism: false,
    testTimeout: 30_000,
  },
});
