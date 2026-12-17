import { ModelConfigError } from "./errors";

// The one record of models, versions and provider policy (engineering
// conventions: models). Sean picks each model: the slug, the providers
// allowed to serve it and its fallback prices come from env vars, so no
// code change is needed to switch. Nothing here names a real model.

export const PURPOSES = [
  "website_read",
  "interview",
  "interview_record",
  "synthesis",
  "research",
  "review_objections",
] as const;

export type Purpose = (typeof PURPOSES)[number];

/**
 * Makers whose terms do not permit users in Hong Kong. A slug that starts
 * with one of these prefixes is refused at startup and again on every call.
 */
export const BLOCKED_MAKERS = [
  { prefix: "openai/", maker: "OpenAI" },
  { prefix: "anthropic/", maker: "Anthropic" },
  { prefix: "google/", maker: "Google" },
] as const;

export const blockedMaker = (
  slug: string
): (typeof BLOCKED_MAKERS)[number] | undefined => {
  const lower = slug.trim().toLowerCase();
  return BLOCKED_MAKERS.find((blocked) => lower.startsWith(blocked.prefix));
};

export const blockedMakerMessage = (slug: string, maker: string): string =>
  `"${slug}" is made by ${maker}, which does not permit users in Hong Kong, so Roald cannot use it. Choose a model from another maker.`;

/** `maker/model`, optionally with an OpenRouter `:variant`. */
export const MODEL_SLUG =
  /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*(:[a-z0-9-]+)?$/i;

/** USD per million tokens: `input,output`, e.g. `0.30,1.20`. */
export const PRICE = /^\d+(\.\d+)?,\d+(\.\d+)?$/;

/**
 * How much a reasoning model may think before it answers, sent as
 * OpenRouter's `reasoning` parameter. "none" turns reasoning off. Unset sends
 * nothing, which leaves the model's default: a reasoning model may then spend
 * the whole output budget (`max_tokens`) on reasoning and return no answer.
 * Only set it for a model that supports reasoning.
 */
export const REASONING_EFFORTS = [
  "none",
  "minimal",
  "low",
  "medium",
  "high",
] as const;

export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

/** OpenRouter's `reasoning` request object. The reasoning text is never used, so it is excluded from replies. */
export type ReasoningRequest =
  | { enabled: false }
  | { effort: Exclude<ReasoningEffort, "none">; exclude: true };

const isReasoningEffort = (value: string): value is ReasoningEffort =>
  (REASONING_EFFORTS as readonly string[]).includes(value);

export const reasoningRequest = (effort: ReasoningEffort): ReasoningRequest =>
  effort === "none" ? { enabled: false } : { effort, exclude: true };

/** What to do when a reply was served by a model or provider the policy does not allow. */
export type MismatchAction = "throw" | "flag";

interface PurposeSettings {
  /** Env var names for this purpose. */
  env: { model: string; providers: string; price: string; reasoning: string };
  /** Upper bound on output tokens. */
  maxTokens: number;
  onMismatch: MismatchAction;
  /**
   * Ask OpenRouter to route only to providers that support every parameter
   * sent (needed for structured output).
   */
  requireParameters: boolean;
  temperature: number;
  /** Whole-call timeout, streaming included. */
  timeoutMs: number;
}

const envNames = (name: string) => ({
  model: `MODEL_${name}`,
  providers: `MODEL_${name}_PROVIDERS`,
  price: `MODEL_${name}_PRICE`,
  reasoning: `MODEL_${name}_REASONING`,
});

export const POLICY: Record<Purpose, PurposeSettings> = {
  // Background job: reads the user's business website before the interview.
  website_read: {
    env: envNames("WEBSITE_READ"),
    maxTokens: 4000,
    temperature: 0.2,
    timeoutMs: 120_000,
    onMismatch: "throw",
    requireParameters: true,
  },
  // Streamed interview replies the user reads.
  interview: {
    env: envNames("INTERVIEW"),
    maxTokens: 1200,
    temperature: 0.7,
    timeoutMs: 90_000,
    onMismatch: "throw",
    requireParameters: false,
  },
  // Structured notes taken from the interview as it goes.
  interview_record: {
    env: envNames("INTERVIEW_RECORD"),
    // The whole record is rewritten each turn; a long interview needs room.
    maxTokens: 8000,
    temperature: 0.1,
    timeoutMs: 120_000,
    onMismatch: "throw",
    requireParameters: true,
  },
  // Background job: turns the interview into three priced build options.
  synthesis: {
    env: envNames("SYNTHESIS"),
    // The scopes step writes all three scopes in one reply, and a reasoning
    // model's thinking counts against this too: 8000 ran out mid-JSON.
    maxTokens: 16_000,
    temperature: 0.3,
    timeoutMs: 240_000,
    onMismatch: "throw",
    requireParameters: true,
  },
  research: {
    env: envNames("RESEARCH"),
    maxTokens: 4000,
    temperature: 0.2,
    timeoutMs: 120_000,
    onMismatch: "throw",
    requireParameters: false,
  },
  // Background job: the second-opinion pass at review.
  review_objections: {
    env: envNames("REVIEW_OBJECTIONS"),
    maxTokens: 4000,
    temperature: 0.3,
    timeoutMs: 180_000,
    onMismatch: "throw",
    requireParameters: true,
  },
};

/** OpenRouter's `provider` request object. */
export interface ProviderRouting {
  allow_fallbacks: false;
  /** Providers may not store or train on prompts. */
  data_collection: "deny";
  only?: string[];
  order?: string[];
  require_parameters: boolean;
}

export interface ResolvedPolicy {
  maxTokens: number;
  model: string;
  onMismatch: MismatchAction;
  /** USD per million tokens, used when OpenRouter does not return a cost. */
  price: { input: number; output: number } | null;
  provider: ProviderRouting;
  purpose: Purpose;
  /** Null when unset: no `reasoning` parameter is sent. */
  reasoning: ReasoningRequest | null;
  temperature: number;
  timeoutMs: number;
}

export type ModelEnv = Readonly<Record<string, string | undefined>>;

const splitList = (value: string | undefined): string[] =>
  (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

/** Throws if `slug` is malformed or made by a blocked maker. */
export const assertAllowedSlug = (slug: string, envName: string): void => {
  const blocked = blockedMaker(slug);
  if (blocked) {
    throw new ModelConfigError(
      `${envName}: ${blockedMakerMessage(slug, blocked.maker)}`,
      "blocked_maker"
    );
  }
  if (!MODEL_SLUG.test(slug)) {
    throw new ModelConfigError(
      `${envName} must be an OpenRouter model slug like "maker/model".`
    );
  }
};

/** The full policy for one purpose, read from `env`. Throws if it is not usable. */
export const resolvePolicy = (
  purpose: Purpose,
  env: ModelEnv
): ResolvedPolicy => {
  const settings = POLICY[purpose];
  const model = env[settings.env.model]?.trim();
  if (!model) {
    throw new ModelConfigError(
      `No model is set for "${purpose}". Set ${settings.env.model} to an OpenRouter model slug.`
    );
  }
  assertAllowedSlug(model, settings.env.model);

  const providers = splitList(env[settings.env.providers]);
  const rawPrice = env[settings.env.price]?.trim();
  let price: ResolvedPolicy["price"] = null;
  if (rawPrice) {
    if (!PRICE.test(rawPrice)) {
      throw new ModelConfigError(
        `${settings.env.price} must be "input,output" in USD per million tokens.`
      );
    }
    const [input, output] = rawPrice.split(",").map(Number) as [number, number];
    price = { input, output };
  }

  const rawReasoning = env[settings.env.reasoning]?.trim().toLowerCase();
  let reasoning: ReasoningRequest | null = null;
  if (rawReasoning) {
    if (!isReasoningEffort(rawReasoning)) {
      throw new ModelConfigError(
        `${settings.env.reasoning} must be one of ${REASONING_EFFORTS.join(", ")}.`
      );
    }
    reasoning = reasoningRequest(rawReasoning);
  }

  return {
    purpose,
    model,
    maxTokens: settings.maxTokens,
    temperature: settings.temperature,
    timeoutMs: settings.timeoutMs,
    onMismatch: settings.onMismatch,
    price,
    reasoning,
    provider: {
      allow_fallbacks: false,
      data_collection: "deny",
      require_parameters: settings.requireParameters,
      ...(providers.length > 0 ? { only: providers, order: providers } : {}),
    },
  };
};

/** Every purpose's resolved policy that has a model set. Throws on a bad one. */
export const assertPolicy = (env: ModelEnv): ResolvedPolicy[] =>
  PURPOSES.filter((purpose) => env[POLICY[purpose].env.model]?.trim()).map(
    (purpose) => resolvePolicy(purpose, env)
  );

const normalizeProvider = (name: string): string =>
  name.toLowerCase().replace(/[^a-z0-9]/g, "");

const baseSlug = (slug: string): string =>
  slug.toLowerCase().split(":")[0] as string;

/**
 * Compares what served a reply with the policy. Returns null when it is
 * allowed, or the reason it is not. The model must match the configured slug
 * exactly (ignoring an OpenRouter `:variant`); when the policy names
 * providers, the serving provider must be one of them.
 */
export const servedMismatch = (
  policy: ResolvedPolicy,
  servedModel: string | null,
  servedProvider: string | null
): string | null => {
  if (!servedModel) {
    return "no_served_model";
  }
  if (blockedMaker(servedModel)) {
    return "blocked_maker";
  }
  if (baseSlug(servedModel) !== baseSlug(policy.model)) {
    return "model";
  }
  const allowed = policy.provider.only;
  if (
    allowed &&
    servedProvider &&
    !allowed.some(
      (p) => normalizeProvider(p) === normalizeProvider(servedProvider)
    )
  ) {
    return "provider";
  }
  return null;
};

/** Cost in USD from token counts and the policy's fallback prices. */
export const priceCost = (
  policy: ResolvedPolicy,
  promptTokens: number | null,
  completionTokens: number | null
): number | null => {
  if (!policy.price || promptTokens === null || completionTokens === null) {
    return null;
  }
  return (
    (promptTokens * policy.price.input +
      completionTokens * policy.price.output) /
    1_000_000
  );
};
