import { randomBytes } from "node:crypto";
import { runMigrations } from "@repo/database/runner.ts";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPgOpsStore, type OpsStore } from "./store";

// Runs only when DATABASE_URL points at this machine. Uses a throwaway
// database next to it and drops it afterwards.
const url = process.env.DATABASE_URL;
const isLocal =
  url !== undefined &&
  ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);

describe.skipIf(!isLocal)("approvals against local Postgres", () => {
  const name = `roald_test_${randomBytes(4).toString("hex")}`;
  const admin = new Client({ connectionString: url });
  let pool: Pool;
  let store: OpsStore;

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE ${name}`);
    const testUrl = new URL(url as string);
    testUrl.pathname = `/${name}`;
    pool = new Pool({ connectionString: testUrl.toString(), max: 5 });
    const client = await pool.connect();
    try {
      await runMigrations(client);
    } finally {
      client.release();
    }
    store = createPgOpsStore(pool);
    for (const [id, verified] of [
      ["verified", true],
      ["unverified", false],
      ["no-business", true],
      ["sean", true],
    ]) {
      await pool.query(
        `INSERT INTO "user" (id, name, email, "emailVerified", "updatedAt")
         VALUES ($1, '', $1 || '@example.com', $2, now())`,
        [id, verified]
      );
    }
    await pool.query(
      `INSERT INTO businesses (owner_user_id, name, website, website_host, staff_count, role, locale)
       VALUES ('verified', 'Acme', 'acme.hk', 'acme.hk', '6-20', 'owner', 'zh-Hant')`
    );
  });

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${name}`);
    await admin.end();
  });

  it("starts every account as pending, and approves a verified one once", async () => {
    const before = await store.dashboardInput(["sean@example.com"]);
    expect(before.waitingForApproval).toBe(1);
    expect((await store.listSignUps()).map((s) => s.approvedAt)).toEqual([
      null,
      null,
      null,
      null,
    ]);

    expect(await store.approveAccount("verified", "sean@example.com")).toEqual({
      email: "verified@example.com",
      locale: "zh-Hant",
    });
    expect(await store.approveAccount("verified", "sean@example.com")).toBe(
      null
    );
    const after = await store.dashboardInput(["sean@example.com"]);
    expect(after.waitingForApproval).toBe(0);
  });

  it("refuses an unverified or unknown account, or one without a business", async () => {
    expect(await store.approveAccount("no-business", "s@example.com")).toBe(
      null
    );
    expect(
      await store.approveAccount("unverified", "s@example.com")
    ).toBeNull();
    expect(await store.approveAccount("nobody", "s@example.com")).toBeNull();
  });

  it("undoes an approval once", async () => {
    expect(await store.undoApproval("verified")).toBe(true);
    expect(await store.undoApproval("verified")).toBe(false);
  });
});
