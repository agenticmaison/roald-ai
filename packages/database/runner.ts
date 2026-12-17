import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ClientBase } from "pg";
import {
  checksum,
  type MigrationFile,
  pendingMigrations,
  sortMigrationFiles,
} from "./migrations.ts";

// Any fixed number: stops two runners migrating the same database at once.
const LOCK_ID = 727_165_001;

export const MIGRATIONS_DIR = join(import.meta.dirname, "migrations");

const readMigrations = async (
  dir: string
): Promise<(MigrationFile & { sql: string })[]> => {
  const files = sortMigrationFiles(await readdir(dir));
  return Promise.all(
    files.map(async (filename) => {
      const sql = await readFile(join(dir, filename), "utf8");
      return { filename, sql, checksum: checksum(sql) };
    })
  );
};

/**
 * Applies every pending migration in `dir`, each in its own transaction, and
 * returns the file names applied. Fails if an applied file has changed.
 */
export const runMigrations = async (
  client: ClientBase,
  dir: string = MIGRATIONS_DIR,
  log: (line: string) => void = () => undefined
): Promise<string[]> => {
  await client.query("SELECT pg_advisory_lock($1)", [LOCK_ID]);
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    const local = await readMigrations(dir);
    const { rows: applied } = await client.query<MigrationFile>(
      "SELECT filename, checksum FROM schema_migrations ORDER BY filename"
    );
    const pending = pendingMigrations(local, applied);
    for (const migration of pending) {
      const { sql } = local.find(
        (m) => m.filename === migration.filename
      ) as MigrationFile & { sql: string };
      log(`applying ${migration.filename}`);
      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2)",
          [migration.filename, migration.checksum]
        );
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw new Error(`Migration ${migration.filename} failed`, {
          cause: error,
        });
      }
    }
    return pending.map((m) => m.filename);
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [LOCK_ID]);
  }
};
