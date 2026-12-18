import "server-only";
import { query } from "@repo/database";

/**
 * Whether an operator has approved this account (account_approvals). Read
 * from the database every time, so undoing an approval takes effect at once.
 * No row means pending.
 */
export const isApproved = async (userId: string): Promise<boolean> => {
  const rows = await query(
    "SELECT 1 FROM account_approvals WHERE user_id = $1",
    [userId]
  );
  return rows.length > 0;
};
