import { defineConfig } from "vitest/config";

// The package's tsconfig keeps JSX as written (for Next); tests compile it.
export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
});
