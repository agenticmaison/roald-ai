import { handlers } from "@repo/auth/server";

// Better Auth's own endpoints (the links in emails land here). Each endpoint
// checks the session itself against the database; nothing here is cached.
export const dynamic = "force-dynamic";

export const { GET, POST } = handlers;
