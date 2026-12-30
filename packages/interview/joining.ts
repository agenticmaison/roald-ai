import { takeAttempt } from "@repo/database/attempts";
import { enqueueJob } from "@repo/jobs/queue";
import type { Pool, PoolClient } from "pg";
import type { InterviewLocale } from "./prompt";
import { enqueuePreparation, withTransaction } from "./store";
import type { PreparationStep } from "./types";

// What takes someone from a new account to their interview: an invite code
// and the business form, or a request for a call when they have no code
// (migration 0067). Takes the pool so the integration test can point it at a
// throwaway database.

export const CALL_REQUEST_EMAIL_JOB = "call_request_email";

const SEPARATORS = /[\s\p{Pd}]+/gu;
const OUTER_HYPHENS = /^-|-$/g;

/** A new code as it is shown: "maison 26" becomes MAISON-26. */
export const formatCode = (input: string): string =>
  input
    .normalize("NFKC")
    .replace(SEPARATORS, "-")
    .replace(OUTER_HYPHENS, "")
    .toUpperCase();

// Capitals, spaces and hyphens don't matter when someone types a code.
const lookupKey = (input: string): string =>
  formatCode(input).replaceAll("-", "");

export type RedeemResult = "ok" | "wrong" | "too_many";

export interface JoiningBusiness {
  description: string | null;
  name: string;
  role: string;
  staffCount: string;
  website: string | null;
  websiteHost: string | null;
}

export interface CallDetails {
  name: string | null;
  phone: string | null;
  website: string | null;
}

/** Where someone without a business is: which page is theirs. */
export type JoiningStep = "code" | "business" | "interest";

export interface JoiningStore {
  /** The person without a code asks for a call. Emails them the first time. */
  askForCall(userId: string, locale: InterviewLocale): Promise<void>;
  callEmail(
    userId: string
  ): Promise<{ email: string; locale: InterviewLocale } | null>;
  getCallDetails(userId: string): Promise<CallDetails | null>;
  /** Null when nothing was prepared for them. */
  preparation(userId: string): Promise<{
    status: "preparing" | "ready" | "failed";
    step: PreparationStep;
  } | null>;
  /** Uses up one place on the code. Asking again with one already is fine. */
  redeemCode(userId: string, input: string): Promise<RedeemResult>;
  /**
   * Saves the business and starts preparing the questions. "taken": another
   * account has the interview for this website. "no_code": no code yet.
   */
  saveBusiness(
    userId: string,
    business: JoiningBusiness,
    locale: InterviewLocale,
    timeZone?: string | null
  ): Promise<"ok" | "taken" | "no_code">;
  saveCallDetails(userId: string, details: CallDetails): Promise<void>;
  step(userId: string): Promise<JoiningStep>;
}

const lockUser = (tx: PoolClient, userId: string) =>
  tx.query('SELECT 1 FROM "user" WHERE "id" = $1 FOR UPDATE', [userId]);

const hasCode = async (db: Pool | PoolClient, userId: string) => {
  const { rowCount } = await db.query(
    "SELECT 1 FROM access_code_uses WHERE user_id = $1",
    [userId]
  );
  return rowCount === 1;
};

export const createPgJoiningStore = (pool: Pool): JoiningStore => ({
  askForCall: (userId, locale) =>
    withTransaction(pool, async (tx) => {
      const { rowCount } = await tx.query(
        `INSERT INTO call_requests (user_id, locale) VALUES ($1, $2)
         ON CONFLICT (user_id) DO NOTHING`,
        [userId, locale]
      );
      if (rowCount === 1) {
        await enqueueJob(
          tx,
          CALL_REQUEST_EMAIL_JOB,
          { userId },
          { maxAttempts: 3 }
        );
      }
    }),

  callEmail: async (userId) => {
    const { rows } = await pool.query<{
      email: string;
      locale: InterviewLocale;
    }>(
      `SELECT u."email", c.locale FROM call_requests c
         JOIN "user" u ON u."id" = c.user_id WHERE c.user_id = $1`,
      [userId]
    );
    return rows[0] ?? null;
  },

  getCallDetails: async (userId) => {
    const { rows } = await pool.query<CallDetails>(
      "SELECT name, phone, website FROM call_requests WHERE user_id = $1",
      [userId]
    );
    return rows[0] ?? null;
  },

  preparation: async (userId) => {
    const { rows } = await pool.query<{
      status: "preparing" | "ready" | "failed";
      step: PreparationStep;
    }>(
      `SELECT preparation AS status, preparation_step AS step
         FROM invites WHERE user_id = $1`,
      [userId]
    );
    return rows[0] ?? null;
  },

  redeemCode: async (userId, input) => {
    // Outside the transaction below, so a wrong try stays counted.
    if (await hasCode(pool, userId)) {
      return "ok";
    }
    if (!(await takeAttempt(pool, "access_code", userId))) {
      return "too_many";
    }
    return withTransaction(pool, async (tx) => {
      // The lock on the code makes people taking the last place wait in turn.
      const { rows } = await tx.query<{ code: string; max_uses: number }>(
        `SELECT code, max_uses FROM access_codes
          WHERE replace(code, '-', '') = $1 AND active FOR UPDATE`,
        [lookupKey(input)]
      );
      const code = rows[0];
      if (!code) {
        return "wrong";
      }
      const { rowCount } = await tx.query(
        `INSERT INTO access_code_uses (user_id, code)
         SELECT $1, $2
          WHERE (SELECT count(*) FROM access_code_uses WHERE code = $2) < $3
         ON CONFLICT (user_id) DO NOTHING`,
        [userId, code.code, code.max_uses]
      );
      return rowCount === 1 || (await hasCode(tx, userId)) ? "ok" : "wrong";
    });
  },

  saveBusiness: (userId, business, locale, timeZone = null) =>
    withTransaction(pool, async (tx) => {
      // Pressing the button twice makes one business.
      await lockUser(tx, userId);
      const existing = await tx.query(
        "SELECT 1 FROM businesses WHERE owner_user_id = $1",
        [userId]
      );
      if (existing.rowCount) {
        return "ok";
      }
      if (!(await hasCode(tx, userId))) {
        return "no_code";
      }
      const taken = await tx.query(
        "SELECT 1 FROM interviews WHERE website_host = $1",
        [business.websiteHost]
      );
      if (taken.rowCount) {
        return "taken";
      }
      await tx.query(
        `INSERT INTO businesses
           (owner_user_id, name, website, website_host, description, staff_count, role, locale, time_zone)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          userId,
          business.name,
          business.website,
          business.websiteHost,
          business.description,
          business.staffCount,
          business.role,
          locale,
          timeZone,
        ]
      );
      await tx.query("INSERT INTO invites (user_id) VALUES ($1)", [userId]);
      await enqueuePreparation(tx, userId);
      return "ok";
    }),

  saveCallDetails: async (userId, { name, phone, website }) => {
    await pool.query(
      `UPDATE call_requests SET name = $2, phone = $3, website = $4
        WHERE user_id = $1`,
      [userId, name, phone, website]
    );
  },

  step: async (userId) => {
    const { rows } = await pool.query<{ asked: boolean; code: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM access_code_uses WHERE user_id = $1) AS code,
              EXISTS (SELECT 1 FROM call_requests WHERE user_id = $1) AS asked`,
      [userId]
    );
    if (rows[0]?.code) {
      return "business";
    }
    return rows[0]?.asked ? "interest" : "code";
  },
});
