import type { Queryable } from "@repo/database";

/**
 * Runs after a password is set through an emailed link or number. It reached
 * their inbox, so the address is theirs. Every link sent before it stops
 * working (better-auth 1.7.29: "verification"."identifier" is
 * "reset-password:<token>", "value" the user id).
 */
export const closeLinks = async (
  db: Queryable,
  userId: string
): Promise<void> => {
  await db.query('UPDATE "user" SET "emailVerified" = true WHERE "id" = $1', [
    userId,
  ]);
  await db.query(
    `DELETE FROM "verification"
      WHERE "value" = $1 AND "identifier" LIKE 'reset-password:%'`,
    [userId]
  );
};
