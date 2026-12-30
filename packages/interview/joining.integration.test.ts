import { randomBytes, randomUUID } from "node:crypto";
import { ATTEMPTS_PER_HOUR } from "@repo/database/attempts";
import { runMigrations } from "@repo/database/runner.ts";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  CALL_REQUEST_EMAIL_JOB,
  createPgJoiningStore,
  formatCode,
  type JoiningStore,
} from "./joining";
import {
  createPgPreparationStore,
  createPgStore,
  PREPARE_INVITE_JOB,
  SEND_INVITE_JOB,
} from "./store";

it("shows a code in capitals with hyphens", () => {
  expect(formatCode("  maison  26 ")).toBe("MAISON-26");
  expect(formatCode("Maison – 26")).toBe("MAISON-26");
});

// Runs only when DATABASE_URL points at this machine. Uses a throwaway
// database next to it and drops it afterwards.
const url = process.env.DATABASE_URL;
const isLocal =
  url !== undefined &&
  ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);

const BUSINESS = {
  name: "Acme",
  website: "https://acme.com/about",
  websiteHost: "acme.com",
  description: null,
  role: "other",
  staffCount: "6-20",
};

describe.skipIf(!isLocal)("joining against local Postgres", () => {
  const name = `maison_test_${randomBytes(4).toString("hex")}`;
  const admin = new Client({ connectionString: url });
  let pool: Pool;
  let store: JoiningStore;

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
    store = createPgJoiningStore(pool);
  });

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${name}`);
    await admin.end();
  });

  beforeEach(async () => {
    await pool.query(
      `TRUNCATE "user", access_codes, attempts, jobs, interviews CASCADE`
    );
  });

  const person = async (): Promise<string> => {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "updatedAt")
       VALUES ($1, '', $2, true, now())`,
      [id, `${id}@example.com`]
    );
    return id;
  };
  const code = (maxUses: number, active = true) =>
    pool.query(
      `INSERT INTO access_codes (code, max_uses, active, created_by)
       VALUES ('MAISON-26', $1, $2, 'sean@example.com')`,
      [maxUses, active]
    );
  const uses = async () => {
    const { rowCount } = await pool.query("SELECT 1 FROM access_code_uses");
    return rowCount;
  };
  const jobs = async () => {
    const { rows } = await pool.query<{ kind: string }>(
      "SELECT kind FROM jobs ORDER BY kind"
    );
    return rows.map((row) => row.kind);
  };
  const joined = async () => {
    const userId = await person();
    await store.redeemCode(userId, "MAISON-26");
    return userId;
  };

  it("ignores capitals, spaces and hyphens in a code", async () => {
    await code(10);
    for (const typed of ["maison-26", " MAISON 26 ", "m aison26"]) {
      expect(await store.redeemCode(await person(), typed)).toBe("ok");
    }
    expect(await store.redeemCode(await person(), "MAISON-27")).toBe("wrong");
    expect(await store.redeemCode(await person(), "")).toBe("wrong");
  });

  it("gives the last place to one person when many ask at once", async () => {
    await code(3);
    const people = await Promise.all(Array.from({ length: 12 }, person));
    const results = await Promise.all(
      people.map((id) => store.redeemCode(id, "MAISON-26"))
    );
    expect(results.filter((result) => result === "ok")).toHaveLength(3);
    expect(results.filter((result) => result === "wrong")).toHaveLength(9);
    expect(await uses()).toBe(3);
  });

  it("takes one place when the same person sends it twice", async () => {
    await code(1);
    const userId = await person();
    expect(
      await Promise.all([
        store.redeemCode(userId, "MAISON-26"),
        store.redeemCode(userId, "MAISON-26"),
      ])
    ).toEqual(["ok", "ok"]);
    expect(await store.redeemCode(userId, "anything")).toBe("ok");
    expect(await uses()).toBe(1);
  });

  it("refuses a code that is off, and lets in who used it before", async () => {
    await code(10);
    const before = await joined();
    await pool.query("UPDATE access_codes SET active = false");
    expect(await store.redeemCode(await person(), "MAISON-26")).toBe("wrong");
    expect(await store.step(before)).toBe("business");
  });

  it("limits wrong tries for each person, also at the same moment", async () => {
    await code(10);
    const userId = await person();
    const limit = ATTEMPTS_PER_HOUR.access_code;
    const results = await Promise.all(
      Array.from({ length: limit * 2 }, () => store.redeemCode(userId, "GUESS"))
    );
    const tried = results.filter((result) => result === "wrong").length;
    expect(tried).toBeLessThanOrEqual(limit);
    for (let left = limit - tried; left > 0; left -= 1) {
      expect(await store.redeemCode(userId, "GUESS")).toBe("wrong");
    }
    // The right code doesn't work either until the hour is over.
    expect(await store.redeemCode(userId, "MAISON-26")).toBe("too_many");
    expect(await store.redeemCode(await person(), "MAISON-26")).toBe("ok");
    await pool.query(
      "UPDATE attempts SET created_at = now() - interval '61 minutes'"
    );
    expect(await store.redeemCode(userId, "MAISON-26")).toBe("ok");
  });

  it("asks for a call once, and a code still works afterwards", async () => {
    await code(10);
    const userId = await person();
    expect(await store.step(userId)).toBe("code");
    await store.askForCall(userId, "zh-Hant");
    await store.askForCall(userId, "zh-Hant");
    expect(await jobs()).toEqual([CALL_REQUEST_EMAIL_JOB]);
    expect(await store.callEmail(userId)).toEqual({
      email: `${userId}@example.com`,
      locale: "zh-Hant",
    });
    expect(await store.step(userId)).toBe("interest");
    const details = { name: "Ivy", phone: null, website: "bay.example" };
    await store.saveCallDetails(userId, details);
    expect(await store.getCallDetails(userId)).toEqual(details);
    await store.redeemCode(userId, "MAISON-26");
    expect(await store.step(userId)).toBe("business");
  });

  it("needs a code before the business, and saves it once", async () => {
    await code(10);
    const userId = await person();
    expect(await store.saveBusiness(userId, BUSINESS, "en")).toBe("no_code");
    await store.redeemCode(userId, "MAISON-26");
    expect(
      await Promise.all([
        store.saveBusiness(userId, BUSINESS, "en"),
        store.saveBusiness(userId, BUSINESS, "en"),
      ])
    ).toEqual(["ok", "ok"]);
    expect(await jobs()).toEqual([PREPARE_INVITE_JOB]);
    expect(await store.preparation(userId)).toEqual({
      status: "preparing",
      step: "reading",
    });
  });

  it("starts an interview for businesses without a website", async () => {
    await code(10);
    for (const description of ["We bake bread.", "We fix boats."]) {
      const userId = await joined();
      await store.saveBusiness(
        userId,
        { ...BUSINESS, website: null, websiteHost: null, description },
        "en"
      );
      const preparation = createPgPreparationStore(pool);
      expect((await preparation.getPreparing(userId))?.business).toMatchObject({
        description,
        website: null,
        websiteHost: null,
      });
      await preparation.setStep(userId, "writing");
      expect(await store.preparation(userId)).toEqual({
        status: "preparing",
        step: "writing",
      });
      await preparation.savePreparation(userId, {
        findings: [],
        opening: "Hello",
        questionBank: "- Who bakes?",
        websiteSummary: null,
      });
      expect((await store.preparation(userId))?.status).toBe("ready");
      const { rows } = await pool.query<{ id: string }>(
        "SELECT id FROM businesses WHERE owner_user_id = $1",
        [userId]
      );
      const interviews = createPgStore(pool);
      const business = await interviews.getBusiness(rows[0]?.id as string);
      expect(business).not.toBeNull();
      if (business) {
        expect(
          await interviews.startInterview(business, userId, "en")
        ).toMatchObject({ ok: true, created: true });
      }
      expect(await interviews.isHostTakenByOther(null, userId)).toBe(false);
    }
    expect((await jobs()).filter((k) => k === SEND_INVITE_JOB)).toHaveLength(2);
  });

  it("says when another account has this website's interview", async () => {
    await code(10);
    const first = await joined();
    await pool.query(
      `INSERT INTO interviews (user_id, website_host, locale)
       VALUES ($1, 'acme.com', 'en')`,
      [first]
    );
    expect(await store.saveBusiness(await joined(), BUSINESS, "en")).toBe(
      "taken"
    );
  });
});
