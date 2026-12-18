import { randomBytes } from "node:crypto";
import { inviteEmail } from "@repo/auth/invites";
import { inviteSchema } from "@repo/auth/schema";
import { runMigrations } from "@repo/database/runner.ts";
import { Client, type Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createPgOpsStore, type OpsStore } from "./store";

// The invitation end to end, with Better Auth itself: an operator creates the
// account, the link sets the password once, and then the person can sign in.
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
    const userId = (await store.createInvite(
      invite("forgot@acme.hk"),
      "sean@example.com"
    )) as string;
    const invited = (await store.issueInviteLink(userId))?.token as string;
    await auth.api.requestPasswordReset({ body: { email: "forgot@acme.hk" } });
    const { rows } = await pool.query<{ token: string }>(
      `SELECT split_part("identifier", ':', 2) AS token FROM "verification"
        WHERE "value" = $1 AND "identifier" <> $2`,
      [userId, `reset-password:${invited}`]
    );
    await accept(rows[0]?.token as string);
    await expect(accept(invited)).rejects.toThrow();
    expect(await store.issueInviteLink(userId)).toBeNull();
  });

  it("refuses an expired link", async () => {
    const userId = (await store.createInvite(
      invite("late@acme.hk"),
      "sean@example.com"
    )) as string;
    const link = await store.issueInviteLink(userId);
    await store.markInviteSent(userId);
    await pool.query(`UPDATE "verification" SET "expiresAt" = now()`);
    await pool.query("UPDATE invites SET sent_at = now() - interval '8 days'");
    expect(await inviteEmail(pool, link?.token as string)).toBeNull();
    expect((await store.listInvites())[0]).toMatchObject({ expired: true });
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
    expect(
      Object.fromEntries(entries.map((e) => [e.email, [e.invited, e.accepted]]))
    ).toEqual({
      "owner@acme.hk": [true, true],
      "late@acme.hk": [true, false],
      "new@acme.hk": [false, false],
    });
  });
});
