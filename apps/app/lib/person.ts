import type { Person } from "@repo/ops/people";

// How the operator pages write someone's details. English only.

const ROLES: Record<string, string> = {
  owner: "owner",
  department_head: "department head",
};

/** What someone is called: their business, or until we know it, themselves. */
export const titleOf = (
  person: Pick<Person, "businessName" | "contactName" | "email">
): string => person.businessName ?? person.contactName ?? person.email;

/** "Kelvin Reid, owner" */
export const contactOf = (
  person: Pick<Person, "contactName" | "role" | "roleOther">
): string | null => {
  const role = person.role ? (ROLES[person.role] ?? person.roleOther) : null;
  return [person.contactName, role].filter(Boolean).join(", ") || null;
};

const WWW = /^www\./;

/** An address without its https:// and path, or as it was typed. */
export const siteOf = (website: string): string => {
  try {
    return new URL(website).host.replace(WWW, "");
  } catch {
    return website;
  }
};
