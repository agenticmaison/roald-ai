import type { Locale } from "@repo/internationalization";
import type { Coverage } from "@repo/interview/record";
import {
  createPgStore,
  enqueuePreparation,
  enqueueQuestionsEmail,
  PREPARE_INVITE_JOB,
  SEND_INVITE_JOB,
  withTransaction,
} from "@repo/interview/store";
import type { InterviewMessage } from "@repo/interview/types";
import type { Pool, PoolClient } from "pg";
import { type PersonFacts, STUCK_AFTER_MINUTES } from "./status";

// Everyone Sean deals with, for the dashboard and their own pages: each
// account, with its business, code, interview and what it has cost, and
// everyone on the old waitlist who has no account yet.

export interface Person extends PersonFacts {
  businessName: string | null;
  callEndsAt: Date | null;
  /** They booked in time to keep the 50% off. */
  callSaved: boolean | null;
  callVideoUrl: string | null;
  contactName: string | null;
  cost: { interview: number; preparing: number; proposals: number };
  /** Which topics the interview has covered. */
  coverage: Coverage | null;
  description: string | null;
  email: string;
  /** A user's id, or a waitlist entry's. */
  id: string;
  interviewId: string | null;
  locale: Locale;
  onWaitlist: boolean;
  phone: string | null;
  /** When the preparation last stopped, if it failed. */
  preparationFailedAt: Date | null;
  role: string | null;
  roleOther: string | null;
  staffCount: string | null;
  website: string | null;
}

export interface PersonDetail extends Person {
  messages: InterviewMessage[];
}

export interface PeopleStore {
  /** Tries again to email someone that their questions are ready. */
  emailQuestionsAgain(userId: string): Promise<boolean>;
  /** Everyone, the most recently active first. */
  listPeople(operatorEmails: readonly string[]): Promise<Person[]>;
  /** Records that the invite code was emailed. */
  markCodeSent(id: string): Promise<void>;
  /** The newest code that is on and has places left. */
  openCode(): Promise<string | null>;
  person(id: string): Promise<PersonDetail | null>;
  /**
   * Prepares the questions again after a failure. False when it hasn't
   * failed, or they have started since.
   */
  prepareAgain(
    userId: string,
    options?: { withoutWebsite?: boolean }
  ): Promise<boolean>;
}

const JOB_PENDING = (kind: string) => `EXISTS (
  SELECT 1 FROM jobs j
   WHERE j.kind = '${kind}' AND j.payload->>'userId' = i.user_id
     AND j.status IN ('queued', 'running'))`;

// A model call or search is counted under whatever it was for: the user while
// preparing, then their interview, then each round of proposals.
const COST = (subject: string) => `(
  SELECT coalesce(sum(cost_usd), 0)::float8 FROM (
    SELECT subject_id, cost_usd FROM model_usage
     UNION ALL SELECT subject_id, cost_usd FROM search_usage
  ) spent WHERE spent.subject_id ${subject})`;

/** $1: only this id, or null for everyone. */
const ACCOUNTS_SQL = `
SELECT u.id, false AS "onWaitlist", u.email,
       coalesce(nullif(u.name, ''), cr.name, w.name) AS "contactName",
       b.name AS "businessName", b.description, b.role,
       b.role_other AS "roleOther", b.staff_count AS "staffCount",
       b.id IS NOT NULL AS "hasBusiness",
       coalesce(b.website, cr.website, w.website) AS website,
       coalesce(cr.phone, w.phone) AS phone,
       coalesce(b.locale, cr.locale, w.locale, 'en') AS locale,
       cu.code AS "codeUsed", u."createdAt" AS "joinedAt",
       cr.created_at AS "askedAt", cr.code_sent_at AS "codeSentAt",
       i.preparation, i.preparation_step AS "preparationStep",
       i.preparation_started_at AS "preparationStartedAt",
       i.sent_at AS "toldAt", ${JOB_PENDING(SEND_INVITE_JOB)} AS telling,
       (SELECT max(j.updated_at) FROM jobs j
         WHERE j.kind = '${PREPARE_INVITE_JOB}'
           AND j.payload->>'userId' = i.user_id) AS "preparationFailedAt",
       iv.id AS "interviewId", iv.status AS "interviewStatus",
       iv.completed_at AS "finishedAt", iv.coverage,
       (SELECT count(*)::int FROM jsonb_each(iv.coverage) c
         WHERE c.value = 'true'::jsonb) AS "coveredCount",
       CASE WHEN p.interview_id IS NULL THEN 'none'
            WHEN p.sent_at IS NULL THEN 'to_send'
            ELSE 'sent' END AS proposals,
       p.sent_at AS "proposalsSentAt", p.offer_ends_at AS "offerEndsAt",
       c.starts_at AS "callStartsAt", c.ends_at AS "callEndsAt",
       c.video_url AS "callVideoUrl",
       c.booked_at < p.offer_ends_at AS "callSaved",
       greatest(u."createdAt", cr.created_at, cu.used_at, b.created_at,
                iv.last_active_at, iv.completed_at) AS "lastActiveAt",
       json_build_object(
         'preparing', ${COST("= u.id")},
         'interview', ${COST("= iv.id::text")},
         'proposals', ${COST("IN (SELECT id::text FROM syntheses WHERE interview_id = iv.id)")}
       ) AS cost
  FROM "user" u
  LEFT JOIN call_requests cr ON cr.user_id = u.id
  LEFT JOIN access_code_uses cu ON cu.user_id = u.id
  LEFT JOIN waitlist w ON w.email = lower(u.email)
  LEFT JOIN invites i ON i.user_id = u.id
  LEFT JOIN LATERAL (
    SELECT * FROM businesses WHERE owner_user_id = u.id
     ORDER BY created_at DESC LIMIT 1
  ) b ON true
  LEFT JOIN LATERAL (
    SELECT * FROM interviews WHERE user_id = u.id
     ORDER BY started_at DESC LIMIT 1
  ) iv ON true
  LEFT JOIN proposals p ON p.interview_id = iv.id
  LEFT JOIN calls c ON c.interview_id = iv.id AND c.cancelled_at IS NULL
 WHERE $1::text IS NULL OR u.id = $1`;

const WAITLIST_SQL = `
SELECT w.id::text, w.email, w.name AS "contactName", w.phone, w.website,
       w.locale, w.created_at AS "joinedAt", w.code_sent_at AS "codeSentAt"
  FROM waitlist w
 WHERE ($1::text IS NULL OR w.id::text = $1)
   AND NOT EXISTS (SELECT 1 FROM "user" u WHERE lower(u.email) = w.email)`;

type WaitlistRow = Pick<
  Person,
  | "codeSentAt"
  | "contactName"
  | "email"
  | "id"
  | "joinedAt"
  | "locale"
  | "phone"
  | "website"
>;

const fromWaitlist = (row: WaitlistRow): Person => ({
  ...row,
  askedAt: row.joinedAt,
  businessName: null,
  callEndsAt: null,
  callSaved: null,
  callStartsAt: null,
  callVideoUrl: null,
  codeUsed: null,
  cost: { interview: 0, preparing: 0, proposals: 0 },
  coverage: null,
  coveredCount: 0,
  description: null,
  finishedAt: null,
  hasBusiness: false,
  interviewId: null,
  interviewStatus: null,
  lastActiveAt: row.joinedAt,
  offerEndsAt: null,
  onWaitlist: true,
  preparation: null,
  preparationFailedAt: null,
  preparationStartedAt: null,
  preparationStep: null,
  proposals: "none",
  proposalsSentAt: null,
  role: null,
  roleOther: null,
  staffCount: null,
  telling: false,
  toldAt: null,
});

/**
 * The lock startInterview takes, in a statement of its own: the next one then
 * sees an interview that started, or an email that was queued, while this
 * waited.
 */
const lockInvite = (tx: PoolClient, userId: string) =>
  tx.query("SELECT 1 FROM invites WHERE user_id = $1 FOR UPDATE", [userId]);

export const createPgPeopleStore = (pool: Pool): PeopleStore => {
  const interviews = createPgStore(pool);

  const find = async (id: string | null): Promise<Person[]> => {
    const [accounts, waitlist] = await Promise.all([
      pool.query<Person>(ACCOUNTS_SQL, [id]),
      pool.query<WaitlistRow>(WAITLIST_SQL, [id]),
    ]);
    return [...accounts.rows, ...waitlist.rows.map(fromWaitlist)];
  };

  return {
    listPeople: async (operatorEmails) => {
      const people = await find(null);
      return people
        .filter(
          // An operator is listed only while trying the interview themselves.
          (person) =>
            person.hasBusiness ||
            !operatorEmails.includes(person.email.toLowerCase())
        )
        .sort((a, b) => b.lastActiveAt.getTime() - a.lastActiveAt.getTime());
    },

    person: async (id) => {
      const [person] = await find(id);
      return person
        ? {
            ...person,
            messages: person.interviewId
              ? await interviews.listMessages(person.interviewId)
              : [],
          }
        : null;
    },

    openCode: async () => {
      const { rows } = await pool.query<{ code: string }>(
        `SELECT c.code FROM access_codes c
          WHERE c.active AND c.max_uses >
                (SELECT count(*) FROM access_code_uses u WHERE u.code = c.code)
          ORDER BY c.created_at DESC LIMIT 1`
      );
      return rows[0]?.code ?? null;
    },

    markCodeSent: async (id) => {
      await Promise.all([
        pool.query(
          "UPDATE call_requests SET code_sent_at = now() WHERE user_id = $1",
          [id]
        ),
        pool.query(
          "UPDATE waitlist SET code_sent_at = now() WHERE id::text = $1",
          [id]
        ),
      ]);
    },

    prepareAgain: (userId, { withoutWebsite = false } = {}) =>
      withTransaction(pool, async (tx) => {
        await lockInvite(tx, userId);
        const { rowCount } = await tx.query(
          `UPDATE invites i
              SET preparation = 'preparing', preparation_step = 'reading',
                  preparation_started_at = now()
            WHERE i.user_id = $1
              AND (i.preparation = 'failed' OR (i.preparation = 'preparing'
                   AND i.preparation_started_at
                       < now() - interval '${STUCK_AFTER_MINUTES} minutes'))
              AND NOT EXISTS (SELECT 1 FROM interviews WHERE user_id = $1)`,
          [userId]
        );
        if (rowCount !== 1) {
          return false;
        }
        await enqueuePreparation(tx, userId, { withoutWebsite });
        return true;
      }),

    emailQuestionsAgain: (userId) =>
      withTransaction(pool, async (tx) => {
        await lockInvite(tx, userId);
        const { rowCount } = await tx.query(
          `SELECT 1 FROM invites i
            WHERE i.user_id = $1 AND i.preparation = 'ready'
              AND i.sent_at IS NULL AND NOT ${JOB_PENDING(SEND_INVITE_JOB)}
              AND NOT EXISTS (SELECT 1 FROM interviews WHERE user_id = $1)`,
          [userId]
        );
        if (rowCount !== 1) {
          return false;
        }
        await enqueueQuestionsEmail(tx, userId);
        return true;
      }),
  };
};
