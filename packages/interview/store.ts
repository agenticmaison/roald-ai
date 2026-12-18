import { enqueueJob } from "@repo/jobs/queue";
import type { Pool, PoolClient } from "pg";
import type { InterviewLocale } from "./prompt";
import { type Coverage, coveredCount, parseRecord } from "./record";
import type {
  BusinessForInterview,
  EventKind,
  Interview,
  InterviewMessage,
  InterviewStore,
} from "./types";

// The interview tables (migrations 0030-0032) in Postgres. Takes the pool so
// the integration test can point it at a throwaway database.

export const WEBSITE_READ_JOB = "website_read";
export const SYNTHESIS_JOB = "synthesis";

/** The longest a single heartbeat may add, in seconds. */
export const MAX_HEARTBEAT_SECONDS = 30;

interface InterviewRow {
  active_seconds: number;
  business_id: string | null;
  completed_at: Date | null;
  coverage: Coverage;
  id: string;
  last_active_at: Date;
  locale: InterviewLocale;
  needs_whatsapp_or_wechat: boolean;
  record: unknown;
  record_through_sequence: number;
  record_version: number;
  replying_until: Date | null;
  started_at: Date;
  status: Interview["status"];
  user_id: string | null;
  website_host: string;
  website_status: Interview["websiteStatus"];
  website_summary: string | null;
}

const toInterview = (row: InterviewRow): Interview => ({
  id: row.id,
  businessId: row.business_id,
  userId: row.user_id,
  websiteHost: row.website_host,
  status: row.status,
  locale: row.locale,
  websiteStatus: row.website_status,
  websiteSummary: row.website_summary,
  startedAt: row.started_at,
  lastActiveAt: row.last_active_at,
  completedAt: row.completed_at,
  activeSeconds: row.active_seconds,
  coverage: row.coverage,
  record: row.record === null ? null : parseRecord(row.record),
  recordVersion: row.record_version,
  recordThroughSequence: row.record_through_sequence,
  needsWhatsappOrWechat: row.needs_whatsapp_or_wechat,
  replyingUntil: row.replying_until,
});

interface MessageRow {
  client_message_id: string | null;
  content: string;
  created_at: Date;
  id: string;
  kind: InterviewMessage["kind"];
  role: InterviewMessage["role"];
  sequence: number;
}

const toMessage = (row: MessageRow): InterviewMessage => ({
  id: row.id,
  sequence: row.sequence,
  role: row.role,
  kind: row.kind,
  content: row.content,
  clientMessageId: row.client_message_id,
  createdAt: row.created_at,
});

const MESSAGE_COLUMNS =
  "id, sequence, role, kind, content, client_message_id, created_at";

const withTransaction = async <T>(
  pool: Pool,
  fn: (tx: PoolClient) => Promise<T>
): Promise<T> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};

export const createPgStore = (pool: Pool): InterviewStore => {
  const one = async (sql: string, params: unknown[]) => {
    const { rows } = await pool.query<InterviewRow>(sql, params);
    return rows[0] ? toInterview(rows[0]) : null;
  };

  const counts = (interviewId: string) =>
    pool
      .query<{ messages: number; coverage: Coverage; active: number }>(
        `SELECT (SELECT count(*)::int FROM interview_messages WHERE interview_id = i.id) AS messages,
                i.coverage, i.active_seconds AS active
           FROM interviews i WHERE i.id = $1`,
        [interviewId]
      )
      .then(({ rows }) => rows[0]);

  return {
    getInterview: (id) => one("SELECT * FROM interviews WHERE id = $1", [id]),

    getInterviewForUser: (userId) =>
      one(
        "SELECT * FROM interviews WHERE user_id = $1 ORDER BY started_at DESC LIMIT 1",
        [userId]
      ),

    isHostTakenByOther: async (websiteHost, userId) => {
      const { rowCount } = await pool.query(
        `SELECT 1 FROM interviews
          WHERE website_host = $1 AND user_id IS DISTINCT FROM $2`,
        [websiteHost, userId]
      );
      return (rowCount ?? 0) > 0;
    },

    getBusiness: async (businessId) => {
      const { rows } = await pool.query<BusinessForInterview>(
        `SELECT id, owner_user_id AS "ownerUserId", name, website,
                website_host AS "websiteHost", staff_count AS "staffCount",
                role, role_other AS "roleOther"
           FROM businesses WHERE id = $1`,
        [businessId]
      );
      return rows[0] ?? null;
    },

    startInterview: (business, userId, locale) =>
      withTransaction(pool, async (tx) => {
        const inserted = await tx.query<InterviewRow>(
          `INSERT INTO interviews (business_id, user_id, website_host, locale)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT DO NOTHING
           RETURNING *`,
          [business.id, userId, business.websiteHost, locale]
        );
        const row = inserted.rows[0];
        if (row) {
          await enqueueJob(
            tx,
            WEBSITE_READ_JOB,
            { interviewId: row.id },
            { maxAttempts: 3 }
          );
          return { ok: true, interview: toInterview(row), created: true };
        }
        // The host (or this business) already has an interview.
        const existing = await tx.query<InterviewRow>(
          "SELECT * FROM interviews WHERE website_host = $1 OR business_id = $2 LIMIT 1",
          [business.websiteHost, business.id]
        );
        const found = existing.rows[0];
        if (found && found.user_id === userId) {
          return { ok: true, interview: toInterview(found), created: false };
        }
        return { ok: false, reason: "taken" };
      }),

    saveWebsiteRead: async (interviewId, summary) => {
      const { rowCount } = await pool.query(
        `UPDATE interviews
            SET website_summary = $2,
                website_status = CASE WHEN $2::text IS NULL THEN 'unreadable' ELSE 'read' END,
                status = CASE WHEN status = 'reading_website' THEN 'in_progress' ELSE status END,
                updated_at = now()
          WHERE id = $1 AND website_status = 'pending'`,
        [interviewId, summary]
      );
      return rowCount === 1;
    },

    listMessages: async (interviewId) => {
      const { rows } = await pool.query<MessageRow>(
        `SELECT ${MESSAGE_COLUMNS} FROM interview_messages
          WHERE interview_id = $1 ORDER BY sequence`,
        [interviewId]
      );
      return rows.map(toMessage);
    },

    insertMessage: async (interviewId, message) => {
      const { rows } = await pool.query<MessageRow>(
        `INSERT INTO interview_messages
           (interview_id, sequence, role, kind, content, client_message_id, model_usage_id)
         SELECT $1, coalesce(max(sequence), 0) + 1, $2, $3, $4, $5, $6
           FROM interview_messages WHERE interview_id = $1
         ON CONFLICT (interview_id, client_message_id) DO NOTHING
         RETURNING ${MESSAGE_COLUMNS}`,
        [
          interviewId,
          message.role,
          message.kind,
          message.content,
          message.clientMessageId ?? null,
          message.modelUsageId ?? null,
        ]
      );
      await pool.query(
        "UPDATE interviews SET last_active_at = now(), updated_at = now() WHERE id = $1",
        [interviewId]
      );
      return rows[0] ? toMessage(rows[0]) : null;
    },

    claimReply: async (interviewId, holdMs) => {
      const { rowCount } = await pool.query(
        `UPDATE interviews
            SET replying_until = now() + $2::double precision * interval '1 millisecond'
          WHERE id = $1 AND status = 'in_progress'
            AND (replying_until IS NULL OR replying_until < now())`,
        [interviewId, holdMs]
      );
      return rowCount === 1;
    },

    releaseReply: async (interviewId) => {
      await pool.query(
        "UPDATE interviews SET replying_until = NULL WHERE id = $1",
        [interviewId]
      );
    },

    claimRecap: async (interviewId, gapMs) => {
      const { rowCount } = await pool.query(
        `UPDATE interviews SET last_active_at = now()
          WHERE id = $1
            AND last_active_at < now() - $2::double precision * interval '1 millisecond'`,
        [interviewId, gapMs]
      );
      return rowCount === 1;
    },

    touch: async (interviewId) => {
      await pool.query(
        "UPDATE interviews SET last_active_at = now() WHERE id = $1",
        [interviewId]
      );
    },

    saveRecord: async (interviewId, record, coverage, throughSequence) => {
      const { rowCount } = await pool.query(
        `UPDATE interviews
            SET record = $2::jsonb, coverage = $3::jsonb,
                needs_whatsapp_or_wechat = $4,
                record_through_sequence = $5,
                record_version = record_version + 1,
                updated_at = now()
          WHERE id = $1 AND record_through_sequence < $5`,
        [
          interviewId,
          JSON.stringify(record),
          JSON.stringify(coverage),
          record.needs_whatsapp_or_wechat,
          throughSequence,
        ]
      );
      return rowCount === 1;
    },

    addActiveTime: async (interviewId, seconds) => {
      const capped = Math.max(
        0,
        Math.min(MAX_HEARTBEAT_SECONDS, Math.floor(seconds))
      );
      // Never more than the time since the last heartbeat, so a client
      // sending heartbeats faster than real time can't inflate the total.
      await pool.query(
        `UPDATE interviews
            SET active_seconds = active_seconds + LEAST(
                  $2::int,
                  CASE WHEN last_heartbeat_at IS NULL THEN $2::int
                       ELSE GREATEST(0, floor(extract(epoch FROM now() - last_heartbeat_at)))::int END),
                last_heartbeat_at = now(),
                last_active_at = now()
          WHERE id = $1 AND status = 'in_progress'`,
        [interviewId, capped]
      );
    },

    addEvent: async (interviewId, kind: EventKind) => {
      const state = await counts(interviewId);
      await pool.query(
        `INSERT INTO interview_events
           (interview_id, kind, message_count, covered_count, active_seconds)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          interviewId,
          kind,
          state?.messages ?? 0,
          state ? coveredCount(state.coverage) : 0,
          state?.active ?? 0,
        ]
      );
    },

    complete: (interviewId, recordVersion) =>
      withTransaction(pool, async (tx) => {
        // A turn takes the reply lock (the same row) before it saves the
        // user's message, so no message can slip in between these checks.
        const { rowCount } = await tx.query(
          `UPDATE interviews i
              SET status = 'complete', completed_at = now(), updated_at = now()
            WHERE i.id = $1 AND i.status = 'in_progress'
              AND i.record_version = $2
              AND (i.replying_until IS NULL OR i.replying_until < now())
              AND NOT EXISTS (
                SELECT 1 FROM interview_messages m
                 WHERE m.interview_id = i.id AND m.role = 'user'
                   AND m.sequence > i.record_through_sequence)`,
          [interviewId, recordVersion]
        );
        if (rowCount !== 1) {
          return false;
        }
        // The synthesis handler comes with the next task; until then the
        // job waits in the queue (workers only claim kinds they handle).
        await enqueueJob(tx, SYNTHESIS_JOB, { interviewId });
        return true;
      }),
  };
};
