import type { Queryable } from "@repo/database";

/** One row of model_usage (migration 0002). */
export interface UsageRow {
  completionTokens: number | null;
  costUsd: number | null;
  /** An error code such as `http_429` or `timeout`; never prompt or reply text. */
  error: string | null;
  latencyMs: number;
  ok: boolean;
  promptTokens: number | null;
  purpose: string;
  requestedModel: string;
  servedModel: string | null;
  servedProvider: string | null;
  subjectId: string | null;
  subjectType: string | null;
}

export const insertUsage = async (
  db: Queryable,
  row: UsageRow
): Promise<void> => {
  await db.query(
    `INSERT INTO model_usage (
       purpose, requested_model, served_model, served_provider,
       prompt_tokens, completion_tokens, cost_usd, latency_ms,
       ok, error, subject_type, subject_id
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      row.purpose,
      row.requestedModel,
      row.servedModel,
      row.servedProvider,
      row.promptTokens,
      row.completionTokens,
      row.costUsd,
      row.latencyMs,
      row.ok,
      row.error,
      row.subjectType,
      row.subjectId,
    ]
  );
};
