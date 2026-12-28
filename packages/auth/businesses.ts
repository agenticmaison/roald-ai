import "server-only";
import { query } from "@repo/database";
import type { Role, StaffCount } from "./schema";

export interface Business {
  createdAt: Date;
  description: string | null;
  id: string;
  name: string;
  ownerUserId: string;
  /** Null until known: the operator may leave it blank when inviting. */
  role: Role | null;
  roleOther: string | null;
  staffCount: StaffCount | null;
  /** Null when they have none: `description` says what they do instead. */
  website: string | null;
  websiteHost: string | null;
}

const COLUMNS = `id, owner_user_id AS "ownerUserId", name, website, description,
  website_host AS "websiteHost", staff_count AS "staffCount", role,
  role_other AS "roleOther", created_at AS "createdAt"`;

/** The user's business (one per invitation), or null. */
export const getBusinessForOwner = async (
  ownerUserId: string
): Promise<Business | null> => {
  const [row] = await query<Business>(
    `SELECT ${COLUMNS} FROM businesses
     WHERE owner_user_id = $1 ORDER BY created_at LIMIT 1`,
    [ownerUserId]
  );
  return row ?? null;
};
