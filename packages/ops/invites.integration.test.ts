import { randomBytes } from "node:crypto";
import { inviteEmail } from "@repo/auth/invites";
import { inviteSchema } from "@repo/auth/schema";
import { runMigrations } from "@repo/database/runner.ts";
import { sendAuthEmail } from "@repo/email/send";
import {
  createPgPreparationStore,
  createPgStore,
  PREPARE_INVITE_JOB,
  SEND_INVITE_JOB,
} from "@repo/interview/store";
import { Client, type Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createPgOpsStore, type OpsStore } from "./store";

// The invitation end to end, with Better Auth itself: an operator creates the
// account, Roald prepares, the link sets the password once, and then the
// person can sign in and starts from what was prepared.
//
// Runs only when DATABASE_URL points at this machine. Uses a throwaway
// database next to it and drops it afterwards.
const url = process.env.DATABASE_URL;
const isLocal =
  url !== undefined &&
  ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);

vi.mock("server-only", () => ({}));
vi.mock("@repo/email/send", () => ({ sendAuthEmail: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ set: () => undefined }),
  headers: async () => new Headers(),
}));

const PASSWORD = "correct horse battery";

const invite = (email: string) =>
  inviteSchema.parse({
    email,
    name: "",
    businessName: "Acme",
    website: "acme.hk",
    staffCount: "",
    role: "",
    roleOther: "",
    locale: "zh-Hant",
  });

describe.skipIf(!isLocal)("invitations against local Postgres", () => {
  const name = `roald_test_${randomBytes(4).toString("hex")}`;
  const admin = new Client({ connectionString: url });
  let pool: Pool;
  let store: OpsStore;
  let auth: typeof import("@repo/auth/server").auth;

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE ${name}`);
    const testUrl = new URL(url as string);
    testUrl.pathname = `/${name}`;
    // What @repo/auth/server reads when it is imported below.
    vi.stubEnv("DATABASE_URL", testUrl.toString());
    vi.stubEnv("BETTER_AUTH_SECRET", "x".repeat(32));
    vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
    const { getPool } = await import("@repo/database");
    pool = getPool();
    const client = await pool.connect();
    try {
      await runMigrations(client);
    } finally {
      client.release();
    }
    store = createPgOpsStore(pool);
    ({ auth } = await import("@repo/auth/server"));
  });

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${name}`);
    await admin.end();
    vi.unstubAllEnvs();
  });

  const PREPARED = {
    opening: "Hello, I'm Roald.",
    questionBank: "- Who checks stock?",
    websiteSummary: "Acme sells tools.",
    findings: [{ finding: "Two branches", url: "https://example.com" }],
  };
  /** An invitation Roald has finished preparing. */
  const prepared = async (email: string): Promise<string> => {
    const userId = (await store.createInvite(
      invite(email),
      "sean@example.com"
    )) as string;
    await createPgPreparationStore(pool).savePreparation(userId, PREPARED);
    return userId;
  };
  const accept = (token: string) =>
    auth.api.resetPassword({ body: { newPassword: PASSWORD, token } });
  const signIn = (email: string) =>
    auth.api.signInEmail({ body: { email, password: PASSWORD } });

  it("creates one account per email, with its business", async () => {
    const userId = await store.createInvite(
      invite("owner@acme.hk"),
      "sean@example.com"
    );
    expect(userId).not.toBeNull();
    expect(
      await store.createInvite(invite("owner@acme.hk"), "sean@example.com")
    ).toBeNull();
    expect(await store.listPipeline()).toMatchObject([
      {
        email: "owner@acme.hk",
        businessName: "Acme",
        status: "preparing",
        href: `/ops/invites/${userId}`,
      },
    ]);
    expect(await store.inviteDetail(userId as string)).toMatchObject({
      userId,
      email: "owner@acme.hk",
      businessName: "Acme",
      role: null,
      staffCount: null,
      accepted: false,
      sentAt: null,
    });
  });

  const userIdOf = async (email: string) => {
    const { rows } = await pool.query<{ id: string }>(
      'SELECT id FROM "user" WHERE email = $1',
      [email]
    );
    return rows[0]?.id as string;
  };

  it("can't be sent or edited until Roald has prepared", async () => {
    const userId = await userIdOf("owner@acme.hk");
    const preparations = createPgPreparationStore(pool);
    const jobs = await pool.query("SELECT payload FROM jobs WHERE kind = $1", [
      PREPARE_INVITE_JOB,
    ]);
    expect(jobs.rows).toEqual([{ payload: { userId } }]);
    expect(await preparations.getPreparing(userId)).toMatchObject({
      business: { name: "Acme", role: null },
      locale: "zh-Hant",
    });
    const edits = { opening: "Hi", questionBank: "- Why?" };
    expect(await store.issueInviteLink(userId)).toBeNull();
    expect(await store.savePreparation(userId, edits)).toBe(false);
    expect(await store.prepareAgain(userId)).toBe(false);

    // It failed, so it can run again even if already sent — without queuing
    // another auto-send email when it finishes.
    await preparations.savePreparation(userId, null);
    await store.markInviteSent(userId);
    expect(await store.prepareAgain(userId)).toBe(true);
    expect(await store.prepareAgain(userId)).toBe(false);
    expect(await preparations.savePreparation(userId, PREPARED)).toBe(true);
    expect(
      (
        await pool.query(
          "SELECT payload FROM jobs WHERE kind = $1 AND status = 'queued'",
          [SEND_INVITE_JOB]
        )
      ).rows
    ).toEqual([]);

    // Re-preparing a ready, already-sent invite also refreshes without auto-sending.
    expect(await store.prepareAgain(userId)).toBe(true);
    expect(await preparations.savePreparation(userId, PREPARED)).toBe(true);
    expect(
      (
        await pool.query(
          "SELECT payload FROM jobs WHERE kind = $1 AND status = 'queued'",
          [SEND_INVITE_JOB]
        )
      ).rows
    ).toEqual([]);

    // Before an invite has been sent, finishing preparation atomically enqueues
    // automatic delivery and blocks both manual send and prepareAgain while pending.
    await pool.query("UPDATE invites SET sent_at = NULL WHERE user_id = $1", [
      userId,
    ]);
    expect(await store.prepareAgain(userId)).toBe(true);
    expect(await preparations.savePreparation(userId, PREPARED)).toBe(true);
    const sendJobs = await pool.query(
      "SELECT payload FROM jobs WHERE kind = $1 AND status = 'queued'",
      [SEND_INVITE_JOB]
    );
    expect(sendJobs.rows).toEqual([{ payload: { userId } }]);
    expect(await store.listPipeline()).toMatchObject([
      { email: "owner@acme.hk", status: "preparing" },
    ]);
    expect(await store.issueInviteLink(userId)).toBeNull();
    expect(await store.prepareAgain(userId)).toBe(false);
    const firstAuto = await store.issueInitialInviteLink(userId);
    expect(firstAuto).toMatchObject({
      email: "owner@acme.hk",
      locale: "zh-Hant",
    });
    // A retry before sent_at is recorded reuses the exact same token so the
    // provider idempotency key sees an identical email payload.
    expect(await store.issueInitialInviteLink(userId)).toEqual(firstAuto);
    // Once automatic delivery fails, manual send becomes available and status shows send_failed.
    await pool.query("UPDATE jobs SET status = 'failed' WHERE kind = $1", [
      SEND_INVITE_JOB,
    ]);
    expect(await store.listPipeline()).toMatchObject([
      { email: "owner@acme.hk", status: "send_failed" },
    ]);
    // A second run that finishes late changes nothing.
    expect(await preparations.savePreparation(userId, null)).toBe(false);
    expect(await store.savePreparation(userId, edits)).toBe(true);
    expect(await store.inviteDetail(userId)).toMatchObject({
      ...PREPARED,
      ...edits,
      preparation: "ready",
      interviewId: null,
      sending: false,
      stuck: false,
    });
    expect(await store.inviteDetail("nobody")).toBeNull();
  });

  it("sets the password once, and every link sent stops working", async () => {
    const userId = await userIdOf("owner@acme.hk");
    const first = (await store.issueInviteLink(userId))?.token as string;
    const link = await store.issueInviteLink(userId);
    expect(link).toMatchObject({ email: "owner@acme.hk", locale: "zh-Hant" });
    const second = link?.token as string;
    // Sending again doesn't break the link they may already have.
    expect(await inviteEmail(pool, first)).toBe("owner@acme.hk");
    expect(await inviteEmail(pool, second)).toBe("owner@acme.hk");
    await store.markInviteSent(userId);
    expect(await store.listPipeline()).toMatchObject([
      { email: "owner@acme.hk", status: "invited" },
    ]);
    await expect(signIn("owner@acme.hk")).rejects.toThrow();

    await accept(second);
    expect((await signIn("owner@acme.hk")).user.email).toBe("owner@acme.hk");
    expect(await store.listPipeline()).toMatchObject([
      { email: "owner@acme.hk", status: "interviewing" },
    ]);
    for (const used of [first, second]) {
      await expect(accept(used)).rejects.toThrow();
      expect(await inviteEmail(pool, used)).toBeNull();
    }
    expect(await store.issueInviteLink(userId)).toBeNull();
  });

  it("closes the invitation when they get in through “Forgot your password?”", async () => {
    const userId = await prepared("forgot@acme.hk");
    await pool.query("UPDATE jobs SET status = 'failed' WHERE kind = $1", [
      SEND_INVITE_JOB,
    ]);
    const forgot = () =>
      auth.api.requestPasswordReset({ body: { email: "forgot@acme.hk" } });
    // No way in before the invitation goes out.
    await forgot();
    expect(sendAuthEmail).not.toHaveBeenCalled();
    await pool.query('DELETE FROM "verification" WHERE "value" = $1', [userId]);

    const invited = (await store.issueInviteLink(userId))?.token as string;
    await store.markInviteSent(userId);
    await forgot();
    expect(sendAuthEmail).toHaveBeenCalledOnce();
    const { rows } = await pool.query<{ token: string }>(
      `SELECT split_part("identifier", ':', 2) AS token FROM "verification"
        WHERE "value" = $1 AND "identifier" <> $2`,
      [userId, `reset-password:${invited}`]
    );
    // The email went out but saving that failed: once they are in, they can
    // still recover their password.
    await pool.query("UPDATE invites SET sent_at = NULL WHERE user_id = $1", [
      userId,
    ]);
    await accept(rows[0]?.token as string);
    await forgot();
    expect(sendAuthEmail).toHaveBeenCalledTimes(2);
    await expect(accept(invited)).rejects.toThrow();
    expect(await store.issueInviteLink(userId)).toBeNull();
  });

  it("refuses an expired link", async () => {
    const userId = await prepared("late@acme.hk");
    await pool.query("UPDATE jobs SET status = 'failed' WHERE kind = $1", [
      SEND_INVITE_JOB,
    ]);
    const link = await store.issueInviteLink(userId);
    await store.markInviteSent(userId);
    await pool.query(`UPDATE "verification" SET "expiresAt" = now()`);
    await pool.query("UPDATE invites SET sent_at = now() - interval '8 days'");
    expect(await inviteEmail(pool, link?.token as string)).toBeNull();
    expect(await store.inviteDetail(userId)).toMatchObject({ expired: true });
  });

  it("starts the interview from what was prepared, and then locks it", async () => {
    const { rows: ownerRows } = await pool.query<{ id: string }>(
      'SELECT id FROM "user" WHERE email = $1',
      ["owner@acme.hk"]
    );
    const userId = ownerRows[0]?.id as string;
    const interviews = createPgStore(pool);
    const { rows } = await pool.query<{ id: string }>(
      "SELECT id FROM businesses WHERE owner_user_id = $1",
      [userId]
    );
    const business = await interviews.getBusiness(rows[0]?.id as string);
    // An edit that waits for the start sees that it came too late.
    const client = await pool.connect();
    await client.query("BEGIN");
    await client.query("SELECT 1 FROM invites WHERE user_id = $1 FOR UPDATE", [
      userId,
    ]);
    const starting = interviews.startInterview(
      business as NonNullable<typeof business>,
      userId,
      "en"
    );
    const waitForLocks = (count: number) =>
      vi.waitFor(async () => {
        const waiting = await pool.query(
          "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"
        );
        expect(waiting.rowCount).toBe(count);
      });
    await waitForLocks(1);
    const late = store.savePreparation(userId, {
      opening: "late",
      questionBank: "late",
    });
    // Queued behind the start before the lock goes, or the edit could win.
    await waitForLocks(2);
    await client.query("COMMIT");
    client.release();
    const started = await starting;
    expect(await late).toBe(false);
    expect(started).toMatchObject({
      ok: true,
      created: true,
      interview: {
        status: "in_progress",
        websiteStatus: "read",
        websiteSummary: PREPARED.websiteSummary,
        questionBank: "- Why?",
        // The language the opening was written in.
        locale: "zh-Hant",
      },
    });
    const id = started.ok ? started.interview.id : "";
    expect(await interviews.listMessages(id)).toMatchObject([
      { sequence: 1, role: "roald", kind: "opening", content: "Hi" },
    ]);
    expect(
      await store.savePreparation(userId, { opening: "x", questionBank: "x" })
    ).toBe(false);
    expect(await store.prepareAgain(userId)).toBe(false);
    expect(await store.inviteDetail(userId)).toMatchObject({
      interviewId: id,
    });
  });

  it("has no public sign-up", async () => {
    await expect(
      auth.api.signUpEmail({
        body: { email: "new@acme.hk", name: "", password: PASSWORD },
      })
    ).rejects.toThrow();
  });

  it("combines waitlist, invites and interviews into one pipeline", async () => {
    const { rows: inserted } = await pool.query<{ id: string; email: string }>(
      `INSERT INTO waitlist (email, locale) VALUES
         ('owner@acme.hk', 'en'), ('late@acme.hk', 'en'), ('new@acme.hk', 'en')
       RETURNING id, email`
    );
    const newId = inserted.find((r) => r.email === "new@acme.hk")?.id as string;
    expect(await store.waitlistDetail(newId)).toMatchObject({
      email: "new@acme.hk",
      name: null,
      userId: null,
    });
    expect(await store.waitlistDetail("not-an-id")).toBeNull();

    const pipeline = await store.listPipeline();
    expect(
      Object.fromEntries(pipeline.map((row) => [row.email, row.status]))
    ).toMatchObject({
      "owner@acme.hk": "interviewing",
      "late@acme.hk": "invited",
      "new@acme.hk": "requested",
    });
    // Waitlist entries that already have an account are deduplicated into one row.
    expect(
      pipeline.filter((row) => row.email === "owner@acme.hk")
    ).toHaveLength(1);
  });
});
