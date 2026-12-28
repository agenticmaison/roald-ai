import type { Locale } from "@repo/internationalization";
import { withTransaction } from "@repo/interview/store";
import type { Pool } from "pg";
import type { Call } from "./calls";
import { type Notes, OFFER_HOURS, type Shown } from "./content";

// The proposals in Postgres. Takes the pool so a test can point it at a
// throwaway database.

export interface Proposals {
  notes: Notes;
  offerEndsAt: Date | null;
  savedAt: Date;
  sentAt: Date | null;
  shown: Shown;
  version: number;
}

/** What the customer's own page may read. */
export interface SentProposals {
  /** Null until they book one, and again if it is cancelled. */
  call: Call | null;
  offerEndsAt: Date;
  shown: Shown;
  timeZone: string | null;
}

/** What we know about a finished interview, for making its proposals. */
export interface Findings {
  business: {
    description: string | null;
    name: string | null;
    role: string | null;
    staffCount: string | null;
    website: string | null;
  };
  /** From the web search, when their questions were prepared. */
  findings: { finding: string; url: string }[];
  interviewId: string;
  locale: Locale;
  websiteSummary: string | null;
}

/** Who gets the email. */
export interface Recipient {
  email: string;
  locale: Locale;
  timeZone: string | null;
}

export type SendOutcome = "changed" | "not_found" | "sent";

export interface ProposalsStore {
  /** Null unless the interview is finished. */
  findings(interviewId: string): Promise<Findings | null>;
  get(interviewId: string): Promise<Proposals | null>;
  /**
   * Saves an upload as the draft, in place of any earlier one. False when the
   * interview isn't finished or its proposals are already sent.
   */
  replace(
    interviewId: string,
    draft: { notes: Notes; shown: Shown }
  ): Promise<boolean>;
  /**
   * Saves Sean's edits. Null when the draft has changed since that version,
   * or is sent.
   */
  save(
    interviewId: string,
    version: number,
    shown: Shown
  ): Promise<{ savedAt: Date; version: number } | null>;
  /**
   * Emails the customer and opens the draft to them, for 24 hours at 50% off.
   * Only the version Sean was looking at. If `email` throws, nothing is sent.
   */
  send(
    interviewId: string,
    version: number,
    email: (to: Recipient, offerEndsAt: Date) => Promise<void>
  ): Promise<SendOutcome>;
  /** For the customer: null until Sean sends them. Never the notes. */
  sent(interviewId: string): Promise<SentProposals | null>;
}

export const createPgProposalsStore = (pool: Pool): ProposalsStore => ({
  findings: async (interviewId) => {
    const { rows } = await pool.query<Findings>(
      `SELECT i.id AS "interviewId", i.locale,
              i.website_summary AS "websiteSummary",
              coalesce(v.findings, '[]'::jsonb) AS findings,
              json_build_object('name', b.name, 'description', b.description,
                'role', coalesce(b.role_other, b.role),
                'staffCount', b.staff_count, 'website', b.website) AS business
         FROM interviews i
         LEFT JOIN businesses b ON b.id = i.business_id
         LEFT JOIN invites v ON v.user_id = i.user_id
        WHERE i.id = $1 AND i.status = 'complete'`,
      [interviewId]
    );
    return rows[0] ?? null;
  },

  get: async (interviewId) => {
    const { rows } = await pool.query<Proposals>(
      `SELECT shown, notes, version, saved_at AS "savedAt",
              sent_at AS "sentAt", offer_ends_at AS "offerEndsAt"
         FROM proposals WHERE interview_id = $1`,
      [interviewId]
    );
    return rows[0] ?? null;
  },

  replace: async (interviewId, { notes, shown }) => {
    const { rowCount } = await pool.query(
      `INSERT INTO proposals (interview_id, shown, notes)
       SELECT id, $2, $3 FROM interviews
        WHERE id = $1 AND status = 'complete'
       ON CONFLICT (interview_id) DO UPDATE
          SET shown = excluded.shown, notes = excluded.notes,
              version = proposals.version + 1,
              uploaded_at = now(), saved_at = now()
        WHERE proposals.sent_at IS NULL`,
      [interviewId, JSON.stringify(shown), JSON.stringify(notes)]
    );
    return rowCount === 1;
  },

  save: async (interviewId, version, shown) => {
    const { rows } = await pool.query<{ savedAt: Date; version: number }>(
      `UPDATE proposals
          SET shown = $3, version = version + 1, saved_at = now()
        WHERE interview_id = $1 AND version = $2 AND sent_at IS NULL
        RETURNING saved_at AS "savedAt", version`,
      [interviewId, version, JSON.stringify(shown)]
    );
    return rows[0] ?? null;
  },

  // The row stays locked while the email goes, so pressing twice sends once.
  send: (interviewId, version, email) =>
    withTransaction(pool, async (tx) => {
      const { rows } = await tx.query<
        Recipient & { now: Date; ready: boolean }
      >(
        `SELECT u.email, i.locale, b.time_zone AS "timeZone", now(),
                p.version = $2 AND p.sent_at IS NULL AS ready
           FROM proposals p
           JOIN interviews i ON i.id = p.interview_id
           JOIN "user" u ON u.id = i.user_id
           LEFT JOIN businesses b ON b.id = i.business_id
          WHERE p.interview_id = $1
            FOR UPDATE OF p`,
        [interviewId, version]
      );
      const [found] = rows;
      if (!found) {
        return "not_found";
      }
      if (!found.ready) {
        return "changed";
      }
      const { now, ready: _ready, ...to } = found;
      const offerEndsAt = new Date(now.getTime() + OFFER_HOURS * 3_600_000);
      await email(to, offerEndsAt);
      await tx.query(
        `UPDATE proposals SET sent_at = $2, offer_ends_at = $3
          WHERE interview_id = $1`,
        [interviewId, now, offerEndsAt]
      );
      return "sent";
    }),

  sent: async (interviewId) => {
    const { rows } = await pool.query<
      Omit<SentProposals, "call"> & {
        [K in keyof Call]: Call[K] | null;
      }
    >(
      `SELECT p.shown, p.offer_ends_at AS "offerEndsAt",
              b.time_zone AS "timeZone", c.booking_uid AS "bookingUid",
              c.starts_at AS "startsAt", c.ends_at AS "endsAt",
              c.booked_at < p.offer_ends_at AS saved
         FROM proposals p
         JOIN interviews i ON i.id = p.interview_id
         LEFT JOIN businesses b ON b.id = i.business_id
         LEFT JOIN calls c ON c.interview_id = p.interview_id
                          AND c.cancelled_at IS NULL
        WHERE p.interview_id = $1 AND p.sent_at IS NOT NULL`,
      [interviewId]
    );
    if (!rows[0]) {
      return null;
    }
    const { bookingUid, endsAt, saved, startsAt, ...proposals } = rows[0];
    return {
      ...proposals,
      call: bookingUid
        ? ({ bookingUid, endsAt, saved, startsAt } as Call)
        : null,
    };
  },
});
