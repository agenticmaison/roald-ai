import { createInviteToken, findActiveInviteToken } from "@repo/auth/invites";
import type { Locale } from "@repo/internationalization";
import { createPgStore } from "@repo/interview/store";
import type { Interview, InterviewMessage } from "@repo/interview/types";
import { createPgSynthesisStore } from "@repo/synthesis/store";
import type {
  FeedbackRecord,
  OptionRecord,
  SynthesisRecord,
} from "@repo/synthesis/types";
import type { Pool } from "pg";
import { createPgPeopleStore, type PeopleStore } from "./people";
import type { InterviewFacts } from "./stats";

// What the operator screens read and write, in Postgres. Takes the pool so a
// test can point it at a throwaway database. Nothing here is logged.

// ------------------------------------------------------------------ types

export interface InterviewSummary extends InterviewFacts {
  businessName: string | null;
  choice: {
    invoicedAt: Date | null;
    optionName: string;
    paidAt: Date | null;
    position: number;
    round: number;
    status: "chosen" | "invoiced";
  } | null;
  completedAt: Date | null;
  id: string;
  /** Rounds started, whatever their status. */
  latestSynthesis: { round: number; status: string } | null;
  locale: string;
  role: string | null;
  roleOther: string | null;
  rounds: number;
  staffCount: string | null;
  startedAt: Date;
  userEmail: string | null;
  websiteHost: string | null;
}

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

export interface PriceReview {
  createdAt: Date;
  id: string;
  note: string;
  operatorEmail: string;
  optionId: string;
  realCostHkd: number;
}

export interface ChoiceMark {
  action: ChoiceAction;
  createdAt: Date;
  operatorEmail: string;
}

export interface ChoiceDetail {
  chosenAt: Date;
  depositPayerPhone: string | null;
  depositReferenceNote: string | null;
  depositReportedAt: Date | null;
  id: string;
  invoicedAt: Date | null;
  invoicedBy: string | null;
  marks: ChoiceMark[];
  optionId: string;
  paidAt: Date | null;
  paidBy: string | null;
  status: "chosen" | "invoiced";
}

export interface UsageByPurpose {
  calls: number;
  completionTokens: number;
  costUsd: number;
  failed: number;
  promptTokens: number;
  purpose: string;
}

export interface SearchByPurpose {
  costUsd: number;
  failed: number;
  purpose: string;
  results: number;
  searches: number;
}

/** Sean's "Retry synthesis" on a failed round. */
export interface SynthesisRetry {
  createdAt: Date;
  operatorEmail: string;
  previousError: string | null;
}

export interface Round {
  options: (OptionRecord & { reviews: PriceReview[] })[];
  /** Newest first. */
  retries: SynthesisRetry[];
  synthesis: SynthesisRecord;
}

export interface InterviewDetail {
  choice: ChoiceDetail | null;
  feedback: FeedbackRecord[];
  interview: Interview;
  messages: InterviewMessage[];
  modelUsage: UsageByPurpose[];
  rounds: Round[];
  searchUsage: SearchByPurpose[];
  summary: InterviewSummary;
}

export const CHOICE_ACTIONS = [
  "mark_invoiced",
  "undo_invoiced",
  "mark_paid",
  "undo_paid",
] as const;
export type ChoiceAction = (typeof CHOICE_ACTIONS)[number];

export type MarkResult = "ok" | "not_found" | "conflict";

export type RetryResult =
  | { status: "ok"; interviewId: string }
  | { status: "not_found" }
  | { status: "not_failed" };

export interface OpsStore extends PeopleStore {
  addPriceReview(input: {
    note: string;
    operatorEmail: string;
    optionId: string;
    realCostHkd: number;
  }): Promise<{ interviewId: string } | null>;
  /** False when the code exists already. */
  createCode(
    input: { code: string; maxUses: number },
    operatorEmail: string
  ): Promise<boolean>;
  interviewDetail(interviewId: string): Promise<InterviewDetail | null>;
  /**
   * A fresh link for the automatic initial delivery job. Null once already
   * sent, accepted, or not ready.
   */
  issueInitialInviteLink(userId: string): Promise<InviteLink | null>;
  /** Newest first. */
  listCodes(): Promise<AccessCode[]>;
  markChoice(
    interviewId: string,
    action: ChoiceAction,
    operatorEmail: string
  ): Promise<MarkResult>;
  markInviteSent(userId: string): Promise<void>;
  /**
   * Who to tell that their questions are ready: someone who created their own
   * account, hasn't been told and hasn't started. Null for anyone else.
   */
  questionsReady(
    userId: string
  ): Promise<{ email: string; locale: Locale } | null>;
  /**
   * Re-queues a failed synthesis round, recording who asked. It resumes
   * from its saved steps.
   */
  retrySynthesis(
    synthesisId: string,
    operatorEmail: string
  ): Promise<RetryResult>;
  /** False when there is no such code. */
  setCodeActive(code: string, active: boolean): Promise<boolean>;
  /** Full waitlist entry by id, for its confirmation email. */
  waitlistDetail(id: string): Promise<WaitlistDetail | null>;
}

// ------------------------------------------------------------------- SQL

/** A round's status, with a finished one Sean hasn't sent told apart. */
const ROUND_STATUS =
  "CASE WHEN status = 'complete' AND notified_at IS NULL THEN 'to_send' ELSE status END";

const SUMMARY_SQL = `
SELECT i.id, i.status, i.locale, i.website_host, i.started_at, i.last_active_at,
       i.completed_at, i.active_seconds, i.needs_whatsapp_or_wechat,
       (SELECT count(*)::int FROM jsonb_each(i.coverage) c WHERE c.value = 'true'::jsonb) AS covered_count,
       (SELECT count(*)::int FROM interview_messages m WHERE m.interview_id = i.id) AS message_count,
       b.name AS business_name, b.role, b.role_other, b.staff_count,
       u.email AS user_email,
       ll.covered_count AS left_covered, ll.message_count AS left_messages,
       (SELECT count(*)::int FROM syntheses s WHERE s.interview_id = i.id) AS rounds,
       (SELECT count(*)::int FROM syntheses s WHERE s.interview_id = i.id AND s.status = 'complete') AS option_rounds,
       ls.status AS latest_status, ls.round AS latest_round,
       c.status AS choice_status, c.invoiced_at, c.paid_at,
       o.scope->>'name' AS choice_name, o.position AS choice_position, cs.round AS choice_round
  FROM interviews i
  LEFT JOIN businesses b ON b.id = i.business_id
  LEFT JOIN "user" u ON u.id = i.user_id
  LEFT JOIN LATERAL (
    SELECT e.covered_count, e.message_count FROM interview_events e
     WHERE e.interview_id = i.id AND e.kind = 'left'
     ORDER BY e.created_at DESC LIMIT 1
  ) ll ON true
  LEFT JOIN LATERAL (
    SELECT ${ROUND_STATUS} AS status, s.round FROM syntheses s
     WHERE s.interview_id = i.id ORDER BY s.round DESC LIMIT 1
  ) ls ON true
  LEFT JOIN choices c ON c.interview_id = i.id
  LEFT JOIN options o ON o.id = c.option_id
  LEFT JOIN syntheses cs ON cs.id = o.synthesis_id`;

interface SummaryRow {
  active_seconds: number;
  business_name: string | null;
  choice_name: string | null;
  choice_position: number | null;
  choice_round: number | null;
  choice_status: "chosen" | "invoiced" | null;
  completed_at: Date | null;
  covered_count: number;
  id: string;
  invoiced_at: Date | null;
  last_active_at: Date;
  latest_round: number | null;
  latest_status: string | null;
  left_covered: number | null;
  left_messages: number | null;
  locale: string;
  message_count: number;
  needs_whatsapp_or_wechat: boolean;
  option_rounds: number;
  paid_at: Date | null;
  role: string | null;
  role_other: string | null;
  rounds: number;
  staff_count: string | null;
  started_at: Date;
  status: InterviewSummary["status"];
  user_email: string | null;
  website_host: string | null;
}

const toSummary = (row: SummaryRow): InterviewSummary => ({
  id: row.id,
  status: row.status,
  locale: row.locale,
  websiteHost: row.website_host,
  startedAt: row.started_at,
  lastActiveAt: row.last_active_at,
  completedAt: row.completed_at,
  activeSeconds: row.active_seconds,
  coveredCount: row.covered_count,
  messageCount: row.message_count,
  needsWhatsappOrWechat: row.needs_whatsapp_or_wechat,
  lastLeft:
    row.left_covered === null
      ? null
      : {
          coveredCount: row.left_covered,
          messageCount: row.left_messages ?? 0,
        },
  businessName: row.business_name,
  role: row.role,
  roleOther: row.role_other,
  staffCount: row.staff_count,
  userEmail: row.user_email,
  rounds: row.rounds,
  optionRounds: row.option_rounds,
  latestSynthesis:
    row.latest_status === null
      ? null
      : { status: row.latest_status, round: row.latest_round ?? 1 },
  choice:
    row.choice_status === null
      ? null
      : {
          status: row.choice_status,
          invoicedAt: row.invoiced_at,
          paidAt: row.paid_at,
          optionName: row.choice_name ?? "",
          position: row.choice_position ?? 0,
          round: row.choice_round ?? 1,
        },
});

const USAGE_BY_PURPOSE_SQL = (where: string) => `
SELECT purpose, count(*)::int AS calls,
       count(*) FILTER (WHERE NOT ok)::int AS failed,
       coalesce(sum(prompt_tokens), 0)::int AS prompt_tokens,
       coalesce(sum(completion_tokens), 0)::int AS completion_tokens,
       coalesce(sum(cost_usd), 0)::float8 AS cost_usd
  FROM model_usage ${where}
 GROUP BY purpose ORDER BY purpose`;

const SEARCH_BY_PURPOSE_SQL = (where: string) => `
SELECT purpose, count(*)::int AS searches,
       count(*) FILTER (WHERE NOT ok)::int AS failed,
       coalesce(sum(results_count), 0)::int AS results,
       coalesce(sum(cost_usd), 0)::float8 AS cost_usd
  FROM search_usage ${where}
 GROUP BY purpose ORDER BY purpose`;

interface UsageRow {
  calls: number;
  completion_tokens: number;
  cost_usd: number;
  failed: number;
  prompt_tokens: number;
  purpose: string;
}

const toUsage = (row: UsageRow): UsageByPurpose => ({
  purpose: row.purpose,
  calls: row.calls,
  failed: row.failed,
  promptTokens: row.prompt_tokens,
  completionTokens: row.completion_tokens,
  costUsd: row.cost_usd,
});

interface SearchRow {
  cost_usd: number;
  failed: number;
  purpose: string;
  results: number;
  searches: number;
}

const toSearch = (row: SearchRow): SearchByPurpose => ({
  purpose: row.purpose,
  searches: row.searches,
  failed: row.failed,
  results: row.results,
  costUsd: row.cost_usd,
});

const INVITE_TABLES = `invites i
  JOIN "user" u ON u.id = i.user_id
  JOIN businesses b ON b.owner_user_id = u.id`;

// The model calls and searches made for an interview: the interview's own
// calls (its turns, record, website read and "Not right?" follow-ups) and
// every synthesis round's calls and searches.
const SUBJECTS_SQL = `
SELECT $1::text AS subject_id
 UNION ALL
-- What was prepared before the invitation is counted under the user.
SELECT i.user_id FROM interviews i WHERE i.id::text = $1 AND i.user_id IS NOT NULL
 UNION ALL
SELECT s.id::text FROM syntheses s WHERE s.interview_id::text = $1`;

interface ChoiceRow {
  chosen_at: Date;
  deposit_payer_phone: string | null;
  deposit_reference_note: string | null;
  deposit_reported_at: Date | null;
  id: string;
  invoiced_at: Date | null;
  invoiced_by: string | null;
  option_id: string;
  paid_at: Date | null;
  paid_by: string | null;
  status: "chosen" | "invoiced";
}

// Each statement takes the interview id and the operator's email; the undos
// only reference $2 so every statement has the same two parameters.
const MARK_SQL: Record<ChoiceAction, string> = {
  mark_invoiced: `UPDATE choices
      SET status = 'invoiced', invoiced_at = now(), invoiced_by = $2, updated_at = now()
    WHERE interview_id = $1 AND status = 'chosen' RETURNING id`,
  // Only before the deposit is marked paid; the user may then change their
  // choice again.
  undo_invoiced: `UPDATE choices
      SET status = 'chosen', invoiced_at = NULL, invoiced_by = NULL, updated_at = now()
    WHERE interview_id = $1 AND status = 'invoiced' AND paid_at IS NULL AND $2::text IS NOT NULL
    RETURNING id`,
  mark_paid: `UPDATE choices
      SET paid_at = now(), paid_by = $2, updated_at = now()
    WHERE interview_id = $1 AND status = 'invoiced' AND paid_at IS NULL RETURNING id`,
  undo_paid: `UPDATE choices
      SET paid_at = NULL, paid_by = NULL, updated_at = now()
    WHERE interview_id = $1 AND paid_at IS NOT NULL AND $2::text IS NOT NULL
    RETURNING id`,
};

// ------------------------------------------------------------------ store

export const createPgOpsStore = (pool: Pool): OpsStore => {
  const interviews = createPgStore(pool);
  const synthesis = createPgSynthesisStore(pool);

  const summaries = async (where = "", params: unknown[] = []) => {
    const { rows } = await pool.query<SummaryRow>(
      `${SUMMARY_SQL} ${where} ORDER BY i.started_at DESC`,
      params
    );
    return rows.map(toSummary);
  };

  return {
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
      await pool.query(
        "UPDATE invites SET sent_at = now() WHERE user_id = $1",
        [userId]
      );
    },

    interviewDetail: async (interviewId) => {
      const interview = await interviews.getInterview(interviewId);
      if (!interview) {
        return null;
      }
      const [summary] = await summaries("WHERE i.id = $1", [interviewId]);
      const [messages, syntheses, feedback, choiceRows, model, search] =
        await Promise.all([
          interviews.listMessages(interviewId),
          synthesis.listSyntheses(interviewId),
          synthesis.listFeedback(interviewId),
          pool.query<ChoiceRow>(
            "SELECT * FROM choices WHERE interview_id = $1",
            [interviewId]
          ),
          pool.query<UsageRow>(
            USAGE_BY_PURPOSE_SQL(`WHERE subject_id IN (${SUBJECTS_SQL})`),
            [interviewId]
          ),
          pool.query<SearchRow>(
            SEARCH_BY_PURPOSE_SQL(`WHERE subject_id IN (${SUBJECTS_SQL})`),
            [interviewId]
          ),
        ]);
      const rounds: Round[] = await Promise.all(
        syntheses.map(async (s) => {
          const options = await synthesis.listOptions(s.id);
          const { rows: reviews } = await pool.query<PriceReview>(
            `SELECT id, option_id AS "optionId", operator_email AS "operatorEmail",
                    real_cost_hkd AS "realCostHkd", note, created_at AS "createdAt"
               FROM price_reviews WHERE option_id = ANY($1::uuid[])
              ORDER BY created_at DESC`,
            [options.map((o) => o.id)]
          );
          const { rows: retries } = await pool.query<SynthesisRetry>(
            `SELECT operator_email AS "operatorEmail", previous_error AS "previousError",
                    created_at AS "createdAt"
               FROM synthesis_retries WHERE synthesis_id = $1
              ORDER BY created_at DESC`,
            [s.id]
          );
          return {
            synthesis: s,
            retries,
            options: options.map((o) => ({
              ...o,
              reviews: reviews.filter((r) => r.optionId === o.id),
            })),
          };
        })
      );
      const choiceRow = choiceRows.rows[0];
      let choice: ChoiceDetail | null = null;
      if (choiceRow) {
        const { rows: marks } = await pool.query<ChoiceMark>(
          `SELECT action, operator_email AS "operatorEmail", created_at AS "createdAt"
             FROM choice_marks WHERE choice_id = $1 ORDER BY created_at DESC`,
          [choiceRow.id]
        );
        choice = {
          id: choiceRow.id,
          optionId: choiceRow.option_id,
          status: choiceRow.status,
          chosenAt: choiceRow.chosen_at,
          depositReportedAt: choiceRow.deposit_reported_at,
          depositPayerPhone: choiceRow.deposit_payer_phone,
          depositReferenceNote: choiceRow.deposit_reference_note,
          invoicedAt: choiceRow.invoiced_at,
          invoicedBy: choiceRow.invoiced_by,
          paidAt: choiceRow.paid_at,
          paidBy: choiceRow.paid_by,
          marks,
        };
      }
      return {
        interview,
        summary: summary as InterviewSummary,
        messages,
        rounds,
        feedback,
        choice,
        modelUsage: model.rows.map(toUsage),
        searchUsage: search.rows.map(toSearch),
      };
    },

    markChoice: async (interviewId, action, operatorEmail) => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const { rows } = await client.query<{ id: string }>(MARK_SQL[action], [
          interviewId,
          operatorEmail,
        ]);
        const id = rows[0]?.id;
        if (!id) {
          await client.query("ROLLBACK");
          const exists = await pool.query(
            "SELECT 1 FROM choices WHERE interview_id = $1",
            [interviewId]
          );
          return exists.rowCount === 1 ? "conflict" : "not_found";
        }
        await client.query(
          `INSERT INTO choice_marks (choice_id, action, operator_email)
           VALUES ($1, $2, $3)`,
          [id, action, operatorEmail]
        );
        await client.query("COMMIT");
        return "ok";
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },

    retrySynthesis: async (synthesisId, operatorEmail) => {
      const requeued = await synthesis.requeue(synthesisId, operatorEmail);
      if (requeued) {
        return { status: "ok", interviewId: requeued.interviewId };
      }
      return (await synthesis.getSynthesis(synthesisId))
        ? { status: "not_failed" }
        : { status: "not_found" };
    },

    addPriceReview: async ({ optionId, operatorEmail, realCostHkd, note }) => {
      const { rows } = await pool.query<{ interview_id: string }>(
        `WITH target AS (
           SELECT o.id, s.interview_id FROM options o
             JOIN syntheses s ON s.id = o.synthesis_id WHERE o.id = $1
         ), inserted AS (
           INSERT INTO price_reviews (option_id, operator_email, real_cost_hkd, note)
           SELECT id, $2, $3, $4 FROM target RETURNING option_id
         )
         SELECT t.interview_id FROM target t JOIN inserted i ON i.option_id = t.id`,
        [optionId, operatorEmail, realCostHkd, note]
      );
      return rows[0] ? { interviewId: rows[0].interview_id } : null;
    },
  };
};
