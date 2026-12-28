import { randomBytes, randomUUID } from "node:crypto";
import { runMigrations } from "@repo/database/runner.ts";
import { createPgStore } from "@repo/interview/store";
import { setLogWriter } from "@repo/log";
import { pricingConfig } from "@repo/scope";
import { insertSearchUsage } from "@repo/search/usage";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runSynthesis } from "./run";
import { createPgSynthesisStore } from "./store";
import { completeRecord, setup } from "./test-helpers";
import type { SynthesisStore } from "./types";

// Runs only when DATABASE_URL points at this machine. Uses a throwaway
// database next to it and drops it afterwards.
const url = process.env.DATABASE_URL;
const isLocal =
  url !== undefined &&
  ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);

describe.skipIf(!isLocal)("synthesis store against local Postgres", () => {
  const name = `roald_test_${randomBytes(4).toString("hex")}`;
  const admin = new Client({ connectionString: url });
  let pool: Pool;
  let store: SynthesisStore;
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
    store = createPgSynthesisStore(pool);
  });

  afterAll(async () => {
    setLogWriter(restore);
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${name}`);
    await admin.end();
  });

  /** A user with a finished interview. */
  const finishedInterview = async () => {
    const userId = randomUUID();
    const host = `${userId.slice(0, 8)}.hk`;
    await pool.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "updatedAt")
       VALUES ($1, '', $2, true, now())`,
      [userId, `${userId}@example.com`]
    );
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO interviews (user_id, website_host, locale, status, completed_at, record)
       VALUES ($1, $2, 'en', 'complete', now(), $3::jsonb) RETURNING id`,
      [userId, host, JSON.stringify(completeRecord())]
    );
    return { userId, interviewId: (rows[0] as { id: string }).id };
  };

  /** Runs round 1 with the scripted model, against this database. */
  const runRound = async (interviewId: string) => {
    const t = setup();
    t.deps.store = store;
    t.deps.interviews = createPgStore(pool);
    const synthesis = await store.ensureFirstRound(interviewId);
    await runSynthesis(synthesis.id, t.deps);
    return { synthesis, deps: t.deps };
  };

  it("stores the result, three priced options and fixes them once created", async () => {
    const { interviewId, userId } = await finishedInterview();
    const { synthesis, deps } = await runRound(interviewId);
    const done = await store.getSynthesis(synthesis.id);
    expect(done).toMatchObject({
      status: "complete",
      currentStep: "done",
      round: 1,
      error: null,
    });
    expect(done?.notifiedAt).toBeNull();
    expect(done?.rejectedCandidates.length).toBe(3);
    const options = await store.listOptions(synthesis.id);
    expect(options.map((o) => [o.position, o.isPick])).toEqual([
      [1, false],
      [2, false],
      [3, true],
    ]);
    expect(options[0]?.originalPrice).toBe(20_000);
    expect(options[0]?.price.breakdown.length).toBeGreaterThan(0);

    // Prices never change once shown.
    await expect(
      pool.query("UPDATE options SET original_price = 1 WHERE id = $1", [
        options[0]?.id,
      ])
    ).rejects.toThrow("options rows are fixed once created");

    // Running it again changes nothing.
    await expect(runSynthesis(synthesis.id, deps)).resolves.toEqual({
      status: "already_complete",
    });
    expect(await store.listOptions(synthesis.id)).toHaveLength(3);
    expect(await store.userEmail(userId)).toBe(`${userId}@example.com`);
    expect(pricingConfig.cap).toBe(60_000);
  });

  it("sends a finished round once, and leaves it unsent when the email fails", async () => {
    const { interviewId } = await finishedInterview();
    const unfinished = await store.ensureFirstRound(interviewId);
    let emails = 0;
    const email = () => {
      emails++;
      return Promise.resolve();
    };
    expect(await store.send(unfinished.id, email)).toBe(false);
    const { synthesis } = await runRound(interviewId);
    await expect(
      store.send(synthesis.id, () => Promise.reject(new Error("mail down")))
    ).rejects.toThrow("mail down");
    expect((await store.getSynthesis(synthesis.id))?.notifiedAt).toBeNull();
    // Two presses at once: one email.
    const results = await Promise.all([
      store.send(synthesis.id, email),
      store.send(synthesis.id, email),
    ]);
    expect(results.sort()).toEqual([false, true]);
    expect(emails).toBe(1);
    expect((await store.getSynthesis(synthesis.id))?.notifiedAt).not.toBeNull();
  });

  it("records a choice, changeable until invoiced, and only for this interview's options", async () => {
    const a = await finishedInterview();
    const b = await finishedInterview();
    const { synthesis } = await runRound(a.interviewId);
    const other = await runRound(b.interviewId);
    const options = await store.listOptions(synthesis.id);
    const otherOptions = await store.listOptions(other.synthesis.id);

    expect(
      await store.choose(a.interviewId, a.userId, otherOptions[0]?.id as string)
    ).toBe("not_found");
    expect(
      await store.choose(a.interviewId, a.userId, options[0]?.id as string)
    ).toBe("ok");
    expect(
      await store.choose(a.interviewId, a.userId, options[2]?.id as string)
    ).toBe("ok");
    expect((await store.getChoice(a.interviewId))?.optionId).toBe(
      options[2]?.id
    );
    expect(await store.getOption(options[2]?.id as string)).toMatchObject({
      id: options[2]?.id,
    });
    expect(
      await store.reportDeposit(a.interviewId, {
        payerPhone: "+852 9123 4567",
        referenceNote: "FPS 4421",
      })
    ).toBe("ok");
    expect(await store.getChoice(a.interviewId)).toMatchObject({
      depositPayerPhone: "+852 9123 4567",
      depositReferenceNote: "FPS 4421",
    });
    expect(
      await store.choose(a.interviewId, a.userId, options[0]?.id as string)
    ).toBe("locked");
    await pool.query(
      // As the review screen marks it (migration 0050: who and when).
      `UPDATE choices SET status = 'invoiced', invoiced_at = now(), invoiced_by = 'sean@example.com'
        WHERE interview_id = $1`,
      [a.interviewId]
    );
    expect(
      await store.choose(a.interviewId, a.userId, options[0]?.id as string)
    ).toBe("locked");
  });

  it("turns an answered follow-up into the next round with its job", async () => {
    const { interviewId } = await finishedInterview();
    await runRound(interviewId);
    const feedback = await store.insertFeedback(interviewId, 1, "Not orders.");
    expect(await store.insertFeedback(interviewId, 1, "Again")).toBeNull();
    // No answer before the follow-up.
    expect(
      await store.answerFeedback(feedback?.id as string, "Quotes")
    ).toBeNull();
    await store.setFollowUp(feedback?.id as string, "Which part?", null);
    const next = await store.answerFeedback(feedback?.id as string, "Quotes");
    expect(next).toMatchObject({ round: 2, status: "queued" });
    expect(
      await store.answerFeedback(feedback?.id as string, "Again")
    ).toBeNull();
    const jobs = await pool.query(
      "SELECT payload FROM jobs WHERE kind = 'synthesis' AND payload->>'synthesisId' = $1",
      [next?.id]
    );
    expect(jobs.rows).toEqual([
      { payload: { interviewId, synthesisId: next?.id } },
    ]);
    expect((await store.latestSynthesis(interviewId))?.round).toBe(2);
    expect(await store.listSyntheses(interviewId)).toHaveLength(2);
  });

  it("saves steps for resuming and records failures by code", async () => {
    const { interviewId } = await finishedInterview();
    const synthesis = await store.ensureFirstRound(interviewId);
    expect((await store.ensureFirstRound(interviewId)).id).toBe(synthesis.id);
    await store.startRun(synthesis.id);
    await store.saveStep(synthesis.id, "map", { workflows: [] }, "map");
    await store.saveStep(synthesis.id, "research/xero", { documented: true });
    await store.recordError(synthesis.id, "model_timeout");
    let row = await store.getSynthesis(synthesis.id);
    expect(row).toMatchObject({
      status: "running",
      attempts: 1,
      currentStep: "map",
      error: "model_timeout",
      steps: { map: { workflows: [] }, "research/xero": { documented: true } },
    });
    await store.fail(synthesis.id, "too_few_options");
    row = await store.getSynthesis(synthesis.id);
    expect(row).toMatchObject({ status: "failed", error: "too_few_options" });
  });

  it("stores a rescoping round: copies with their stored prices, the rescope record, and the choice following the copy", async () => {
    const { interviewId, userId } = await finishedInterview();
    const { deps } = await runRound(interviewId);
    const first = await store.latestSynthesis(interviewId);
    const before = await store.listOptions(first?.id as string);
    expect(
      await store.choose(interviewId, userId, before[0]?.id as string)
    ).toBe("ok");
    const feedback = await store.insertFeedback(
      interviewId,
      1,
      "The stock check isn't needed."
    );
    await store.setFollowUp(feedback?.id as string, "Which part?", null);
    const next = await store.answerFeedback(feedback?.id as string, "Quotes");
    await runSynthesis(next?.id as string, deps);
    const done = await store.getSynthesis(next?.id as string);
    expect(done?.status).toBe("complete");
    expect(done?.rescope).toMatchObject({ fromRound: 1, replaced: 1 });
    const after = await store.listOptions(next?.id as string);
    expect(after.map((o) => o.carriedFrom)).toEqual([
      before[0]?.id,
      null,
      before[2]?.id,
    ]);
    for (const [copy, original] of [
      [after[0], before[0]],
      [after[2], before[2]],
    ]) {
      expect(copy).toMatchObject({
        originalPrice: original?.originalPrice,
        launchPrice: original?.launchPrice,
        monthlyFeeIntroductory: original?.monthlyFeeIntroductory,
        monthlyFeeStandard: original?.monthlyFeeStandard,
        pricingConfigVersion: original?.pricingConfigVersion,
        price: original?.price,
        scope: original?.scope,
      });
    }
    expect(await store.getChoice(interviewId)).toMatchObject({
      optionId: before[0]?.id,
      rootOptionId: before[0]?.id,
    });
    expect(
      await store.choose(interviewId, userId, after[0]?.id as string)
    ).toBe("ok");
    expect(await store.getChoice(interviewId)).toMatchObject({
      optionId: after[0]?.id,
      rootOptionId: before[0]?.id,
    });
  });

  it("requeues only a failed round, with a new job and a record of who asked", async () => {
    const { interviewId } = await finishedInterview();
    const synthesis = await store.ensureFirstRound(interviewId);
    expect(await store.requeue(synthesis.id, "sean@example.com")).toBeNull();
    await store.saveStep(synthesis.id, "map", { workflows: [] }, "map");
    await store.fail(synthesis.id, "too_few_options");
    const again = await store.requeue(synthesis.id, "Sean@Example.com");
    expect(again).toMatchObject({ status: "queued", error: null });
    expect(again?.steps).toEqual({ map: { workflows: [] } });
    expect(await store.requeue(synthesis.id, "sean@example.com")).toBeNull();
    const retries = await pool.query(
      "SELECT operator_email, previous_error FROM synthesis_retries WHERE synthesis_id = $1",
      [synthesis.id]
    );
    expect(retries.rows).toEqual([
      { operator_email: "sean@example.com", previous_error: "too_few_options" },
    ]);
    const jobs = await pool.query(
      "SELECT payload, status FROM jobs WHERE kind = 'synthesis' AND payload->>'synthesisId' = $1",
      [synthesis.id]
    );
    expect(jobs.rows).toEqual([
      { payload: { interviewId, synthesisId: synthesis.id }, status: "queued" },
    ]);
  });

  it("writes search usage rows without query text", async () => {
    await insertSearchUsage(pool, {
      provider: "parallel",
      purpose: "system_connection_docs",
      resultsCount: 4,
      costUsd: 0.005,
      ok: true,
      error: null,
      latencyMs: 812,
      subjectType: "synthesis",
      subjectId: "s-1",
    });
    const { rows } = await pool.query(
      "SELECT provider, purpose, results_count, cost_usd::float AS cost, ok FROM search_usage"
    );
    expect(rows).toEqual([
      {
        provider: "parallel",
        purpose: "system_connection_docs",
        results_count: 4,
        cost: 0.005,
        ok: true,
      },
    ]);
  });
});
