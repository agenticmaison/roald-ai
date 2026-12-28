import { afterEach, describe, expect, it, vi } from "vitest";
import { keys } from "./keys";
import {
  assertPolicy,
  POLICY,
  PURPOSES,
  priceCost,
  resolvePolicy,
  servedMismatch,
} from "./policy";
import { TEST_MODEL, testEnv } from "./test-helpers";

describe("policy record", () => {
  it("covers every purpose with its own env vars", () => {
    expect(Object.keys(POLICY).sort()).toEqual([...PURPOSES].sort());
    const names = PURPOSES.map((purpose) => POLICY[purpose].env.model);
    expect(new Set(names).size).toBe(PURPOSES.length);
  });

  it("names no real model", () => {
    expect(JSON.stringify(POLICY)).not.toContain("/");
  });

  it("resolves a purpose with no fallbacks and no data collection", () => {
    const policy = resolvePolicy("synthesis", testEnv());
    expect(policy).toMatchObject({
      model: TEST_MODEL,
      price: { input: 1, output: 2 },
      provider: {
        allow_fallbacks: false,
        data_collection: "deny",
        only: ["TestCloud"],
        require_parameters: true,
      },
    });
    expect(resolvePolicy("interview", testEnv()).provider.only).toBeUndefined();
  });

  it("rejects an unset model, a malformed slug and a bad price", () => {
    expect(() =>
      resolvePolicy("synthesis", testEnv({ MODEL_SYNTHESIS: "" }))
    ).toThrow("MODEL_SYNTHESIS");
    expect(() =>
      resolvePolicy("interview", testEnv({ MODEL_INTERVIEW: "nope" }))
    ).toThrow("maker/model");
    expect(() =>
      resolvePolicy("synthesis", testEnv({ MODEL_SYNTHESIS_PRICE: "cheap" }))
    ).toThrow("USD per million");
  });

  it("sends reasoning only when set, and refuses an unknown effort", () => {
    expect(resolvePolicy("synthesis", testEnv()).reasoning).toBeNull();
    expect(
      resolvePolicy("synthesis", testEnv({ MODEL_SYNTHESIS_REASONING: "none" }))
        .reasoning
    ).toEqual({ enabled: false });
    expect(
      resolvePolicy("interview", testEnv({ MODEL_INTERVIEW_REASONING: "Low" }))
        .reasoning
    ).toEqual({ effort: "low", exclude: true });
    expect(() =>
      resolvePolicy("synthesis", testEnv({ MODEL_SYNTHESIS_REASONING: "lots" }))
    ).toThrow("MODEL_SYNTHESIS_REASONING must be one of");
  });

  it("leaves interview uncapped while keeping output caps on other purposes", () => {
    expect(resolvePolicy("interview", testEnv()).maxTokens).toBeUndefined();
    expect(resolvePolicy("synthesis", testEnv()).maxTokens).toBe(16_000);
  });

  it("allows OpenRouter slugs from any maker, including Anthropic, Google and OpenAI", () => {
    for (const slug of [
      "google/gemini-helium",
      "anthropic/claude-sonnet-5.5",
      "openai/gpt-5",
    ]) {
      const env = testEnv({ MODEL_INTERVIEW: slug });
      expect(resolvePolicy("interview", env).model).toBe(slug);
      expect(assertPolicy(env).some((p) => p.model === slug)).toBe(true);
    }
  });

  it("matches the served model exactly, ignoring an OpenRouter variant", () => {
    const policy = resolvePolicy(
      "synthesis",
      testEnv({ MODEL_SYNTHESIS: `${TEST_MODEL}:nitro` })
    );
    expect(servedMismatch(policy, TEST_MODEL, "TestCloud")).toBeNull();
    expect(servedMismatch(policy, `${TEST_MODEL}-v2`, "TestCloud")).toBe(
      "model"
    );
    expect(servedMismatch(policy, null, null)).toBe("no_served_model");
    expect(servedMismatch(policy, "openai/x", "TestCloud")).toBe("model");
    expect(servedMismatch(policy, TEST_MODEL, "Other")).toBe("provider");
    expect(servedMismatch(policy, TEST_MODEL, null)).toBeNull();
  });

  it("prices tokens only when prices and counts are known", () => {
    const policy = resolvePolicy("synthesis", testEnv());
    expect(priceCost(policy, 2_000_000, 1_000_000)).toBe(4);
    expect(priceCost(policy, null, 1)).toBeNull();
    expect(priceCost(resolvePolicy("interview", testEnv()), 1, 1)).toBeNull();
  });
});

describe("keys (startup check)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("accepts Google and Anthropic slugs at startup", () => {
    vi.stubEnv("SKIP_ENV_VALIDATION", "false");
    vi.stubEnv("OPENROUTER_API_KEY", "sk-or-test");
    vi.stubEnv("MODEL_INTERVIEW", "google/gemini-helium");
    vi.stubEnv("MODEL_SYNTHESIS", "anthropic/claude-sonnet-5.5");
    const env = keys();
    expect(env.MODEL_INTERVIEW).toBe("google/gemini-helium");
    expect(env.MODEL_SYNTHESIS).toBe("anthropic/claude-sonnet-5.5");
  });

  it("stops startup without an OpenRouter key", () => {
    vi.stubEnv("SKIP_ENV_VALIDATION", "false");
    vi.stubEnv("OPENROUTER_API_KEY", "");
    const errors = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    expect(() => keys()).toThrow();
    errors.mockRestore();
  });

  it("accepts allowed slugs and reads every purpose's vars", () => {
    vi.stubEnv("SKIP_ENV_VALIDATION", "false");
    vi.stubEnv("OPENROUTER_API_KEY", "sk-or-test");
    for (const purpose of PURPOSES) {
      vi.stubEnv(POLICY[purpose].env.model, TEST_MODEL);
      vi.stubEnv(POLICY[purpose].env.providers, "TestCloud");
      vi.stubEnv(POLICY[purpose].env.price, "0.5,1.5");
    }
    const env = keys();
    expect(assertPolicy(env)).toHaveLength(PURPOSES.length);
  });
});
