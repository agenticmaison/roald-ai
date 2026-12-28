import { randomBytes } from "node:crypto";
import { createInviteToken, inviteEmail } from "@repo/auth/invites";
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
import { statusOf } from "./status";
import { createPgOpsStore, type OpsStore } from "./store";

// The people Sean sees, and what he can do for them. Also the invitation
// links that went out before people could join by themselves, with Better Auth
// itself: a link sets the password once, and then the person can sign in.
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

const SPEND_SQL: Record<string, string> = {
  model_usage: `INSERT INTO model_usage (purpose, requested_model, latency_ms, ok, subject_type, subject_id, cost_usd)
    VALUES ('interview', 'm', 1, true, 'test', $1, $2)`,
  search_usage: `INSERT INTO search_usage (purpose, provider, latency_ms, ok, subject_type, subject_id, cost_usd)
    VALUES ('business_background', 'p', 1, true, 'test', $1, $2)`,
};

describe.skipIf(!isLocal)("people against local Postgres", () => {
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
  /** An account with a business, whose questions are being prepared. */
  const join = async (
    email: string,
    { invitedBy = null }: { invitedBy?: string | null } = {}
  ): Promise<string> => {
    const { rows } = await pool.query<{ user_id: string }>(
      `WITH account AS (
         INSERT INTO "user" ("id", "name", "email", "emailVerified")
         VALUES (gen_random_uuid()::text, '', $1, $2::text IS NULL) RETURNING "id"
       ), business AS (
         INSERT INTO businesses (owner_user_id, name, website, website_host, locale)
         SELECT id, 'Acme', 'https://acme.hk', $1, 'zh-Hant' FROM account
       )
       INSERT INTO invites (user_id, invited_by) SELECT id, $2::text FROM account
       RETURNING user_id`,
      [email, invitedBy]
    );
    return rows[0]?.user_id as string;
  };
  /** An invitation from before, prepared and with its first email sent. */
  const invited = async (email: string) => {
    const userId = await join(email, { invitedBy: "sean@example.com" });
    await createPgPreparationStore(pool).savePreparation(userId, PREPARED);
    await pool.query("DELETE FROM jobs");
    const token = (await createInviteToken(pool, userId)) as string;
    await store.markInviteSent(userId);
    return { token, userId };
  };
  const accept = (token: string) =>
    auth.api.resetPassword({ body: { newPassword: PASSWORD, token } });
  const signIn = (email: string) =>
    auth.api.signInEmail({ body: { email, password: PASSWORD } });

  const NOW = () => new Date();
  const status = async (id: string) => {
    const person = await store.person(id);
    return person && statusOf(person, NOW());
  };

  it("prepares again after a failure, and only then", async () => {
    const userId = await join("owner@acme.hk");
    const preparations = createPgPreparationStore(pool);
    expect(await status(userId)).toBe("preparing");
    expect(await store.prepareAgain(userId)).toBe(false);

    await preparations.savePreparation(userId, null);
    expect(await status(userId)).toBe("not_prepared");
    expect(await store.prepareAgain(userId, { withoutWebsite: true })).toBe(
      true
    );
    expect(await store.prepareAgain(userId)).toBe(false);
    const { rows } = await pool.query(
      "SELECT payload FROM jobs WHERE kind = $1",
      [PREPARE_INVITE_JOB]
    );
    expect(rows).toEqual([{ payload: { userId, withoutWebsite: true } }]);

    // Stuck: the job must have died.
    await pool.query(
      "UPDATE invites SET preparation_started_at = now() - interval '16 minutes'"
    );
    expect(await status(userId)).toBe("not_prepared");
    expect(await store.prepareAgain(userId)).toBe(true);
  });

  it("emails again that the questions are ready, once", async () => {
    const { rows } = await pool.query<{ id: string }>(
      `SELECT id FROM "user" WHERE email = 'owner@acme.hk'`
    );
    const userId = rows[0]?.id as string;
    await createPgPreparationStore(pool).savePreparation(userId, PREPARED);
    expect(await status(userId)).toBe("preparing");
    expect(await store.emailQuestionsAgain(userId)).toBe(false);
    await pool.query("UPDATE jobs SET status = 'failed'");
    expect(await status(userId)).toBe("not_told");
    const clicks = await Promise.all([
      store.emailQuestionsAgain(userId),
      store.emailQuestionsAgain(userId),
    ]);
    expect(clicks.filter(Boolean)).toHaveLength(1);
    const { rowCount } = await pool.query(
      "SELECT 1 FROM jobs WHERE kind = $1 AND status = 'queued'",
      [SEND_INVITE_JOB]
    );
    expect(rowCount).toBe(1);
    await store.markInviteSent(userId);
    expect(await status(userId)).toBe("questions_ready");
    expect(await store.emailQuestionsAgain(userId)).toBe(false);
  });

  it("adds up what someone cost, under what it was for", async () => {
    const { rows } = await pool.query<{ id: string }>(
      `SELECT id FROM "user" WHERE email = 'owner@acme.hk'`
    );
    const userId = rows[0]?.id as string;
    const interviews = createPgStore(pool);
    const businesses = await pool.query<{ id: string }>(
      "SELECT id FROM businesses WHERE owner_user_id = $1",
      [userId]
    );
    const started = await interviews.startInterview(
      (await interviews.getBusiness(
        businesses.rows[0]?.id as string
      )) as NonNullable<Awaited<ReturnType<typeof interviews.getBusiness>>>,
      userId,
      "en"
    );
    const id = started.ok ? started.interview.id : "";
    const synthesis = await pool.query<{ id: string }>(
      `INSERT INTO syntheses (interview_id, round, status, result, completed_at)
       VALUES ($1, 1, 'complete', '{}', now()) RETURNING id`,
      [id]
    );
    const spend = (table: string, subject: string, cost: number) =>
      pool.query(SPEND_SQL[table] as string, [subject, cost]);
    await spend("model_usage", userId, 0.25);
    await spend("search_usage", userId, 0.05);
    await spend("model_usage", id, 1.5);
    await spend("model_usage", synthesis.rows[0]?.id as string, 2);
    await spend("model_usage", "someone else", 9);
    const person = await store.person(userId);
    expect(person?.cost).toEqual({
      interview: 1.5,
      preparing: 0.3,
      proposals: 2,
    });
    // Started from what was prepared.
    expect(person?.messages).toMatchObject([
      { kind: "opening", content: PREPARED.opening },
    ]);
    expect(await status(userId)).toBe("interviewing");
    expect(await store.prepareAgain(userId)).toBe(false);
    await pool.query(
      "UPDATE interviews SET status = 'complete', completed_at = now()"
    );
    expect(await status(userId)).toBe("needs_proposals");
    await pool.query(
      "INSERT INTO proposals (interview_id, shown, notes) VALUES ($1, '{}', '{}')",
      [id]
    );
    expect(await status(userId)).toBe("ready_to_send");
    await pool.query(
      "UPDATE proposals SET sent_at = now(), offer_ends_at = now() + interval '1 day'"
    );
    expect(await status(userId)).toBe("sent");
  });

  it("lists everyone once, and offers a code that has places left", async () => {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO "user" ("id", "name", "email", "emailVerified")
       VALUES ('caller', '', 'ivy@bayview.com', true),
              ('sean', '', 'sean@example.com', true) RETURNING id`
    );
    expect(rows).toHaveLength(2);
    await pool.query(
      `INSERT INTO call_requests (user_id, locale, name, phone)
       VALUES ('caller', 'en', 'Ivy Moreau', '555 0119')`
    );
    const waiting = await pool.query<{ id: string; email: string }>(
      `INSERT INTO waitlist (email, locale)
       VALUES ('owner@acme.hk', 'en'), ('new@acme.hk', 'en') RETURNING id, email`
    );
    const newId = waiting.rows.find((r) => r.email === "new@acme.hk")
      ?.id as string;
    expect(await store.waitlistDetail(newId)).toMatchObject({
      email: "new@acme.hk",
      userId: null,
    });
    expect(await store.waitlistDetail("not-an-id")).toBeNull();
    expect(await store.person("not-an-id")).toBeNull();

    const people = await store.listPeople(["sean@example.com"]);
    expect(
      Object.fromEntries(people.map((p) => [p.email, statusOf(p, NOW())]))
    ).toEqual({
      "ivy@bayview.com": "wants_call",
      "new@acme.hk": "wants_call",
      "owner@acme.hk": "sent",
    });
    expect(people).toHaveLength(3);
    expect(await store.person("caller")).toMatchObject({
      contactName: "Ivy Moreau",
      onWaitlist: false,
      phone: "555 0119",
    });

    expect(await store.openCode()).toBeNull();
    await store.createCode({ code: "OPEN-1", maxUses: 1 }, "sean@example.com");
    expect(await store.openCode()).toBe("OPEN-1");
    await store.markCodeSent("caller");
    await store.markCodeSent(newId);
    expect(await status("caller")).toBe("code_sent");
    expect(await status(newId)).toBe("code_sent");
    await pool.query(
      "INSERT INTO access_code_uses (user_id, code) VALUES ('caller', 'OPEN-1')"
    );
    expect(await store.openCode()).toBeNull();
    expect(await status("caller")).toBe("signed_up");
  });

  it("sets the password once, and every link sent stops working", async () => {
    const { token: first, userId } = await invited("before@acme.hk");
    const second = (await createInviteToken(pool, userId)) as string;
    // Sending again doesn't break the link they may already have.
    expect(await inviteEmail(pool, first)).toBe("before@acme.hk");
    expect(await inviteEmail(pool, second)).toBe("before@acme.hk");
    expect(await status(userId)).toBe("questions_ready");
    await expect(signIn("before@acme.hk")).rejects.toThrow();

    await accept(second);
    expect((await signIn("before@acme.hk")).user.email).toBe("before@acme.hk");
    for (const used of [first, second]) {
      await expect(accept(used)).rejects.toThrow();
      expect(await inviteEmail(pool, used)).toBeNull();
    }
  });

  it("closes the invitation when they get in through “Forgot your password?”", async () => {
    const { token, userId } = await invited("forgot@acme.hk");
    const forgot = () =>
      auth.api.requestPasswordReset({ body: { email: "forgot@acme.hk" } });
    await forgot();
    expect(sendAuthEmail).toHaveBeenCalledOnce();
    const { rows } = await pool.query<{ token: string }>(
      `SELECT split_part("identifier", ':', 2) AS token FROM "verification"
        WHERE "value" = $1 AND "identifier" <> $2`,
      [userId, `reset-password:${token}`]
    );
    await accept(rows[0]?.token as string);
    await expect(accept(token)).rejects.toThrow();
  });

  it("refuses an expired link", async () => {
    const { token } = await invited("late@acme.hk");
    await pool.query(`UPDATE "verification" SET "expiresAt" = now()`);
    expect(await inviteEmail(pool, token)).toBeNull();
  });

  it("has no public sign-up", async () => {
    await expect(
      auth.api.signUpEmail({
        body: { email: "new@acme.hk", name: "", password: PASSWORD },
      })
    ).rejects.toThrow();
  });
});
