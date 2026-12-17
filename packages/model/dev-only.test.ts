import { describe, expect, it } from "vitest";
import {
  assertNoDevOnlyEnvInProduction,
  devBaseUrl,
  devOnlyViolations,
} from "./dev-only";

const REFUSED = /must not be set in production/;
const local = "http://127.0.0.1:4010/api/v1";

describe("dev-only settings", () => {
  it("uses OPENROUTER_BASE_URL outside production", () => {
    expect(
      devBaseUrl({ NODE_ENV: "development", OPENROUTER_BASE_URL: local })
    ).toBe(local);
    expect(devBaseUrl({ NODE_ENV: "test", OPENROUTER_BASE_URL: local })).toBe(
      local
    );
  });

  it("falls back to OpenRouter when unset", () => {
    expect(devBaseUrl({ NODE_ENV: "production" })).toBeUndefined();
    expect(devBaseUrl({ NODE_ENV: "development" })).toBeUndefined();
  });

  it("refuses OPENROUTER_BASE_URL in production", () => {
    expect(() =>
      devBaseUrl({ NODE_ENV: "production", OPENROUTER_BASE_URL: local })
    ).toThrow(REFUSED);
  });

  it("refuses the website fetch allowlist in production", () => {
    const env = {
      NODE_ENV: "production",
      WEBSITE_FETCH_DEV_ALLOW_HOSTS: "acme.localhost",
    };
    expect(devOnlyViolations(env)).toEqual(["WEBSITE_FETCH_DEV_ALLOW_HOSTS"]);
    expect(() => assertNoDevOnlyEnvInProduction(env)).toThrow();
    expect(() =>
      assertNoDevOnlyEnvInProduction({
        NODE_ENV: "development",
        WEBSITE_FETCH_DEV_ALLOW_HOSTS: "acme.localhost",
      })
    ).not.toThrow();
  });
});
