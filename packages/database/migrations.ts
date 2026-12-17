import { createHash } from "node:crypto";

// Pure helpers for the migration runner. No database access here, so they
// can be unit-tested on their own.

export const MIGRATION_FILE = /^(\d{4})_[a-z0-9]+(?:_[a-z0-9]+)*\.sql$/;

export interface MigrationFile {
  checksum: string;
  filename: string;
}

export const checksum = (sql: string): string =>
  createHash("sha256").update(sql, "utf8").digest("hex");

/**
 * Keeps the `.sql` files, checks every name is `NNNN_description.sql` and
 * that no number repeats, and returns them in order.
 */
export const sortMigrationFiles = (files: string[]): string[] => {
  const sql = files.filter((file) => file.endsWith(".sql"));
  const seen = new Map<string, string>();
  for (const file of sql) {
    const match = MIGRATION_FILE.exec(file);
    if (!match) {
      throw new Error(
        `Bad migration file name "${file}": use NNNN_description.sql (lower case, digits, underscores).`
      );
    }
    const number = match[1] as string;
    const other = seen.get(number);
    if (other) {
      throw new Error(
        `Two migrations share number ${number}: "${other}" and "${file}".`
      );
    }
    seen.set(number, file);
  }
  return sql.sort();
};

/**
 * Compares the files on disk with the rows in `schema_migrations` and returns
 * the files still to apply, in order. Throws if an applied file has changed or
 * disappeared, or if a pending file sorts before one already applied.
 */
export const pendingMigrations = (
  local: MigrationFile[],
  applied: MigrationFile[]
): MigrationFile[] => {
  const byName = new Map(local.map((m) => [m.filename, m]));
  for (const row of applied) {
    const file = byName.get(row.filename);
    if (!file) {
      throw new Error(
        `Migration ${row.filename} was applied but its file is missing.`
      );
    }
    if (file.checksum !== row.checksum) {
      throw new Error(
        `Migration ${row.filename} changed after it was applied (checksum ${row.checksum} in the database, ${file.checksum} on disk). Add a new migration instead of editing an applied one.`
      );
    }
  }
  const appliedNames = new Set(applied.map((m) => m.filename));
  const lastApplied = [...appliedNames].sort().at(-1);
  const pending = local.filter((m) => !appliedNames.has(m.filename));
  for (const m of pending) {
    if (lastApplied && m.filename < lastApplied) {
      throw new Error(
        `Migration ${m.filename} is pending but sorts before ${lastApplied}, which is already applied. Renumber it.`
      );
    }
  }
  return pending;
};

/** The file name for the next migration after `files`. */
export const nextMigrationName = (
  files: string[],
  description: string
): string => {
  const slug = description
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!slug) {
    throw new Error("Give the migration a description, e.g. `create_users`.");
  }
  const last = sortMigrationFiles(files).at(-1);
  const next = last ? Number(last.slice(0, 4)) + 1 : 1;
  if (next > 9999) {
    throw new Error("Migration numbers have run out (max 9999).");
  }
  return `${String(next).padStart(4, "0")}_${slug}.sql`;
};
