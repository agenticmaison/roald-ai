import { createInviteToken, INVITE_DAYS } from "@repo/auth/invites.ts";
import { loadDatabaseUrl } from "@repo/database/scripts/env.ts";
import { Client } from "pg";

// There is no public sign-up, so the first operator gets in with this:
// creates the account and prints a link to set its password. Run it again for
// a new link. An account that already has a password is left alone. List the
// address in OPERATOR_EMAILS too.

const email = process.argv[2]?.trim().toLowerCase();
if (!email?.includes("@")) {
  console.error("Usage: pnpm operator:invite you@example.com");
  process.exit(1);
}

const client = new Client({ connectionString: loadDatabaseUrl() });
await client.connect();
try {
  await client.query(
    `INSERT INTO "user" ("id", "name", "email", "emailVerified")
     VALUES (gen_random_uuid()::text, '', $1, false)
     ON CONFLICT ("email") DO NOTHING`,
    [email]
  );
  const { rows } = await client.query<{ id: string }>(
    'SELECT "id" FROM "user" WHERE "email" = $1',
    [email]
  );
  const token = await createInviteToken(client, rows[0]?.id as string);
  if (!token) {
    throw new Error(
      "This account already has a password. Use “Forgot your password?” on the sign-in page."
    );
  }
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  console.log(
    `Open within ${INVITE_DAYS} days to set the password:\n${new URL(`/invite?token=${token}`, appUrl)}`
  );
} finally {
  await client.end();
}
