import type { Locale } from "@repo/internationalization";
import type { Pool } from "pg";
import { createPgPeopleStore, type PeopleStore } from "./people";

// What the operator screens read and write, in Postgres. Takes the pool so a
// test can point it at a throwaway database. Nothing here is logged.

/** A shared invite code, and how many people have used it. */
export interface AccessCode {
  active: boolean;
  code: string;
  createdAt: Date;
  maxUses: number;
  uses: number;
}

export interface OpsStore extends PeopleStore {
  /** False when the code exists already. */
  createCode(
    input: { code: string; maxUses: number },
    operatorEmail: string
  ): Promise<boolean>;
  /** Newest first. */
  listCodes(): Promise<AccessCode[]>;
  /** Records that the email about their questions went out. */
  markQuestionsSent(userId: string): Promise<void>;
  /**
   * Who to tell that their questions are ready: someone who hasn't been told
   * and hasn't started. Null for anyone else.
   */
  questionsReady(
    userId: string
  ): Promise<{ email: string; locale: Locale } | null>;
  /** False when there is no such code. */
  setCodeActive(code: string, active: boolean): Promise<boolean>;
}

export const createPgOpsStore = (pool: Pool): OpsStore => ({
  ...createPgPeopleStore(pool),

  listCodes: async () => {
    const { rows } = await pool.query<AccessCode>(
      `SELECT c.code, c.active, c.max_uses AS "maxUses",
                c.created_at AS "createdAt", count(u.user_id)::int AS uses
           FROM access_codes c LEFT JOIN access_code_uses u USING (code)
          GROUP BY c.code ORDER BY c.created_at DESC`
    );
    return rows;
  },

  createCode: async ({ code, maxUses }, operatorEmail) => {
    const { rowCount } = await pool.query(
      `INSERT INTO access_codes (code, max_uses, created_by)
         VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [code, maxUses, operatorEmail]
    );
    return rowCount === 1;
  },

  setCodeActive: async (code, active) => {
    const { rowCount } = await pool.query(
      "UPDATE access_codes SET active = $2 WHERE code = $1",
      [code, active]
    );
    return rowCount === 1;
  },

  questionsReady: async (userId) => {
    const { rows } = await pool.query<{ email: string; locale: Locale }>(
      `SELECT u.email, b.locale
           FROM invites i
           JOIN "user" u ON u.id = i.user_id
           JOIN businesses b ON b.owner_user_id = u.id
          WHERE i.user_id = $1
            AND i.preparation = 'ready'
            AND i.sent_at IS NULL
            AND NOT EXISTS (SELECT 1 FROM interviews WHERE user_id = $1)`,
      [userId]
    );
    return rows[0] ?? null;
  },

  markQuestionsSent: async (userId) => {
    await pool.query("UPDATE invites SET sent_at = now() WHERE user_id = $1", [
      userId,
    ]);
  },
});
