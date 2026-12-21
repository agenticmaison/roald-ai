import { randomBytes } from "node:crypto";
import type { Queryable } from "@repo/database";

// Invitation links. The token is one of Better Auth's own password-reset
// tokens (better-auth 1.7.29: "verification"."identifier" is
// "reset-password:<token>", "value" the user id) with a longer life, so
// auth.api.resetPassword checks it, uses it up and sets the password. Plain
// SQL, because the operator script runs outside Next.

export const INVITE_DAYS = 7;

const PREFIX = "reset-password:";

/**
 * An unexpired invitation token already issued for this user (with at least a
 * day left), or null. Lets automatic initial delivery retries send the exact
 * same link and HTML under a stable provider idempotency key.
 */
export const findActiveInviteToken = async (
  db: Queryable,
  userId: string
): Promise<string | null> => {
  const { rows } = await db.query<{ token: string }>(
    `SELECT split_part(v."identifier", ':', 2) AS token
       FROM "verification" v
       JOIN "user" u ON u."id" = v."value"
      WHERE v."value" = $1
        AND NOT u."emailVerified"
        AND v."identifier" LIKE '${PREFIX}%'
        AND v."expiresAt" > now() + interval '1 day'
      ORDER BY v."createdAt" DESC
      LIMIT 1`,
    [userId]
  );
  return rows[0]?.token ?? null;
};

/**
 * A new link token for the user, or null once they have set a password. Links
 * sent before it keep working until then, so an email that fails to send
 * doesn't cost them the one they have.
 */
export const createInviteToken = async (
  db: Queryable,
  userId: string
): Promise<string | null> => {
  const token = randomBytes(24).toString("base64url");
  // The row lock keeps this from crossing with closeInvites.
  const { rowCount } = await db.query(
    `INSERT INTO "verification" ("id", "identifier", "value", "expiresAt")
     SELECT gen_random_uuid()::text, $2, "id", now() + $3 * interval '1 day'
       FROM "user" WHERE "id" = $1 AND NOT "emailVerified" FOR UPDATE`,
    [userId, `${PREFIX}${token}`, INVITE_DAYS]
  );
  return rowCount === 1 ? token : null;
};

/**
 * Runs after a password is set through any emailed link. The link reached
 * their inbox, so the address is theirs; every other link stops working.
 * In this order: once the address is verified, no new link can be created.
 */
export const closeInvites = async (
  db: Queryable,
  userId: string
): Promise<void> => {
  await db.query('UPDATE "user" SET "emailVerified" = true WHERE "id" = $1', [
    userId,
  ]);
  await db.query(
    `DELETE FROM "verification"
      WHERE "value" = $1 AND "identifier" LIKE '${PREFIX}%'`,
    [userId]
  );
};

/**
 * Their account is there but the operator hasn't sent the invitation yet.
 * Someone who has accepted counts as invited, even if saving sent_at failed.
 */
export const isInviteUnsent = async (
  db: Queryable,
  userId: string
): Promise<boolean> => {
  const { rowCount } = await db.query(
    `SELECT 1 FROM invites i JOIN "user" u ON u."id" = i.user_id
      WHERE i.user_id = $1 AND i.sent_at IS NULL AND NOT u."emailVerified"`,
    [userId]
  );
  return rowCount === 1;
};

/** The email address a link is for, or null once it is used or expired. */
export const inviteEmail = async (
  db: Queryable,
  token: string
): Promise<string | null> => {
  const { rows } = await db.query<{ email: string }>(
    `SELECT u."email" FROM "verification" v JOIN "user" u ON u."id" = v."value"
      WHERE v."identifier" = $1 AND v."expiresAt" > now()`,
    [`${PREFIX}${token}`]
  );
  return rows[0]?.email ?? null;
};
