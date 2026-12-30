import { createHash } from "node:crypto";
import type { Pool } from "pg";

export type AttemptKind = "access_code" | "email_number" | "email_number_ip";

/** How many tries each kind allows in an hour, per subject. */
export const ATTEMPTS_PER_HOUR: Record<AttemptKind, number> = {
  access_code: 10,
  email_number: 5,
  email_number_ip: 30,
};

/**
 * Counts one try. False when this subject has used up its tries for the hour.
 * The subject (a user id, an email address, an IP address) is stored hashed.
 */
export const takeAttempt = async (
  db: Pool,
  kind: AttemptKind,
  subject: string
): Promise<boolean> => {
  const hash = createHash("sha256").update(subject).digest("hex");
  await db.query(
    "DELETE FROM attempts WHERE created_at < now() - interval '1 day'"
  );
  // Insert first, then count, so that tries made at the same moment see each
  // other. For the same reason, don't call this inside a transaction.
  const inserted = await db.query<{ id: string }>(
    "INSERT INTO attempts (kind, subject) VALUES ($1, $2) RETURNING id",
    [kind, hash]
  );
  const { rows } = await db.query<{ tries: number }>(
    `SELECT count(*)::int AS tries FROM attempts
      WHERE kind = $1 AND subject = $2
        AND created_at > now() - interval '1 hour'`,
    [kind, hash]
  );
  if ((rows[0]?.tries ?? 0) <= ATTEMPTS_PER_HOUR[kind]) {
    return true;
  }
  // A refused try doesn't count, or trying again would never work.
  await db.query("DELETE FROM attempts WHERE id = $1", [inserted.rows[0]?.id]);
  return false;
};
