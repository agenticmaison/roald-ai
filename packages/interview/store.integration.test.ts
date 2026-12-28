import { randomBytes, randomUUID } from "node:crypto";
import { runMigrations } from "@repo/database/runner.ts";
import { setLogWriter } from "@repo/log";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { emptyRecord } from "./record";
import { createPgStore, SYNTHESIS_JOB, WEBSITE_READ_JOB } from "./store";
import type { BusinessForInterview, InterviewStore } from "./types";
import { runWebsiteRead } from "./website/read-job";

const ONE_PER_BUSINESS = /interviews_one_per_business/;

// Runs only when DATABASE_URL points at this machine. Uses a throwaway
// database next to it and drops it afterwards.
const url = process.env.DATABASE_URL;
const isLocal =
  url !== undefined &&
  ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);

describe.skipIf(!isLocal)("interview store against local Postgres", () => {
  const name = `roald_test_${randomBytes(4).toString("hex")}`;
  const admin = new Client({ connectionString: url });
  let pool: Pool;
  let store: InterviewStore;
  const restore = setLogWriter(() => undefined);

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
    store = createPgStore(pool);
  });

  afterAll(async () => {
    setLogWriter(restore);
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${name}`);
    await admin.end();
  });

  const signUp = async (host: string): Promise<BusinessForInterview> => {
    const userId = randomUUID();
    await pool.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "updatedAt")
       VALUES ($1, '', $2, true, now())`,
      [userId, `${userId}@example.com`]
    );
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO businesses (owner_user_id, name, website, website_host, staff_count, role)
       VALUES ($1, 'Acme', $2, $2, '6-20', 'owner') RETURNING id`,
      [userId, host]
    );
    return {
      id: (rows[0] as { id: string }).id,
      ownerUserId: userId,
      name: "Acme",
      description: null,
      website: host,
      websiteHost: host,
      staffCount: "6-20",
      role: "owner",
      roleOther: null,
    };
  };

  it("gives one free interview per business website", async () => {
    const first = await signUp("acme.com.hk");
    const second = await signUp("acme.com.hk");

    const started = await store.startInterview(first, first.ownerUserId, "en");
    expect(started).toMatchObject({ ok: true, created: true });

    // The same user again gets the same interview.
    const again = await store.startInterview(first, first.ownerUserId, "en");
    expect(again.ok && again.interview.id).toBe(
      started.ok && started.interview.id
    );
    expect(again).toMatchObject({ created: false });

    // Another account with the same host is refused.
    expect(
      await store.startInterview(second, second.ownerUserId, "zh-Hant")
    ).toEqual({ ok: false, reason: "taken" });
    expect(
      await store.isHostTakenByOther("acme.com.hk", second.ownerUserId)
    ).toBe(true);
    expect(
      await store.isHostTakenByOther("acme.com.hk", first.ownerUserId)
    ).toBe(false);

    // The database enforces it too.
    await expect(
      pool.query(
        "INSERT INTO interviews (website_host, locale) VALUES ('acme.com.hk', 'en')"
      )
    ).rejects.toThrow(ONE_PER_BUSINESS);

    // Deleting the first account doesn't free the host.
    await pool.query('DELETE FROM "user" WHERE id = $1', [first.ownerUserId]);
    expect(
      await store.startInterview(second, second.ownerUserId, "en")
    ).toEqual({ ok: false, reason: "taken" });

    const jobs = await pool.query("SELECT kind FROM jobs WHERE kind = $1", [
      WEBSITE_READ_JOB,
    ]);
    expect(jobs.rowCount).toBe(1);
  });

  it("runs a whole interview's bookkeeping", async () => {
    const business = await signUp("tools.com.hk");
    const started = await store.startInterview(
      business,
      business.ownerUserId,
      "en"
    );
    if (!started.ok) {
      throw new Error("not started");
    }
    const id = started.interview.id;

    // Website read: the site can't be fetched, so the interview starts anyway.
    const result = await runWebsiteRead(
      { interviewId: id },
      { signal: AbortSignal.timeout(5000), lastAttempt: false },
      {
        store,
        env: {},
        read: () => Promise.reject(new Error("unreachable")),
        complete: () => Promise.reject(new Error("not called")),
      }
    );
    expect(result).toEqual({ status: "unreadable" });
    let interview = await store.getInterview(id);
    expect(interview).toMatchObject({
      status: "in_progress",
      websiteStatus: "unreadable",
      websiteSummary: null,
    });

    // Messages: sequence numbers, and a resent client id is stored once.
    await store.insertMessage(id, {
      role: "roald",
      kind: "opening",
      content: "Hi",
    });
    const answer = {
      role: "user" as const,
      kind: "answer" as const,
      content: "Lost orders",
      clientMessageId: "abc12345",
    };
    expect(await store.insertMessage(id, answer)).toMatchObject({
      sequence: 2,
    });
    expect(await store.insertMessage(id, answer)).toBeNull();
    expect((await store.listMessages(id)).map((m) => m.sequence)).toEqual([
      1, 2,
    ]);

    // The reply lock.
    expect(await store.claimReply(id, 60_000)).toBe(true);
    expect(await store.claimReply(id, 60_000)).toBe(false);
    await store.releaseReply(id);
    expect(await store.claimReply(id, 60_000)).toBe(true);
    await store.releaseReply(id);

    // A newer record wins; an older one is ignored.
    const record = emptyRecord();
    record.needs_whatsapp_or_wechat = true;
    const coverage = { ...record.coverage, mandate: true };
    expect(await store.saveRecord(id, record, coverage, 2)).toBe(true);
    expect(await store.saveRecord(id, emptyRecord(), record.coverage, 1)).toBe(
      false
    );
    interview = await store.getInterview(id);
    expect(interview).toMatchObject({
      recordThroughSequence: 2,
      recordVersion: 1,
      needsWhatsappOrWechat: true,
      coverage: { mandate: true },
    });

    // Active time is capped per heartbeat and by real time between them.
    await store.addActiveTime(id, 500);
    await store.addActiveTime(id, 30);
    interview = await store.getInterview(id);
    expect(interview?.activeSeconds).toBeLessThanOrEqual(31);
    expect(interview?.activeSeconds).toBeGreaterThanOrEqual(30);

    // Recap: only after a break, and only once.
    expect(await store.claimRecap(id, 30 * 60_000)).toBe(false);
    await pool.query(
      "UPDATE interviews SET last_active_at = now() - interval '2 hours' WHERE id = $1",
      [id]
    );
    expect(await store.claimRecap(id, 30 * 60_000)).toBe(true);
    expect(await store.claimRecap(id, 30 * 60_000)).toBe(false);

    // Events keep counts, not text.
    await store.addEvent(id, "left");
    const events = await pool.query(
      "SELECT kind, message_count, covered_count FROM interview_events WHERE interview_id = $1",
      [id]
    );
    expect(events.rows).toEqual([
      { kind: "left", message_count: 2, covered_count: 1 },
    ]);

    // Completing waits for a reply being written and for an answer that
    // isn't in the record yet.
    expect(await store.claimReply(id, 60_000)).toBe(true);
    expect(await store.complete(id, 1)).toBe(false);
    await store.releaseReply(id);
    await store.insertMessage(id, {
      role: "user",
      kind: "answer",
      content: "One more thing",
    });
    expect(await store.complete(id, 1)).toBe(false);
    expect(await store.saveRecord(id, record, coverage, 3)).toBe(true);
    // Nor with a record that has changed since it was checked.
    expect(await store.complete(id, 1)).toBe(false);

    // Completing enqueues synthesis once.
    expect(await store.complete(id, 2)).toBe(true);
    expect(await store.complete(id, 2)).toBe(false);
    const synthesis = await pool.query(
      "SELECT payload FROM jobs WHERE kind = $1",
      [SYNTHESIS_JOB]
    );
    expect(synthesis.rows).toEqual([{ payload: { interviewId: id } }]);
    expect((await store.getInterview(id))?.completedAt).toBeInstanceOf(Date);
  });
});
