import "server-only";
import { type Queryable, query } from "@repo/database";
import type { Locale } from "@repo/internationalization";
import type { Role, StaffCount } from "./sign-up-schema";

export interface Business {
  createdAt: Date;
  id: string;
  name: string;
  ownerUserId: string;
  role: Role;
  roleOther: string | null;
  staffCount: StaffCount;
  website: string;
  websiteHost: string;
}

export interface NewBusiness {
  /** The language the user signed up in. */
  locale: Locale;
  name: string;
  ownerUserId: string;
  role: Role;
  roleOther?: string;
  staffCount: StaffCount;
  website: string;
  websiteHost: string;
}

const COLUMNS = `id, owner_user_id AS "ownerUserId", name, website,
  website_host AS "websiteHost", staff_count AS "staffCount", role,
  role_other AS "roleOther", created_at AS "createdAt"`;

export const createBusiness = async (
  business: NewBusiness,
  db?: Queryable
): Promise<Business> => {
  const [row] = await query<Business>(
    `INSERT INTO businesses
       (owner_user_id, name, website, website_host, staff_count, role, role_other, locale)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING ${COLUMNS}`,
    [
      business.ownerUserId,
      business.name,
      business.website,
      business.websiteHost,
      business.staffCount,
      business.role,
      business.roleOther ?? null,
      business.locale,
    ],
    db
  );
  return row as Business;
};

/** The user's business (one per user at sign-up), or null. */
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
