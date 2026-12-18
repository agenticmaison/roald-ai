import { randomBytes } from "node:crypto";
import { inviteEmail } from "@repo/auth/invites";
import { inviteSchema } from "@repo/auth/schema";
import { runMigrations } from "@repo/database/runner.ts";
import { sendAuthEmail } from "@repo/email/send";
import {
  createPgPreparationStore,
  createPgStore,
  PREPARE_INVITE_JOB,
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
    expect(await store.listInvites()).toMatchObject([
      {
        userId,
        email: "owner@acme.hk",
        businessName: "Acme",
        role: null,
        staffCount: null,
        accepted: false,
        sentAt: null,
      },
    ]);
  });

  it("can't be sent or edited until Roald has prepared", async () => {
    const userId = (await store.listInvites())[0]?.userId as string;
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

    // It failed, so it can run again, until the invitation has gone out.
    await preparations.savePreparation(userId, null);
    await store.markInviteSent(userId);
    expect(await store.prepareAgain(userId)).toBe(false);
    await pool.query("UPDATE invites SET sent_at = NULL");
    expect(await store.prepareAgain(userId)).toBe(true);
    expect(await preparations.savePreparation(userId, PREPARED)).toBe(true);
    // A second run that finishes late changes nothing.
    expect(await preparations.savePreparation(userId, null)).toBe(false);
    expect(await store.savePreparation(userId, edits)).toBe(true);
    expect(await store.inviteDetail(userId)).toMatchObject({
      ...PREPARED,
      ...edits,
      preparation: "ready",
      interviewId: null,
      stuck: false,
    });
    expect(await store.inviteDetail("nobody")).toBeNull();
  });

  it("sets the password once, and every link sent stops working", async () => {
    const userId = (await store.listInvites())[0]?.userId as string;
    const first = (await store.issueInviteLink(userId))?.token as string;
    const link = await store.issueInviteLink(userId);
    expect(link).toMatchObject({ email: "owner@acme.hk", locale: "zh-Hant" });
    const second = link?.token as string;
    // Sending again doesn't break the link they may already have.
    expect(await inviteEmail(pool, first)).toBe("owner@acme.hk");
    expect(await inviteEmail(pool, second)).toBe("owner@acme.hk");
    await store.markInviteSent(userId);
    expect(await store.listInvites()).toMatchObject([
      { accepted: false, expired: false, sentAt: expect.any(Date) },
    ]);
    await expect(signIn("owner@acme.hk")).rejects.toThrow();

    await accept(second);
    expect((await signIn("owner@acme.hk")).user.email).toBe("owner@acme.hk");
    expect(await store.dashboardInput()).toMatchObject({
      invited: 1,
      accepted: 1,
    });
    for (const used of [first, second]) {
      await expect(accept(used)).rejects.toThrow();
      expect(await inviteEmail(pool, used)).toBeNull();
    }
    expect(await store.issueInviteLink(userId)).toBeNull();
  });

  it("closes the invitation when they get in through “Forgot your password?”", async () => {
    const userId = await prepared("forgot@acme.hk");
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
    const link = await store.issueInviteLink(userId);
    await store.markInviteSent(userId);
    await pool.query(`UPDATE "verification" SET "expiresAt" = now()`);
    await pool.query("UPDATE invites SET sent_at = now() - interval '8 days'");
    expect(await inviteEmail(pool, link?.token as string)).toBeNull();
    expect((await store.listInvites())[0]).toMatchObject({ expired: true });
  });

  it("starts the interview from what was prepared, and then locks it", async () => {
    const userId = (await store.listInvites()).find(
      (i) => i.email === "owner@acme.hk"
    )?.userId as string;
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
    await vi.waitFor(async () => {
      const waiting = await pool.query(
        "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"
      );
      expect(waiting.rowCount).toBe(1);
    });
    const late = store.savePreparation(userId, {
      opening: "late",
      questionBank: "late",
    });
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

  it("shows who on the waitlist is invited and who came in", async () => {
    await pool.query(
      `INSERT INTO waitlist (email, locale) VALUES
         ('owner@acme.hk', 'en'), ('late@acme.hk', 'en'), ('new@acme.hk', 'en')`
    );
    const entries = await store.listWaitlist();
    expect(await store.waitlistEntry(entries[0]?.id as string)).toMatchObject({
      email: entries[0]?.email,
      name: null,
    });
    expect(await store.waitlistEntry("not-an-id")).toBeNull();
    expect(entries.every((e) => e.inviteToSend === null)).toBe(true);
    expect(
      Object.fromEntries(entries.map((e) => [e.email, [e.invited, e.accepted]]))
    ).toEqual({
      "owner@acme.hk": [true, true],
      "late@acme.hk": [true, false],
      "new@acme.hk": [false, false],
    });
  });
});
