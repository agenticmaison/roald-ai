// Edge-safe: only reads whether a session cookie is present. It never checks
// the session; pages and route handlers do that against the database.
export { getSessionCookie } from "better-auth/cookies";
