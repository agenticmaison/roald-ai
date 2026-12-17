import { describe, expect, it } from "vitest";
import { checks, sampleScope } from "./fixtures.ts";
import { formatHkd } from "./format.ts";
import {
  STRICT_KEYWORDS,
  scopeResponseFormat,
  synthesisResponseFormat,
} from "./json-schema.ts";
import { customerView, scopeSchema, synthesisSchema } from "./schema.ts";

type Node = Record<string, unknown>;

/** Lists breaches of the OpenAI-style strict-mode rules, on every node. */
const strictViolations = (node: unknown, path = "$"): string[] => {
  if (Array.isArray(node)) {
    return node.flatMap((child, i) => strictViolations(child, `${path}[${i}]`));
  }
  if (node === null || typeof node !== "object") {
    return [];
  }
  const schema = node as Node;
  const found: string[] = [];
  for (const key of Object.keys(schema)) {
    if (!STRICT_KEYWORDS.has(key)) {
      found.push(`${path}: unsupported keyword ${key}`);
    }
  }
  const types = ([] as unknown[]).concat(schema.type);
  if (types.includes("object")) {
    if (schema.additionalProperties !== false) {
      found.push(`${path}: additionalProperties is not false`);
    }
    const required = [...((schema.required as string[]) ?? [])].sort();
    const keys = Object.keys((schema.properties as Node) ?? {}).sort();
    if (JSON.stringify(required) !== JSON.stringify(keys)) {
      found.push(`${path}: not every property is required`);
    }
  }
  if (types.includes("array") && schema.items === undefined) {
    found.push(`${path}: array without items`);
  }
  for (const [name, child] of Object.entries(
    (schema.properties as Node) ?? {}
  )) {
    found.push(...strictViolations(child, `${path}.${name}`));
  }
  found.push(...strictViolations(schema.items, `${path}[]`));
  found.push(...strictViolations(schema.anyOf, `${path}|`));
  return found;
};

describe("JSON Schema export", () => {
  it("is strict-mode friendly for one option", () => {
    const { schema } = scopeResponseFormat.json_schema;
    expect(schema.type).toBe("object");
    expect(strictViolations(schema)).toEqual([]);
  });

  it("is strict-mode friendly for the synthesis result", () => {
    expect(
      strictViolations(synthesisResponseFormat.json_schema.schema)
    ).toEqual([]);
  });

  it("catches a non-strict schema", () => {
    expect(
      strictViolations({
        type: "object",
        properties: { a: { type: "string", minLength: 2 } },
        required: [],
      })
    ).toHaveLength(3);
  });

  it("moves dropped constraints into descriptions", () => {
    const props = scopeResponseFormat.json_schema.schema.properties as Record<
      string,
      Node
    >;
    expect(props.checks?.description).toContain("5 or more items");
    expect(props.checks?.description).toContain("10 items at most");
  });
});

describe("scopeSchema", () => {
  it("accepts a valid scope", () => {
    expect(scopeSchema.parse(sampleScope)).toEqual(sampleScope);
  });

  it("rejects fewer than 5 or more than 10 checks", () => {
    expect(
      scopeSchema.safeParse({ ...sampleScope, checks: checks(4) }).success
    ).toBe(false);
    expect(
      scopeSchema.safeParse({ ...sampleScope, checks: checks(10) }).success
    ).toBe(true);
    expect(
      scopeSchema.safeParse({ ...sampleScope, checks: checks(11) }).success
    ).toBe(false);
  });

  it("rejects unknown channels and scores outside 1 to 5", () => {
    const badChannel = {
      ...sampleScope,
      pricingInputs: { ...sampleScope.pricingInputs, channels: ["sms"] },
    };
    expect(scopeSchema.safeParse(badChannel).success).toBe(false);
    const badScore = structuredClone(sampleScope) as unknown as {
      review: { scores: { impact: { score: number } } };
    };
    badScore.review.scores.impact.score = 6;
    expect(scopeSchema.safeParse(badScore).success).toBe(false);
  });

  it("keeps reviewer-only fields out of the customer view", () => {
    const view = customerView(sampleScope);
    expect(view).not.toHaveProperty("review");
    expect(JSON.stringify(view)).not.toContain("Saves the clerk");
  });
});

describe("synthesisSchema", () => {
  const synthesis = {
    options: [sampleScope, sampleScope, sampleScope],
    pick: { option: 2, reason: "Fastest payback." },
    rejectedCandidates: [
      { name: "Chatbot", reason: "No clear number it moves." },
    ],
  };

  it("needs exactly three options", () => {
    expect(synthesisSchema.safeParse(synthesis).success).toBe(true);
    expect(
      synthesisSchema.safeParse({ ...synthesis, options: [sampleScope] })
        .success
    ).toBe(false);
    expect(
      synthesisSchema.safeParse({
        ...synthesis,
        pick: { option: 4, reason: "x" },
      }).success
    ).toBe(false);
  });
});

describe("formatHkd", () => {
  it("formats whole HK dollars in both locales", () => {
    expect(formatHkd(28_000, "en")).toBe("HK$28,000");
    expect(formatHkd(28_000, "zh-Hant")).toBe("HK$28,000");
    expect(formatHkd(5600.4, "en")).toBe("HK$5,600");
    expect(formatHkd(0, "zh-Hant")).toBe("HK$0");
    expect(formatHkd(-1000, "en")).toBe("-HK$1,000");
  });
});
