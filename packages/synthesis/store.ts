import { SYNTHESIS_JOB } from "@repo/interview/store";
import { enqueueJob } from "@repo/jobs/queue";
import type { Pool, PoolClient } from "pg";
import type {
  ChoiceRecord,
  FeedbackRecord,
  OptionRecord,
  SynthesisRecord,
  SynthesisStore,
} from "./types";

// The synthesis tables (migrations 0040-0043) in Postgres. Takes the pool so
// the integration test can point it at a throwaway database.

interface SynthesisRow {
  attempts: number;
  completed_at: Date | null;
  created_at: Date;
  current_step: SynthesisRecord["currentStep"];
  error: string | null;
  id: string;
  interview_id: string;
  notified_at: Date | null;
  rejected_candidates: SynthesisRecord["rejectedCandidates"];
  rescope: SynthesisRecord["rescope"];
  research_sources: SynthesisRecord["researchSources"];
  result: SynthesisRecord["result"];
  round: number;
  status: SynthesisRecord["status"];
  steps: Record<string, unknown>;
}

const toSynthesis = (row: SynthesisRow): SynthesisRecord => ({
  id: row.id,
  interviewId: row.interview_id,
  round: row.round,
  status: row.status,
  currentStep: row.current_step,
  steps: row.steps,
  result: row.result,
  rejectedCandidates: row.rejected_candidates,
  rescope: row.rescope,
  researchSources: row.research_sources,
  error: row.error,
  attempts: row.attempts,
  completedAt: row.completed_at,
  notifiedAt: row.notified_at,
  createdAt: row.created_at,
});

interface OptionRow {
  carried_from: string | null;
  created_at: Date;
  id: string;
  is_pick: boolean;
  launch_price: number;
  monthly_fee_introductory: number;
  monthly_fee_standard: number;
  original_price: number;
  pick_reason: string | null;
  position: number;
  price: OptionRecord["price"];
  pricing_config_version: string;
  scope: OptionRecord["scope"];
  synthesis_id: string;
}

const toOption = (row: OptionRow): OptionRecord => ({
  id: row.id,
  synthesisId: row.synthesis_id,
  position: row.position,
  isPick: row.is_pick,
  pickReason: row.pick_reason,
  scope: row.scope,
  price: row.price,
  originalPrice: row.original_price,
  launchPrice: row.launch_price,
  monthlyFeeIntroductory: row.monthly_fee_introductory,
  monthlyFeeStandard: row.monthly_fee_standard,
  pricingConfigVersion: row.pricing_config_version,
  carriedFrom: row.carried_from,
  createdAt: row.created_at,
});

interface FeedbackRow {
  after_round: number;
  answer: string | null;
  answered_at: Date | null;
  follow_up: string | null;
  id: string;
  interview_id: string;
  what_is_wrong: string;
}

const toFeedback = (row: FeedbackRow): FeedbackRecord => ({
  id: row.id,
  interviewId: row.interview_id,
  afterRound: row.after_round,
  whatIsWrong: row.what_is_wrong,
  followUp: row.follow_up,
  answer: row.answer,
  answeredAt: row.answered_at,
});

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

export const createPgSynthesisStore = (pool: Pool): SynthesisStore => {
  const one = async (sql: string, params: unknown[]) => {
    const { rows } = await pool.query<SynthesisRow>(sql, params);
    return rows[0] ? toSynthesis(rows[0]) : null;
  };

  return {
    getSynthesis: (id) => one("SELECT * FROM syntheses WHERE id = $1", [id]),

    latestSynthesis: (interviewId) =>
      one(
        "SELECT * FROM syntheses WHERE interview_id = $1 ORDER BY round DESC LIMIT 1",
        [interviewId]
      ),

    listSyntheses: async (interviewId) => {
      const { rows } = await pool.query<SynthesisRow>(
        "SELECT * FROM syntheses WHERE interview_id = $1 ORDER BY round",
        [interviewId]
      );
      return rows.map(toSynthesis);
    },

    ensureFirstRound: async (interviewId) => {
      await pool.query(
        `INSERT INTO syntheses (interview_id, round) VALUES ($1, 1)
         ON CONFLICT (interview_id, round) DO NOTHING`,
        [interviewId]
      );
      return (await one(
        "SELECT * FROM syntheses WHERE interview_id = $1 AND round = 1",
        [interviewId]
      )) as SynthesisRecord;
    },

    startRun: async (id) => {
      await pool.query(
        `UPDATE syntheses
            SET status = 'running', attempts = attempts + 1,
                started_at = coalesce(started_at, now()), updated_at = now()
          WHERE id = $1 AND status IN ('queued', 'running')`,
        [id]
      );
    },

    setStep: async (id, step) => {
      await pool.query(
        "UPDATE syntheses SET current_step = $2, updated_at = now() WHERE id = $1 AND status <> 'complete'",
        [id, step]
      );
    },

    saveStep: async (id, key, value, currentStep) => {
      await pool.query(
        `UPDATE syntheses
            SET steps = steps || jsonb_build_object($2::text, $3::jsonb),
                current_step = coalesce($4, current_step),
                updated_at = now()
          WHERE id = $1 AND status <> 'complete'`,
        [id, key, JSON.stringify(value), currentStep ?? null]
      );
    },

    recordError: async (id, code) => {
      await pool.query(
        "UPDATE syntheses SET error = $2, updated_at = now() WHERE id = $1 AND status <> 'complete'",
        [id, code]
      );
    },

    requeue: (id, operatorEmail) =>
      withTransaction(pool, async (tx) => {
        const { rows: before } = await tx.query<{ error: string | null }>(
          "SELECT error FROM syntheses WHERE id = $1 AND status = 'failed' FOR UPDATE",
          [id]
        );
        if (!before[0]) {
          return null;
        }
        const { rows } = await tx.query<SynthesisRow>(
          `UPDATE syntheses SET status = 'queued', error = NULL, updated_at = now()
            WHERE id = $1 RETURNING *`,
          [id]
        );
        const synthesis = toSynthesis(rows[0] as SynthesisRow);
        await tx.query(
          `INSERT INTO synthesis_retries (synthesis_id, operator_email, previous_error)
           VALUES ($1, $2, $3)`,
          [id, operatorEmail.toLowerCase(), before[0].error]
        );
        await enqueueJob(tx, SYNTHESIS_JOB, {
          interviewId: synthesis.interviewId,
          synthesisId: synthesis.id,
        });
        return synthesis;
      }),

    fail: async (id, code) => {
      await pool.query(
        `UPDATE syntheses SET status = 'failed', error = $2, updated_at = now()
          WHERE id = $1 AND status <> 'complete'`,
        [id, code]
      );
    },

    finish: (id, done) =>
      withTransaction(pool, async (tx) => {
        const { rowCount } = await tx.query(
          `UPDATE syntheses
              SET status = 'complete', current_step = 'done', completed_at = now(),
                  result = $2::jsonb, rejected_candidates = $3::jsonb,
                  research_sources = $4::jsonb, rescope = $5::jsonb,
                  error = NULL, updated_at = now()
            WHERE id = $1 AND status IN ('queued', 'running')`,
          [
            id,
            JSON.stringify(done.result),
            JSON.stringify(done.rejected),
            JSON.stringify(done.research),
            done.rescope ? JSON.stringify(done.rescope) : null,
          ]
        );
        if (rowCount !== 1) {
          return false;
        }
        for (const option of done.options) {
          await tx.query(
            `INSERT INTO options (
               synthesis_id, position, is_pick, pick_reason, scope, price,
               original_price, launch_price, monthly_fee_introductory,
               monthly_fee_standard, pricing_config_version, carried_from
             ) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9, $10, $11, $12)`,
            [
              id,
              option.position,
              option.isPick,
              option.pickReason,
              JSON.stringify(option.scope),
              JSON.stringify(option.price),
              option.originalPrice,
              option.launchPrice,
              option.monthlyFeeIntroductory,
              option.monthlyFeeStandard,
              option.pricingConfigVersion,
              option.carriedFrom,
            ]
          );
        }
        return true;
      }),

    send: (id, email) =>
      withTransaction(pool, async (tx) => {
        const { rows } = await tx.query<SynthesisRow>(
          `SELECT * FROM syntheses
            WHERE id = $1 AND status = 'complete' AND notified_at IS NULL
              FOR UPDATE`,
          [id]
        );
        if (!rows[0]) {
          return false;
        }
        await email(toSynthesis(rows[0]));
        await tx.query(
          "UPDATE syntheses SET notified_at = now(), updated_at = now() WHERE id = $1",
          [id]
        );
        return true;
      }),

    listOptions: async (synthesisId) => {
      const { rows } = await pool.query<OptionRow>(
        "SELECT * FROM options WHERE synthesis_id = $1 ORDER BY position",
        [synthesisId]
      );
      return rows.map(toOption);
    },

    getOption: async (optionId) => {
      const { rows } = await pool.query<OptionRow>(
        "SELECT * FROM options WHERE id = $1",
        [optionId]
      );
      return rows[0] ? toOption(rows[0]) : null;
    },

    getChoice: async (interviewId) => {
      const { rows } = await pool.query<ChoiceRecord>(
        `SELECT c.id, c.interview_id AS "interviewId", c.option_id AS "optionId",
                coalesce(o.carried_from, o.id) AS "rootOptionId",
                c.status, c.chosen_at AS "chosenAt",
                c.paid_at AS "paidAt",
                c.deposit_reported_at AS "depositReportedAt",
                c.deposit_payer_phone AS "depositPayerPhone",
                c.deposit_reference_note AS "depositReferenceNote"
           FROM choices c JOIN options o ON o.id = c.option_id
          WHERE c.interview_id = $1`,
        [interviewId]
      );
      return rows[0] ?? null;
    },

    choose: async (interviewId, userId, optionId) => {
      // The option must belong to one of this interview's rounds.
      const { rowCount: belongs } = await pool.query(
        `SELECT 1 FROM options o JOIN syntheses s ON s.id = o.synthesis_id
          WHERE o.id = $1 AND s.interview_id = $2`,
        [optionId, interviewId]
      );
      if (belongs !== 1) {
        return "not_found";
      }
      const { rowCount } = await pool.query(
        `INSERT INTO choices (interview_id, user_id, option_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (interview_id) DO UPDATE
           SET option_id = EXCLUDED.option_id, user_id = EXCLUDED.user_id,
               chosen_at = now(), updated_at = now()
           WHERE choices.status = 'chosen'
             AND choices.deposit_reported_at IS NULL`,
        [interviewId, userId, optionId]
      );
      return rowCount === 1 ? "ok" : "locked";
    },

    reportDeposit: async (interviewId, input) => {
      const { rows } = await pool.query<{ paid_at: Date | null }>(
        "SELECT paid_at FROM choices WHERE interview_id = $1",
        [interviewId]
      );
      const existing = rows[0];
      if (!existing) {
        return "not_found";
      }
      if (existing.paid_at !== null) {
        return "already_paid";
      }
      const { rowCount } = await pool.query(
        `UPDATE choices
            SET deposit_reported_at = now(),
                deposit_payer_phone = $2,
                deposit_reference_note = $3,
                updated_at = now()
          WHERE interview_id = $1 AND paid_at IS NULL`,
        [interviewId, input.payerPhone, input.referenceNote]
      );
      return rowCount === 1 ? "ok" : "already_paid";
    },

    listFeedback: async (interviewId) => {
      const { rows } = await pool.query<FeedbackRow>(
        "SELECT * FROM synthesis_feedback WHERE interview_id = $1 ORDER BY after_round",
        [interviewId]
      );
      return rows.map(toFeedback);
    },

    insertFeedback: async (interviewId, afterRound, whatIsWrong) => {
      const { rows } = await pool.query<FeedbackRow>(
        `INSERT INTO synthesis_feedback (interview_id, after_round, what_is_wrong)
         VALUES ($1, $2, $3)
         ON CONFLICT (interview_id, after_round) DO NOTHING
         RETURNING *`,
        [interviewId, afterRound, whatIsWrong]
      );
      return rows[0] ? toFeedback(rows[0]) : null;
    },

    setFollowUp: async (feedbackId, followUp, usageId) => {
      await pool.query(
        `UPDATE synthesis_feedback SET follow_up = $2, follow_up_usage_id = $3
          WHERE id = $1 AND follow_up IS NULL`,
        [feedbackId, followUp, usageId]
      );
    },

    answerFeedback: (feedbackId, answer) =>
      withTransaction(pool, async (tx) => {
        const { rows } = await tx.query<FeedbackRow>(
          `UPDATE synthesis_feedback SET answer = $2, answered_at = now()
            WHERE id = $1 AND answer IS NULL AND follow_up IS NOT NULL
            RETURNING *`,
          [feedbackId, answer]
        );
        const feedback = rows[0];
        if (!feedback) {
          return null;
        }
        const inserted = await tx.query<SynthesisRow>(
          `INSERT INTO syntheses (interview_id, round) VALUES ($1, $2)
           RETURNING *`,
          [feedback.interview_id, feedback.after_round + 1]
        );
        const synthesis = toSynthesis(inserted.rows[0] as SynthesisRow);
        await enqueueJob(tx, SYNTHESIS_JOB, {
          interviewId: synthesis.interviewId,
          synthesisId: synthesis.id,
        });
        return synthesis;
      }),

    userEmail: async (userId) => {
      const { rows } = await pool.query<{ email: string }>(
        'SELECT email FROM "user" WHERE id = $1',
        [userId]
      );
      return rows[0]?.email ?? null;
    },
  };
};
