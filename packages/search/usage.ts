import type { Queryable } from "@repo/database";
import type { SearchUsageRow } from "./types";

/** Inserts one search_usage row (migration 0042). */
export const insertSearchUsage = async (
  db: Queryable,
  row: SearchUsageRow
): Promise<void> => {
  await db.query(
    `INSERT INTO search_usage (
       provider, purpose, results_count, cost_usd, ok, error, latency_ms,
       subject_type, subject_id
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      row.provider,
      row.purpose,
      row.resultsCount,
      row.costUsd,
      row.ok,
      row.error,
      row.latencyMs,
      row.subjectType,
      row.subjectId,
    ]
  );
};
