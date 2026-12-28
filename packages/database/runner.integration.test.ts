import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runMigrations } from "./runner.ts";

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// Runs only when DATABASE_URL is set and points at this machine. It creates a
// throwaway database next to the one in DATABASE_URL and drops it afterwards.
const url = process.env.DATABASE_URL;
const isLocal =
  url !== undefined &&
  ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);

describe.skipIf(!isLocal)("migrations against local Postgres", () => {
  const name = `maison_test_${randomBytes(4).toString("hex")}`;
  const admin = new Client({ connectionString: url });
  let client: Client;

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE ${name}`);
    const testUrl = new URL(url as string);
    testUrl.pathname = `/${name}`;
    client = new Client({ connectionString: testUrl.toString() });
    await client.connect();
  });

  afterAll(async () => {
    await client?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${name}`);
    await admin.end();
  });

  it("applies every migration once, then nothing", async () => {
    const first = await runMigrations(client);
    expect(first).toContain("0001_extensions.sql");
    expect(await runMigrations(client)).toEqual([]);
    const { rows } = await client.query(
      "SELECT filename, length(checksum) AS len FROM schema_migrations ORDER BY filename"
    );
    expect(rows.map((r) => r.filename)).toEqual(first);
    expect(rows.every((r) => r.len === 64)).toBe(true);
  });

  it("makes gen_random_uuid() available", async () => {
    const { rows } = await client.query<{ id: string }>(
      "SELECT gen_random_uuid()::text AS id"
    );
    expect(rows[0]?.id).toMatch(UUID_V4);
  });
});
