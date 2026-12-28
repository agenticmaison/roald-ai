import { randomBytes } from "node:crypto";
import { runMigrations } from "@repo/database/runner.ts";
import { setLogWriter } from "@repo/log";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  backoffMs,
  claimJobs,
  completeJob,
  enqueueJob,
  failJob,
  getJob,
} from "./queue";
import {
  createRegistry,
  PermanentJobError,
  registerJob,
  registry,
} from "./registry";
import { runJobs } from "./runner";

// Runs only when DATABASE_URL is set and points at this machine. Uses a
// throwaway database next to the one in DATABASE_URL and drops it afterwards.
const url = process.env.DATABASE_URL;
const isLocal =
  url !== undefined &&
  ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe.skipIf(!isLocal)("jobs against local Postgres", () => {
  const name = `maison_test_${randomBytes(4).toString("hex")}`;
  const admin = new Client({ connectionString: url });
  let pool: Pool;
  const restore = setLogWriter(() => undefined);

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE ${name}`);
    const testUrl = new URL(url as string);
    testUrl.pathname = `/${name}`;
    pool = new Pool({ connectionString: testUrl.toString(), max: 10 });
    const client = await pool.connect();
    try {
      await runMigrations(client);
    } finally {
      client.release();
    }
  });

  beforeEach(async () => {
    await pool.query("DELETE FROM jobs");
  });

  afterAll(async () => {
    setLogWriter(restore);
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${name}`);
    await admin.end();
  });

  const kinds = ["noop"];

  it("runs a noop job and stores its result", async () => {
    const job = await enqueueJob(pool, "noop", { n: 1 });
    expect(job).toMatchObject({
      status: "queued",
      attempts: 0,
      maxAttempts: 5,
    });
    const summary = await runJobs({
      db: pool,
      registry,
      maxJobs: 10,
      deadlineMs: 5000,
    });
    expect(summary).toMatchObject({ claimed: 1, done: 1 });
    expect(await getJob(pool, job.id)).toMatchObject({
      status: "done",
      attempts: 1,
      result: { n: 1 },
      lockedUntil: null,
    });
  });

  it("never gives two concurrent claimers the same job", async () => {
    const total = 40;
    for (let i = 0; i < total; i++) {
      await enqueueJob(pool, "noop", { i });
    }
    const claimer = async () => {
      const ids: string[] = [];
      while (true) {
        const jobs = await claimJobs(pool, {
          kinds,
          leaseMs: 60_000,
          limit: 3,
        });
        if (jobs.length === 0) {
          return ids;
        }
        ids.push(...jobs.map((job) => job.id));
      }
    };
    const results = await Promise.all([
      claimer(),
      claimer(),
      claimer(),
      claimer(),
    ]);
    const all = results.flat();
    expect(all).toHaveLength(total);
    expect(new Set(all).size).toBe(total);
    const { rows } = await pool.query(
      "SELECT count(*)::int AS n FROM jobs WHERE status = 'running' AND attempts = 1"
    );
    expect(rows[0].n).toBe(total);
  });

  it("does not claim jobs that are not due, or of kinds without a handler", async () => {
    const delayed = await enqueueJob(pool, "noop", {});
    await pool.query(
      "UPDATE jobs SET run_after = now() + interval '1 minute' WHERE id = $1",
      [delayed.id]
    );
    await enqueueJob(pool, "unknown_kind", {});
    expect(await claimJobs(pool, { kinds, leaseMs: 1000 })).toEqual([]);
  });

  it("claims a stuck job again after its lease expires, and fences the old worker", async () => {
    const job = await enqueueJob(pool, "noop", {});
    const [first] = await claimJobs(pool, { kinds, leaseMs: 50 });
    expect(first?.id).toBe(job.id);
    expect(await claimJobs(pool, { kinds, leaseMs: 50 })).toEqual([]);
    await sleep(80);
    const [second] = await claimJobs(pool, { kinds, leaseMs: 60_000 });
    expect(second).toMatchObject({ id: job.id, attempts: 2 });
    // The first worker comes back late: it no longer holds the job.
    expect(
      await completeJob(pool, first as NonNullable<typeof first>, "late")
    ).toBe(false);
    expect(
      await completeJob(pool, second as NonNullable<typeof second>, "ok")
    ).toBe(true);
    expect(await getJob(pool, job.id)).toMatchObject({
      status: "done",
      result: "ok",
    });
  });

  it("fails a job whose lease expired on its last attempt", async () => {
    const job = await enqueueJob(pool, "noop", {}, { maxAttempts: 1 });
    await claimJobs(pool, { kinds, leaseMs: 10 });
    await sleep(30);
    const summary = await runJobs({
      db: pool,
      registry,
      maxJobs: 5,
      deadlineMs: 1000,
    });
    expect(summary).toMatchObject({ expired: 1, claimed: 0 });
    expect(await getJob(pool, job.id)).toMatchObject({ status: "failed" });
  });

  it("backs off after each failure, then fails for good at max_attempts", async () => {
    const failing = createRegistry();
    registerJob(failing, "noop", () => Promise.reject(new Error("boom")));
    const job = await enqueueJob(pool, "noop", {}, { maxAttempts: 3 });

    for (let attempt = 1; attempt <= 2; attempt++) {
      const before = Date.now();
      const summary = await runJobs({
        db: pool,
        registry: failing,
        maxJobs: 5,
        deadlineMs: 5000,
      });
      expect(summary).toMatchObject({ claimed: 1, retried: 1 });
      const queued = await getJob(pool, job.id);
      expect(queued).toMatchObject({
        status: "queued",
        attempts: attempt,
        lastError: "Error: boom",
      });
      const delay = (queued?.runAfter.getTime() ?? 0) - before;
      expect(delay).toBeGreaterThan(backoffMs(attempt) - 2000);
      expect(delay).toBeLessThan(backoffMs(attempt) + 2000);
      // Not due yet: nothing is claimed.
      expect(
        await runJobs({
          db: pool,
          registry: failing,
          maxJobs: 5,
          deadlineMs: 5000,
        })
      ).toMatchObject({ claimed: 0 });
      await pool.query("UPDATE jobs SET run_after = now() WHERE id = $1", [
        job.id,
      ]);
    }

    const summary = await runJobs({
      db: pool,
      registry: failing,
      maxJobs: 5,
      deadlineMs: 5000,
    });
    expect(summary).toMatchObject({ claimed: 1, failed: 1 });
    expect(await getJob(pool, job.id)).toMatchObject({
      status: "failed",
      attempts: 3,
    });
    expect(await claimJobs(pool, { kinds, leaseMs: 1000 })).toEqual([]);
  });

  it("fails at once on a PermanentJobError", async () => {
    const permanent = createRegistry();
    registerJob(permanent, "noop", () =>
      Promise.reject(new PermanentJobError("bad payload"))
    );
    const job = await enqueueJob(pool, "noop", {});
    await runJobs({
      db: pool,
      registry: permanent,
      maxJobs: 5,
      deadlineMs: 5000,
    });
    expect(await getJob(pool, job.id)).toMatchObject({
      status: "failed",
      attempts: 1,
    });
  });

  it("stops at maxJobs", async () => {
    for (let i = 0; i < 5; i++) {
      await enqueueJob(pool, "noop", {});
    }
    expect(
      await runJobs({ db: pool, registry, maxJobs: 2, deadlineMs: 5000 })
    ).toMatchObject({
      claimed: 2,
      done: 2,
    });
  });

  it("returns null when failing a job this worker no longer holds", async () => {
    const job = await enqueueJob(pool, "noop", {});
    const [claimed] = await claimJobs(pool, { kinds, leaseMs: 60_000 });
    expect(await failJob(pool, { id: job.id, attempts: 99 }, "x")).toBeNull();
    expect(
      await failJob(pool, claimed as NonNullable<typeof claimed>, "x")
    ).toBe("queued");
  });
});
