import { existsSync } from "node:fs";
import { join } from "node:path";

// Fills DATABASE_URL for the scripts when the shell has not set it:
// packages/database/.env first, then apps/app/.env.local. Both are git-ignored.
// Prefers DATABASE_URL_UNPOOLED when present (e.g. Neon direct connection for
// pg_advisory_lock during migrations).
export const loadDatabaseUrl = (): string => {
  const candidates = [
    join(import.meta.dirname, "..", ".env"),
    join(import.meta.dirname, "..", "..", "..", "apps", "app", ".env.local"),
  ];
  for (const file of candidates) {
    if (process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL) {
      break;
    }
    if (existsSync(file)) {
      process.loadEnvFile(file);
    }
  }
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Put it in apps/app/.env.local or packages/database/.env."
    );
  }
  return url;
};
