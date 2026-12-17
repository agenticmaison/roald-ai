// Settings that exist only for local development and tests. Each is refused
// when the server runs in production, so a stray value in a production env
// file stops the app instead of quietly sending calls somewhere else.

export const DEV_ONLY_ENV = [
  "OPENROUTER_BASE_URL",
  "WEBSITE_FETCH_DEV_ALLOW_HOSTS",
  "SEARCH_FAKE",
] as const;

type Env = Readonly<Record<string, string | undefined>>;

export const isProduction = (env: Env = process.env): boolean =>
  env.NODE_ENV === "production";

/** The dev-only settings that are set although this is production. */
export const devOnlyViolations = (env: Env = process.env): string[] =>
  isProduction(env)
    ? DEV_ONLY_ENV.filter((name) => (env[name] ?? "").trim() !== "")
    : [];

/** Throws if a dev-only setting is set in production. Call at startup. */
export const assertNoDevOnlyEnvInProduction = (
  env: Env = process.env
): void => {
  const set = devOnlyViolations(env);
  if (set.length > 0) {
    throw new Error(
      `${set.join(", ")} must not be set in production. They exist for local development and tests only.`
    );
  }
};

/**
 * The base URL for model calls: OPENROUTER_BASE_URL outside production,
 * otherwise undefined (the client's default, OpenRouter itself). Throws in
 * production when it is set.
 */
export const devBaseUrl = (env: Env = process.env): string | undefined => {
  const value = env.OPENROUTER_BASE_URL?.trim();
  if (!value) {
    return;
  }
  assertNoDevOnlyEnvInProduction(env);
  return value;
};
