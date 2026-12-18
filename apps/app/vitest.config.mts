import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests for apps/app (the Playwright E2E lives in e2e/ and is run with
// `pnpm e2e`). The tsconfig keeps JSX as written for Next; tests compile it.
export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
      // The design system imports itself by name. Next resolves that through
      // tsconfig paths; pnpm doesn't link a package into itself.
      "@repo/design-system": fileURLToPath(
        new URL("../../packages/design-system", import.meta.url)
      ),
    },
  },
  test: {
    include: [
      "app/**/*.test.ts",
      "lib/**/*.test.ts",
      "components/**/*.test.ts",
    ],
  },
});
