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
import type { ChoiceFacts, InterviewFacts } from "./stats";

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
  websiteHost: string;
}

export interface InviteRequest {
  createdAt: Date;
  email: string;
  locale: string;
}

/** An account and the business it signed up for. */
export interface SignUp {
  approvedAt: Date | null;
  approvedBy: string | null;
  businessName: string | null;
  createdAt: Date;
  email: string;
  emailVerified: boolean;
  role: string | null;
  roleOther: string | null;
  staffCount: string | null;
  userId: string;
  website: string | null;
}

/** What the "you're approved" email needs. */
export interface ApprovedAccount {
  email: string;
  locale: Locale;
}

export const APPROVAL_ACTIONS = ["approve", "undo"] as const;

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

export interface DayRow {
  calls: number;
  costUsd: number;
  day: string;
}

export interface InterviewCost {
  completedAt: Date;
  interviewId: string;
  modelCalls: number;
  modelCostUsd: number;
  searchCostUsd: number;
  searches: number;
  websiteHost: string;
}

export interface Mismatch {
  createdAt: Date;
  error: string | null;
  purpose: string;
  requestedModel: string;
  servedModel: string | null;
  servedProvider: string | null;
}

export interface UsageReport {
  costPerFinished: InterviewCost[];
  mismatches: Mismatch[];
  modelByDay: DayRow[];
  modelByPurpose: UsageByPurpose[];
  searchByDay: DayRow[];
  searchByPurpose: SearchByPurpose[];
}

export interface DashboardInput {
  choices: ChoiceFacts[];
  interviews: InterviewSummary[];
  inviteRequests: number;
  signUpClickBrowsers: number;
  signUpClicks: number;
  signUps: number;
  verified: number;
  waitingForApproval: number;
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

export interface OpsStore {
  addPriceReview(input: {
    note: string;
    operatorEmail: string;
    optionId: string;
    realCostHkd: number;
  }): Promise<{ interviewId: string } | null>;
  /**
   * Approves a verified account. Null when there is nothing to approve: no
   * such account, its email isn't confirmed, it has no business (made
   * without the sign-up form, so it couldn't start an interview), or it is
   * approved already.
   */
  approveAccount(
    userId: string,
    operatorEmail: string
  ): Promise<ApprovedAccount | null>;
  dashboardInput(operatorEmails: readonly string[]): Promise<DashboardInput>;
  interviewDetail(interviewId: string): Promise<InterviewDetail | null>;
  inviteRequests(): Promise<InviteRequest[]>;
  listInterviews(): Promise<InterviewSummary[]>;
  /** Every account, the ones waiting for approval first, then newest first. */
  listSignUps(): Promise<SignUp[]>;
  markChoice(
    interviewId: string,
    action: ChoiceAction,
    operatorEmail: string
  ): Promise<MarkResult>;
  /**
   * Re-queues a failed synthesis round, recording who asked. It resumes
   * from its saved steps.
   */
  retrySynthesis(
    synthesisId: string,
    operatorEmail: string
  ): Promise<RetryResult>;
  /** Back to pending. False when the account wasn't approved. */
  undoApproval(userId: string): Promise<boolean>;
  usage(): Promise<UsageReport>;
}

// ------------------------------------------------------------------- SQL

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
    SELECT s.status, s.round FROM syntheses s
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
  website_host: string;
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

// Days in Hong Kong time, newest first.
const BY_DAY_SQL = (table: string) => `
SELECT to_char(created_at AT TIME ZONE 'Asia/Hong_Kong', 'YYYY-MM-DD') AS day,
       count(*)::int AS calls, coalesce(sum(cost_usd), 0)::float8 AS cost_usd
  FROM ${table}
 GROUP BY 1 ORDER BY 1 DESC LIMIT 60`;

// The model calls and searches made for an interview: the interview's own
// calls (its turns, record, website read and "Not right?" follow-ups) and
// every synthesis round's calls and searches.
const SUBJECTS_SQL = `
SELECT $1::text AS subject_id
 UNION ALL
SELECT s.id::text FROM syntheses s WHERE s.interview_id::text = $1`;

interface ChoiceRow {
  chosen_at: Date;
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
    listInterviews: () => summaries(),

    dashboardInput: async (operatorEmails) => {
      const lowered = operatorEmails.map((e) => e.toLowerCase());
      const [counts, list] = await Promise.all([
        pool.query<{
          click_browsers: number;
          clicks: number;
          invites: number;
          sign_ups: number;
          verified: number;
          waiting: number;
        }>(
          `SELECT (SELECT count(*)::int FROM invite_requests) AS invites,
                  (SELECT coalesce(sum(clicks), 0)::int FROM cta_clicks
                    WHERE cta = 'navbar_sign_up') AS clicks,
                  (SELECT coalesce(sum(first_clicks), 0)::int FROM cta_clicks
                    WHERE cta = 'navbar_sign_up') AS click_browsers,
                  count(*)::int AS sign_ups,
                  count(*) FILTER (WHERE "emailVerified")::int AS verified,
                  count(*) FILTER (WHERE "emailVerified" AND EXISTS (
                    SELECT 1 FROM businesses b WHERE b.owner_user_id = "user".id
                  ) AND NOT EXISTS (
                    SELECT 1 FROM account_approvals a WHERE a.user_id = "user".id
                  ))::int AS waiting
             FROM "user" WHERE lower(email) <> ALL($1::text[])`,
          [lowered]
        ),
        summaries(),
      ]);
      // An aggregate without GROUP BY always returns one row.
      const row = counts.rows[0] as (typeof counts.rows)[number];
      return {
        signUpClicks: row.clicks,
        signUpClickBrowsers: row.click_browsers,
        waitingForApproval: row.waiting,
        inviteRequests: row.invites,
        signUps: row.sign_ups,
        verified: row.verified,
        interviews: list,
        choices: list.flatMap((i) => (i.choice ? [i.choice] : [])),
      };
    },

    inviteRequests: async () => {
      const { rows } = await pool.query<InviteRequest>(
        `SELECT email, locale, created_at AS "createdAt"
           FROM invite_requests ORDER BY created_at DESC`
      );
      return rows;
    },

    listSignUps: async () => {
      const { rows } = await pool.query<SignUp>(
        `SELECT u.id AS "userId", u.email, u."emailVerified", u."createdAt",
                b.name AS "businessName", b.website, b.role,
                b.role_other AS "roleOther", b.staff_count AS "staffCount",
                a.approved_at AS "approvedAt", a.approved_by AS "approvedBy"
           FROM "user" u
           LEFT JOIN LATERAL (
             SELECT * FROM businesses WHERE owner_user_id = u.id
              ORDER BY created_at LIMIT 1
           ) b ON true
           LEFT JOIN account_approvals a ON a.user_id = u.id
          ORDER BY (a.user_id IS NULL AND u."emailVerified" AND b.id IS NOT NULL) DESC,
                   u."createdAt" DESC`
      );
      return rows;
    },

    approveAccount: async (userId, operatorEmail) => {
      const { rows } = await pool.query<ApprovedAccount>(
        `WITH approved AS (
           INSERT INTO account_approvals (user_id, approved_by)
           SELECT id, $2 FROM "user" u WHERE id = $1 AND "emailVerified"
              AND EXISTS (SELECT 1 FROM businesses WHERE owner_user_id = u.id)
           ON CONFLICT (user_id) DO NOTHING
           RETURNING user_id
         )
         SELECT u.email,
                (SELECT b.locale FROM businesses b
                  WHERE b.owner_user_id = u.id
                  ORDER BY b.created_at LIMIT 1) AS locale
           FROM approved JOIN "user" u ON u.id = approved.user_id`,
        [userId, operatorEmail]
      );
      return rows[0] ?? null;
    },

    undoApproval: async (userId) => {
      const { rowCount } = await pool.query(
        "DELETE FROM account_approvals WHERE user_id = $1",
        [userId]
      );
      return rowCount === 1;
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

    usage: async () => {
      const [
        modelByPurpose,
        searchByPurpose,
        modelByDay,
        searchByDay,
        costs,
        mismatches,
      ] = await Promise.all([
        pool.query<UsageRow>(USAGE_BY_PURPOSE_SQL("")),
        pool.query<SearchRow>(SEARCH_BY_PURPOSE_SQL("")),
        pool.query<{ calls: number; cost_usd: number; day: string }>(
          BY_DAY_SQL("model_usage")
        ),
        pool.query<{ calls: number; cost_usd: number; day: string }>(
          BY_DAY_SQL("search_usage")
        ),
        pool.query<{
          completed_at: Date;
          id: string;
          model_calls: number;
          model_cost: number;
          search_cost: number;
          searches: number;
          website_host: string;
        }>(
          `WITH subjects AS (
             SELECT i.id AS interview_id, i.id::text AS subject_id
               FROM interviews i WHERE i.status = 'complete'
             UNION ALL
             SELECT s.interview_id, s.id::text
               FROM syntheses s JOIN interviews i ON i.id = s.interview_id
              WHERE i.status = 'complete'
           )
           SELECT i.id, i.website_host, i.completed_at,
                  (SELECT count(*)::int FROM model_usage m
                    WHERE m.subject_id IN (SELECT subject_id FROM subjects WHERE interview_id = i.id)) AS model_calls,
                  (SELECT coalesce(sum(m.cost_usd), 0)::float8 FROM model_usage m
                    WHERE m.subject_id IN (SELECT subject_id FROM subjects WHERE interview_id = i.id)) AS model_cost,
                  (SELECT count(*)::int FROM search_usage su
                    WHERE su.subject_id IN (SELECT subject_id FROM subjects WHERE interview_id = i.id)) AS searches,
                  (SELECT coalesce(sum(su.cost_usd), 0)::float8 FROM search_usage su
                    WHERE su.subject_id IN (SELECT subject_id FROM subjects WHERE interview_id = i.id)) AS search_cost
             FROM interviews i WHERE i.status = 'complete'
            ORDER BY i.completed_at DESC`
        ),
        pool.query<Mismatch>(
          `SELECT created_at AS "createdAt", purpose, requested_model AS "requestedModel",
                  served_model AS "servedModel", served_provider AS "servedProvider", error
             FROM model_usage
            WHERE error LIKE 'served_model_mismatch%'
            ORDER BY created_at DESC LIMIT 200`
        ),
      ]);
      const day = (r: { calls: number; cost_usd: number; day: string }) => ({
        day: r.day,
        calls: r.calls,
        costUsd: r.cost_usd,
      });
      return {
        modelByPurpose: modelByPurpose.rows.map(toUsage),
        searchByPurpose: searchByPurpose.rows.map(toSearch),
        modelByDay: modelByDay.rows.map(day),
        searchByDay: searchByDay.rows.map(day),
        costPerFinished: costs.rows.map((r) => ({
          interviewId: r.id,
          websiteHost: r.website_host,
          completedAt: r.completed_at,
          modelCalls: r.model_calls,
          modelCostUsd: r.model_cost,
          searches: r.searches,
          searchCostUsd: r.search_cost,
        })),
        mismatches: mismatches.rows,
      };
    },
  };
};
