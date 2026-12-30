import { randomBytes } from "node:crypto";
import { runMigrations } from "@repo/database/runner.ts";
import { setLogWriter } from "@repo/log";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createModelClient } from "./client";
import { completion, jsonResponse, TEST_MODEL, testEnv } from "./test-helpers";
import { insertUsage } from "./usage";

// Runs only when DATABASE_URL is set and points at this machine. Uses a
// throwaway database next to the one in DATABASE_URL and drops it afterwards.
const url = process.env.DATABASE_URL;
const isLocal =
  url !== undefined &&
  ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);

describe.skipIf(!isLocal)("model_usage against local Postgres", () => {
  const name = `maison_test_${randomBytes(4).toString("hex")}`;
  const admin = new Client({ connectionString: url });
  let pool: Pool;
  const restore = setLogWriter(() => undefined);

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE ${name}`);
    const testUrl = new URL(url as string);
    testUrl.pathname = `/${name}`;
    pool = new Pool({ connectionString: testUrl.toString() });
    const client = await pool.connect();
    try {
      await runMigrations(client);
    } finally {
      client.release();
    }
  });

  afterAll(async () => {
    setLogWriter(restore);
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${name}`);
    await admin.end();
  });

  const clientWith = (response: Response) =>
    createModelClient({
      apiKey: "sk-or-test",
      env: testEnv(),
      fetch: () => Promise.resolve(response),
      recordUsage: (row) => insertUsage(pool, row),
      sleep: () => Promise.resolve(),
    });

  it("writes exactly one row for a successful call", async () => {
    await clientWith(jsonResponse(completion("hi"))).complete({
      purpose: "interview",
      messages: [{ role: "user", content: "hello" }],
      subject: {
        type: "interview",
        id: "11111111-1111-4111-8111-111111111111",
      },
    });
    const { rows } = await pool.query(
      "SELECT * FROM model_usage WHERE subject_id = '11111111-1111-4111-8111-111111111111'"
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      purpose: "interview",
      requested_model: TEST_MODEL,
      served_model: TEST_MODEL,
      served_provider: "TestCloud",
      prompt_tokens: 10,
      completion_tokens: 5,
      cost_usd: "0.00010000",
      ok: true,
      error: null,
      subject_type: "interview",
    });
    expect(rows[0].latency_ms).toBeGreaterThanOrEqual(0);
  });

  it("writes exactly one row for a failed call", async () => {
    const before = await pool.query(
      "SELECT count(*)::int AS n FROM model_usage"
    );
    await expect(
      clientWith(jsonResponse({}, 400)).complete({
        purpose: "interview",
        messages: [{ role: "user", content: "hello" }],
      })
    ).rejects.toThrow();
    const { rows } = await pool.query(
      "SELECT ok, error FROM model_usage ORDER BY created_at DESC LIMIT 1"
    );
    const after = await pool.query(
      "SELECT count(*)::int AS n FROM model_usage"
    );
    expect(after.rows[0].n - before.rows[0].n).toBe(1);
    expect(rows[0]).toEqual({ ok: false, error: "http_400" });
  });
});
