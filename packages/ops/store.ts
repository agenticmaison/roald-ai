import { createInviteToken, findActiveInviteToken } from "@repo/auth/invites";
import type { Locale } from "@repo/internationalization";
import type { Pool } from "pg";
import { createPgPeopleStore, type PeopleStore } from "./people";

// What the operator screens read and write, in Postgres. Takes the pool so a
// test can point it at a throwaway database. Nothing here is logged.

/** Someone who joined the waitlist on the public page. */
export interface WaitlistDetail {
  createdAt: Date;
  email: string;
  id: string;
  interviewId: string | null;
  locale: Locale;
  name: string | null;
  phone: string | null;
  userId: string | null;
  website: string | null;
}

/** A shared invite code, and how many people have used it. */
export interface AccessCode {
  active: boolean;
  code: string;
  createdAt: Date;
  maxUses: number;
  uses: number;
}

/** What the invitation email needs. */
export interface InviteLink {
  email: string;
  locale: Locale;
  token: string;
}

export interface OpsStore extends PeopleStore {
  /** False when the code exists already. */
  createCode(
    input: { code: string; maxUses: number },
    operatorEmail: string
  ): Promise<boolean>;
  /**
   * A fresh link for the automatic initial delivery job. Null once already
   * sent, accepted, or not ready.
   */
  issueInitialInviteLink(userId: string): Promise<InviteLink | null>;
  /** Newest first. */
  listCodes(): Promise<AccessCode[]>;
  markInviteSent(userId: string): Promise<void>;
  /**
   * Who to tell that their questions are ready: someone who created their own
   * account, hasn't been told and hasn't started. Null for anyone else.
   */
  questionsReady(
    userId: string
  ): Promise<{ email: string; locale: Locale } | null>;
  /** False when there is no such code. */
  setCodeActive(code: string, active: boolean): Promise<boolean>;
  /** Full waitlist entry by id, for its confirmation email. */
  waitlistDetail(id: string): Promise<WaitlistDetail | null>;
}

const INVITE_TABLES = `invites i
  JOIN "user" u ON u.id = i.user_id
  JOIN businesses b ON b.owner_user_id = u.id`;

export const createPgOpsStore = (pool: Pool): OpsStore => ({
  ...createPgPeopleStore(pool),

  waitlistDetail: async (id) => {
    // Compared as text: the id comes from the address bar.
    const { rows } = await pool.query<WaitlistDetail>(
      `SELECT w.id, w.email, w.locale, w.name, w.phone, w.website,
                w.created_at AS "createdAt",
                u.id AS "userId",
                (SELECT iv.id FROM interviews iv WHERE iv.user_id = u.id ORDER BY iv.started_at DESC LIMIT 1) AS "interviewId"
           FROM waitlist w
           LEFT JOIN "user" u ON lower(u.email) = lower(w.email)
          WHERE w.id::text = $1`,
      [id]
    );
    return rows[0] ?? null;
  },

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
           FROM ${INVITE_TABLES}
          WHERE i.user_id = $1
            AND i.invited_by IS NULL
            AND i.preparation = 'ready'
            AND i.sent_at IS NULL
            AND NOT EXISTS (SELECT 1 FROM interviews WHERE user_id = $1)`,
      [userId]
    );
    return rows[0] ?? null;
  },

  issueInitialInviteLink: async (userId) => {
    const { rows } = await pool.query<Omit<InviteLink, "token">>(
      `SELECT u.email, b.locale
           FROM invites i
           JOIN "user" u ON u.id = i.user_id
           JOIN businesses b ON b.owner_user_id = u.id
          WHERE i.user_id = $1
            AND i.preparation = 'ready'
            AND i.sent_at IS NULL`,
      [userId]
    );
    const token =
      rows[0] &&
      ((await findActiveInviteToken(pool, userId)) ??
        (await createInviteToken(pool, userId)));
    return rows[0] && token ? { ...rows[0], token } : null;
  },

  markInviteSent: async (userId) => {
    await pool.query("UPDATE invites SET sent_at = now() WHERE user_id = $1", [
      userId,
    ]);
  },
});
