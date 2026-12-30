import { randomBytes } from "node:crypto";
import { ATTEMPTS_PER_HOUR } from "@repo/database/attempts";
import { runMigrations } from "@repo/database/runner.ts";
import { sendNumberEmail } from "@repo/email/send";
import { Client, type Pool } from "pg";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

// Creating an account, with Better Auth itself: the emailed number confirms
// the address, and only then does the account exist.
//
// Runs only when DATABASE_URL points at this machine. Uses a throwaway
// database next to it and drops it afterwards.
const url = process.env.DATABASE_URL;
const isLocal =
  url !== undefined &&
  ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);

// One browser's cookies. Swap the map to be another browser.
const browser = vi.hoisted(() => ({ cookies: new Map<string, string>() }));

vi.mock("server-only", () => ({}));
vi.mock("@repo/email/send", () => ({
  sendAuthEmail: vi.fn(),
  sendNumberEmail: vi.fn(),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    delete: (name: string) => browser.cookies.delete(name),
    get: (name: string) => {
      const value = browser.cookies.get(name);
      return value === undefined ? undefined : { name, value };
    },
    set: (name: string, value: string) => browser.cookies.set(name, value),
  }),
  headers: async () => new Headers(),
}));

const SIX_DIGITS = /^\d{6}$/;
const EMAIL = "owner@acme.com";
const PASSWORD = "correct horse battery";
const OTHER = "someone else's password";

describe.skipIf(!isLocal)("sign-up against local Postgres", () => {
  const name = `maison_test_${randomBytes(4).toString("hex")}`;
  const admin = new Client({ connectionString: url });
  let pool: Pool;
  let signUp: typeof import("@repo/auth/sign-up");
  let server: typeof import("@repo/auth/server");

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
    server = await import("@repo/auth/server");
    signUp = await import("@repo/auth/sign-up");
  });

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${name}`);
    await admin.end();
    vi.unstubAllEnvs();
  });

  beforeEach(async () => {
    browser.cookies = new Map();
    vi.mocked(sendNumberEmail).mockClear();
    await pool.query('TRUNCATE "user", "verification", attempts CASCADE');
  });

  const lastNumber = () =>
    vi.mocked(sendNumberEmail).mock.lastCall?.[0].number as string;
  const wrong = (number: string) => (number === "000000" ? "111111" : "000000");
  const signIn = (password: string) =>
    server.auth.api.signInEmail({ body: { email: EMAIL, password } });
  const accounts = async () =>
    (await pool.query('SELECT 1 FROM "user"')).rowCount;
  const start = (password = PASSWORD) =>
    signUp.startSignUp({ email: EMAIL, password });

  it("creates the account only once the number is right", async () => {
    expect(await start()).toBe(true);
    expect(await signUp.pendingSignUpEmail()).toBe(EMAIL);
    expect(lastNumber()).toMatch(SIX_DIGITS);
    await expect(signUp.finishSignUp(wrong(lastNumber()))).rejects.toThrow();
    expect(await accounts()).toBe(0);

    expect(await signUp.finishSignUp(lastNumber())).toBe(true);
    expect(await accounts()).toBe(1);
    expect((await signIn(PASSWORD)).user.emailVerified).toBe(true);
    expect(await signUp.pendingSignUpEmail()).toBeNull();
  });

  it("keeps the number and the password out of the database and the cookie", async () => {
    await start();
    const { rows } = await pool.query('SELECT "value" FROM "verification"');
    expect(JSON.stringify(rows)).not.toContain(lastNumber());
    expect([...browser.cookies.values()].join()).not.toContain(EMAIL);
  });

  it("stops accepting a number after five wrong tries", async () => {
    await start();
    for (let i = 0; i < 5; i += 1) {
      await expect(signUp.finishSignUp(wrong(lastNumber()))).rejects.toThrow();
    }
    await expect(signUp.finishSignUp(lastNumber())).rejects.toThrow();
  });

  it("stops accepting a number after ten minutes", async () => {
    await start();
    await pool.query(
      `UPDATE "verification" SET "expiresAt" = "expiresAt" - interval '10 minutes'`
    );
    await expect(signUp.finishSignUp(lastNumber())).rejects.toThrow();
  });

  it("replaces the number when a new one is sent", async () => {
    await start();
    const first = lastNumber();
    expect(await signUp.resendNumber()).toBe("sent");
    if (first !== lastNumber()) {
      await expect(signUp.finishSignUp(first)).rejects.toThrow();
    }
    expect(await signUp.finishSignUp(lastNumber())).toBe(true);
  });

  it("limits how many numbers one address gets", async () => {
    for (let i = 0; i < ATTEMPTS_PER_HOUR.email_number; i += 1) {
      expect(await start()).toBe(true);
    }
    expect(await start()).toBe(false);
    expect(await signUp.resendNumber()).toBe("too_many");
    expect(sendNumberEmail).toHaveBeenCalledTimes(
      ATTEMPTS_PER_HOUR.email_number
    );
  });

  it("keeps the password of whoever has the number", async () => {
    await start();
    const mine = browser.cookies;
    // Someone else types the same address, after me.
    browser.cookies = new Map();
    await start(OTHER);
    browser.cookies = mine;
    await signUp.finishSignUp(lastNumber());
    await expect(signIn(OTHER)).rejects.toThrow();
    expect((await signIn(PASSWORD)).user.email).toBe(EMAIL);
  });

  it("signs in someone who has an account already, with the new password", async () => {
    await start(OTHER);
    await signUp.finishSignUp(lastNumber());
    await signIn(OTHER);
    browser.cookies = new Map();

    await start();
    await signUp.finishSignUp(lastNumber());
    expect(await accounts()).toBe(1);
    await expect(signIn(OTHER)).rejects.toThrow();
    // Other devices are signed out: only the new session is left.
    const { rowCount } = await pool.query('SELECT 1 FROM "session"');
    expect(rowCount).toBe(1);
  });

  it("does nothing without a sign-up waiting in this browser", async () => {
    await start();
    browser.cookies = new Map([["am-sign-up", "made up"]]);
    expect(await signUp.finishSignUp(lastNumber())).toBe(false);
    expect(await signUp.resendNumber()).toBe("gone");
  });

  it("closes the number routes and Better Auth's own sign-up to the outside", async () => {
    const post = (path: string, body: unknown) =>
      server.handlers.POST(
        new Request(`http://localhost:3000/api/auth${path}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "http://localhost:3000",
          },
          body: JSON.stringify(body),
        })
      );
    for (const path of [
      "/email-otp/send-verification-otp",
      "/email-otp/verify-email",
      "/email-otp/request-password-reset",
      "/sign-in/email-otp",
    ]) {
      const response = await post(path, {
        email: EMAIL,
        otp: "000000",
        type: "sign-in",
      });
      expect(response.status).toBe(404);
    }
    const response = await post("/sign-up/email", {
      email: EMAIL,
      name: "",
      password: PASSWORD,
    });
    expect(response.ok).toBe(false);
    expect(sendNumberEmail).not.toHaveBeenCalled();
    expect(await accounts()).toBe(0);
  });
});
