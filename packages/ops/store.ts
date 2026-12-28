import {
  createInviteToken,
  findActiveInviteToken,
  INVITE_DAYS,
} from "@repo/auth/invites";
import type { InviteData } from "@repo/auth/schema";
import type { Locale } from "@repo/internationalization";
import {
  createPgStore,
  enqueuePreparation,
  SEND_INVITE_JOB,
  withTransaction,
} from "@repo/interview/store";
import type {
  Finding,
  Interview,
  InterviewMessage,
} from "@repo/interview/types";
import { createPgSynthesisStore } from "@repo/synthesis/store";
import type {
  FeedbackRecord,
  OptionRecord,
  SynthesisRecord,
} from "@repo/synthesis/types";
import type { Pool } from "pg";
import {
  type InterviewFacts,
  type PipelineStatus,
  pipelineStatusOf,
} from "./stats";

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

/** One row in the unified /ops pipeline table. */
export interface PipelineRow {
  businessName: string | null;
  email: string;
  href: string;
  key: string;
  name: string | null;
  status: PipelineStatus;
  updatedAt: Date;
  website: string | null;
}

/** An account an operator created, and the business it is for. */
export interface Invite {
  accepted: boolean;
  businessName: string;
  createdAt: Date;
  /** What the business does, when it has no website. */
  description: string | null;
  email: string;
  /** The link in the last email is too old to work. */
  expired: boolean;
  /** Null when they created their own account. */
  invitedBy: string | null;
  name: string;
  preparation: "preparing" | "ready" | "failed";
  role: string | null;
  roleOther: string | null;
  /** Null when no email has gone out yet. */
  sentAt: Date | null;
  staffCount: string | null;
  userId: string;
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

/** One invitation, with what Roald prepared for it. */
export interface InviteDetail extends Invite {
  findings: Finding[];
  /** Set once they have started: nothing can be edited any more. */
  interviewId: string | null;
  locale: Locale;
  opening: string | null;
  questionBank: string | null;
  /** Automatic initial delivery job is still queued or running. */
  sending: boolean;
  /** Preparing has taken so long that it must have died. */
  stuck: boolean;
  websiteSummary: string | null;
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
  websiteHost: string | null;
}

export interface UsageReport {
  costPerFinished: InterviewCost[];
  modelByDay: DayRow[];
  modelByPurpose: UsageByPurpose[];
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
  /** False when the code exists already. */
  createCode(
    input: { code: string; maxUses: number },
    operatorEmail: string
  ): Promise<boolean>;
  /**
   * Creates the account (no password yet) and its business, and queues
   * Roald's preparation. Returns the new user's id, or null when the email
   * already has an account.
   */
  createInvite(
    input: InviteData,
    operatorEmail: string
  ): Promise<string | null>;
  interviewDetail(interviewId: string): Promise<InterviewDetail | null>;
  inviteDetail(userId: string): Promise<InviteDetail | null>;
  /**
   * A fresh link for the automatic initial delivery job. Null once already
   * sent, accepted, or not ready.
   */
  issueInitialInviteLink(userId: string): Promise<InviteLink | null>;
  /**
   * A fresh link for manual send/resend. Null when there is no such
   * invitation, it has been accepted, Roald is preparing, or automatic
   * initial delivery is still queued or running.
   */
  issueInviteLink(userId: string): Promise<InviteLink | null>;
  /** Newest first. */
  listCodes(): Promise<AccessCode[]>;
  /** Unified pipeline rows across waitlist, invites, interviews and choices. */
  listPipeline(): Promise<PipelineRow[]>;
  markChoice(
    interviewId: string,
    action: ChoiceAction,
    operatorEmail: string
  ): Promise<MarkResult>;
  markInviteSent(userId: string): Promise<void>;
  /**
   * Queues the preparation again for any unstarted invite (ready, failed, or
   * stuck) when no automatic initial delivery is pending. Leaves sent_at intact
   * so an already-sent invite is not emailed again when preparation finishes.
   */
  prepareAgain(userId: string): Promise<boolean>;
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
  savePreparation(
    userId: string,
    input: { opening: string; questionBank: string }
  ): Promise<boolean>;
  /** The operator's edits. False before it is ready or once they started. */
  /** False when there is no such code. */
  setCodeActive(code: string, active: boolean): Promise<boolean>;
  usage(): Promise<UsageReport>;
  /** Full waitlist entry by id (for /ops/waitlist/[id] and pre-filling invites). */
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

// Days in Hong Kong time, newest first.
const BY_DAY_SQL = (table: string) => `
SELECT to_char(created_at AT TIME ZONE 'Asia/Hong_Kong', 'YYYY-MM-DD') AS day,
       count(*)::int AS calls, coalesce(sum(cost_usd), 0)::float8 AS cost_usd
  FROM ${table}
 GROUP BY 1 ORDER BY 1 DESC LIMIT 60`;

// The model calls and searches made for an interview: the interview's own
// calls (its turns, record, website read and "Not right?" follow-ups) and
// every synthesis round's calls and searches.
const INVITE_TABLES = `invites i
  JOIN "user" u ON u.id = i.user_id
  JOIN businesses b ON b.owner_user_id = u.id`;

/** $1 is INVITE_DAYS. */
const INVITE_COLUMNS = `u.id AS "userId", u.email, u.name,
  u."emailVerified" AS accepted, b.name AS "businessName", b.website, b.description, b.role,
  b.role_other AS "roleOther", b.staff_count AS "staffCount",
  i.invited_by AS "invitedBy", i.created_at AS "createdAt",
  i.sent_at AS "sentAt", i.preparation,
  coalesce(i.sent_at < now() - $1 * interval '1 day', false) AS expired`;

/** Longer than the job's three attempts take, with their waits. */
const STUCK = "i.preparation_started_at < now() - interval '15 minutes'";

/** True while automatic initial invite delivery is still queued or running. */
const AUTO_SEND_PENDING = `EXISTS (
  SELECT 1 FROM jobs j
   WHERE j.kind = '${SEND_INVITE_JOB}'
     AND j.payload->>'userId' = i.user_id
     AND j.status IN ('queued', 'running')
)`;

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
    listPipeline: async () => {
      const [waitlistRes, invitedRes, orphanRes] = await Promise.all([
        pool.query<{
          created_at: Date;
          email: string;
          id: string;
          name: string | null;
          website: string | null;
        }>(
          `SELECT w.id, w.email, w.name, w.website, w.created_at
             FROM waitlist w
            WHERE NOT EXISTS (
              SELECT 1 FROM "user" u WHERE lower(u.email) = lower(w.email)
            )
            ORDER BY w.created_at DESC`
        ),
        pool.query<{
          accepted: boolean;
          business_name: string;
          choice_status: "chosen" | "invoiced" | null;
          email: string;
          interview_id: string | null;
          interview_status: InterviewFacts["status"] | null;
          invoiced_at: Date | null;
          latest_synthesis_status: string | null;
          name: string | null;
          paid_at: Date | null;
          preparation: Invite["preparation"];
          sending: boolean;
          sent_at: Date | null;
          updated_at: Date;
          user_id: string;
          website: string | null;
        }>(
          `SELECT u.id AS user_id, u.email,
                  coalesce(nullif(u.name, ''), w.name) AS name,
                  u."emailVerified" AS accepted,
                  b.name AS business_name, b.website,
                  i.preparation, i.sent_at,
                  ${AUTO_SEND_PENDING} AS sending,
                  iv.id AS interview_id, iv.status AS interview_status,
                  ls.status AS latest_synthesis_status,
                  c.status AS choice_status, c.invoiced_at, c.paid_at,
                  GREATEST(
                    i.created_at, i.sent_at, i.preparation_started_at,
                    iv.last_active_at, iv.completed_at,
                    ls.updated_at, c.chosen_at, c.invoiced_at, c.paid_at
                  ) AS updated_at
             FROM ${INVITE_TABLES}
             LEFT JOIN waitlist w ON lower(w.email) = lower(u.email)
             LEFT JOIN LATERAL (
               SELECT id, status, last_active_at, completed_at
                 FROM interviews WHERE user_id = u.id
                ORDER BY started_at DESC LIMIT 1
             ) iv ON true
             LEFT JOIN LATERAL (
               SELECT ${ROUND_STATUS} AS status, updated_at FROM syntheses
                WHERE interview_id = iv.id ORDER BY round DESC LIMIT 1
             ) ls ON true
             LEFT JOIN choices c ON c.interview_id = iv.id`
        ),
        pool.query<{
          business_name: string | null;
          choice_status: "chosen" | "invoiced" | null;
          email: string | null;
          interview_id: string;
          interview_status: InterviewFacts["status"];
          invoiced_at: Date | null;
          latest_synthesis_status: string | null;
          name: string | null;
          paid_at: Date | null;
          updated_at: Date;
          website: string | null;
        }>(
          `SELECT iv.id AS interview_id, iv.status AS interview_status,
                  coalesce(b.website, iv.website_host) AS website,
                  b.name AS business_name,
                  u.email, nullif(u.name, '') AS name,
                  ls.status AS latest_synthesis_status,
                  c.status AS choice_status, c.invoiced_at, c.paid_at,
                  GREATEST(
                    iv.last_active_at, iv.completed_at,
                    ls.updated_at, c.chosen_at, c.invoiced_at, c.paid_at
                  ) AS updated_at
             FROM interviews iv
             LEFT JOIN businesses b ON b.id = iv.business_id
             LEFT JOIN "user" u ON u.id = iv.user_id
             LEFT JOIN LATERAL (
               SELECT ${ROUND_STATUS} AS status, updated_at FROM syntheses
                WHERE interview_id = iv.id ORDER BY round DESC LIMIT 1
             ) ls ON true
             LEFT JOIN choices c ON c.interview_id = iv.id
            WHERE iv.user_id IS NULL
               OR NOT EXISTS (SELECT 1 FROM invites inv WHERE inv.user_id = iv.user_id)`
        ),
      ]);

      const rows: PipelineRow[] = [
        ...waitlistRes.rows.map((w) => ({
          key: `waitlist:${w.id}`,
          email: w.email,
          name: w.name,
          businessName: null,
          website: w.website,
          status: "requested" as const,
          updatedAt: w.created_at,
          href: `/ops/waitlist/${w.id}`,
        })),
        ...invitedRes.rows.map((r) => ({
          key: `user:${r.user_id}`,
          email: r.email,
          name: r.name,
          businessName: r.business_name,
          website: r.website,
          status: pipelineStatusOf({
            invite: {
              accepted: r.accepted,
              preparation: r.preparation,
              sending: r.sending,
              sentAt: r.sent_at,
            },
            interview: r.interview_status
              ? {
                  status: r.interview_status,
                  latestSynthesisStatus: r.latest_synthesis_status,
                }
              : null,
            choice: r.choice_status
              ? {
                  status: r.choice_status,
                  invoicedAt: r.invoiced_at,
                  paidAt: r.paid_at,
                }
              : null,
          }),
          updatedAt: r.updated_at,
          href: r.interview_id
            ? `/ops/interviews/${r.interview_id}`
            : `/ops/invites/${r.user_id}`,
        })),
        ...orphanRes.rows.map((r) => ({
          key: `interview:${r.interview_id}`,
          email: r.email ?? "—",
          name: r.name,
          businessName: r.business_name,
          website: r.website,
          status: pipelineStatusOf({
            interview: {
              status: r.interview_status,
              latestSynthesisStatus: r.latest_synthesis_status,
            },
            choice: r.choice_status
              ? {
                  status: r.choice_status,
                  invoicedAt: r.invoiced_at,
                  paidAt: r.paid_at,
                }
              : null,
          }),
          updatedAt: r.updated_at,
          href: `/ops/interviews/${r.interview_id}`,
        })),
      ];
      return rows.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
    },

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

    inviteDetail: async (userId) => {
      const { rows } = await pool.query<InviteDetail>(
        `SELECT ${INVITE_COLUMNS}, b.locale, i.findings, i.opening,
                i.question_bank AS "questionBank",
                i.website_summary AS "websiteSummary",
                (SELECT id FROM interviews WHERE user_id = i.user_id LIMIT 1) AS "interviewId",
                ${AUTO_SEND_PENDING} AS sending,
                i.preparation = 'preparing' AND ${STUCK} AS stuck
           FROM ${INVITE_TABLES} WHERE i.user_id = $2`,
        [INVITE_DAYS, userId]
      );
      return rows[0] ?? null;
    },

    savePreparation: (userId, { opening, questionBank }) =>
      withTransaction(pool, async (tx) => {
        // The lock startInterview takes, in a statement of its own: the update
        // then sees an interview that started while this waited.
        await tx.query("SELECT 1 FROM invites WHERE user_id = $1 FOR UPDATE", [
          userId,
        ]);
        const { rowCount } = await tx.query(
          `UPDATE invites SET opening = $2, question_bank = $3
          WHERE user_id = $1 AND preparation = 'ready'
            AND NOT EXISTS (SELECT 1 FROM interviews WHERE user_id = $1)`,
          [userId, opening, questionBank]
        );
        return rowCount === 1;
      }),

    prepareAgain: (userId) =>
      withTransaction(pool, async (tx) => {
        // The lock startInterview takes, in a statement of its own: the update
        // then sees an interview that started while this waited.
        await tx.query("SELECT 1 FROM invites WHERE user_id = $1 FOR UPDATE", [
          userId,
        ]);
        const { rowCount } = await tx.query(
          `UPDATE invites i
              SET preparation = 'preparing', preparation_step = 'reading',
                  preparation_started_at = now()
            WHERE i.user_id = $1
              AND (i.preparation IN ('ready', 'failed')
                   OR (i.preparation = 'preparing' AND ${STUCK}))
              AND NOT ${AUTO_SEND_PENDING}
              AND NOT EXISTS (SELECT 1 FROM interviews WHERE user_id = $1)`,
          [userId]
        );
        if (rowCount !== 1) {
          return false;
        }
        await enqueuePreparation(tx, userId);
        return true;
      }),

    createInvite: (input, operatorEmail) =>
      withTransaction(pool, async (tx) => {
        const { rows } = await tx.query<{ user_id: string }>(
          `WITH account AS (
           INSERT INTO "user" ("id", "name", "email", "emailVerified")
           VALUES (gen_random_uuid()::text, $1, $2, false)
           ON CONFLICT ("email") DO NOTHING
           RETURNING "id"
         ), business AS (
           INSERT INTO businesses
             (owner_user_id, name, website, website_host, staff_count, role, role_other, locale)
           SELECT id, $3, $4, $5, $6, $7, $8, $9 FROM account
         )
         INSERT INTO invites (user_id, invited_by)
         SELECT id, $10 FROM account
         RETURNING user_id`,
          [
            input.name,
            input.email,
            input.businessName,
            input.website,
            input.websiteHost,
            input.staffCount,
            input.role,
            input.roleOther,
            input.locale,
            operatorEmail,
          ]
        );
        const userId = rows[0]?.user_id ?? null;
        if (userId) {
          await enqueuePreparation(tx, userId);
        }
        return userId;
      }),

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

    issueInviteLink: async (userId) => {
      const { rows } = await pool.query<Omit<InviteLink, "token">>(
        `SELECT u.email, b.locale
           FROM invites i
           JOIN "user" u ON u.id = i.user_id
           JOIN businesses b ON b.owner_user_id = u.id
          WHERE i.user_id = $1
            AND i.preparation <> 'preparing'
            AND NOT ${AUTO_SEND_PENDING}`,
        [userId]
      );
      const token = rows[0] && (await createInviteToken(pool, userId));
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

    usage: async () => {
      const [modelByPurpose, modelByDay, costs] = await Promise.all([
        pool.query<UsageRow>(USAGE_BY_PURPOSE_SQL("")),
        pool.query<{ calls: number; cost_usd: number; day: string }>(
          BY_DAY_SQL("model_usage")
        ),
        pool.query<{
          completed_at: Date;
          id: string;
          model_calls: number;
          model_cost: number;
          website_host: string | null;
        }>(
          `WITH subjects AS (
             SELECT i.id AS interview_id, i.id::text AS subject_id
               FROM interviews i WHERE i.status = 'complete'
             UNION ALL
             SELECT i.id, i.user_id
               FROM interviews i WHERE i.status = 'complete' AND i.user_id IS NOT NULL
             UNION ALL
             SELECT s.interview_id, s.id::text
               FROM syntheses s JOIN interviews i ON i.id = s.interview_id
              WHERE i.status = 'complete'
           )
           SELECT i.id, i.website_host, i.completed_at,
                  (SELECT count(*)::int FROM model_usage m
                    WHERE m.subject_id IN (SELECT subject_id FROM subjects WHERE interview_id = i.id)) AS model_calls,
                  (SELECT coalesce(sum(m.cost_usd), 0)::float8 FROM model_usage m
                    WHERE m.subject_id IN (SELECT subject_id FROM subjects WHERE interview_id = i.id)) AS model_cost
             FROM interviews i WHERE i.status = 'complete'
            ORDER BY i.completed_at DESC`
        ),
      ]);
      const day = (r: { calls: number; cost_usd: number; day: string }) => ({
        day: r.day,
        calls: r.calls,
        costUsd: r.cost_usd,
      });
      return {
        modelByPurpose: modelByPurpose.rows.map(toUsage),
        modelByDay: modelByDay.rows.map(day),
        costPerFinished: costs.rows.map((r) => ({
          interviewId: r.id,
          websiteHost: r.website_host,
          completedAt: r.completed_at,
          modelCalls: r.model_calls,
          modelCostUsd: r.model_cost,
        })),
      };
    },
  };
};
