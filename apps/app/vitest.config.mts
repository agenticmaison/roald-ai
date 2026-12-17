import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests for apps/app (the Playwright E2E lives in e2e/ and is run with
// `npm run e2e`). The tsconfig keeps JSX as written for Next; tests compile it.
export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  resolve: {
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
  test: {
    include: [
      "app/**/*.test.ts",
      "lib/**/*.test.ts",
      "components/**/*.test.ts",
    ],
  },
});
