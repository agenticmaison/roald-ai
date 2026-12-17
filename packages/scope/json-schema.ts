import { z } from "zod";
import { scopeSchema, synthesisSchema } from "./schema.ts";

/**
 * JSON Schema for OpenRouter `response_format: { type: "json_schema", strict: true }`.
 *
 * Strict structured outputs accept only a small set of keywords, and providers
 * differ on the rest (lengths, bounds, patterns, formats). We keep the
 * portable subset below, move each dropped constraint into the description so
 * the model still sees it, and validate the reply with the zod schema.
 */
export const STRICT_KEYWORDS = new Set([
  "type",
  "properties",
  "required",
  "additionalProperties",
  "items",
  "enum",
  "const",
  "anyOf",
  "description",
]);

interface JsonSchema {
  [key: string]: unknown;
}

const CONSTRAINT_LABELS: Record<string, string> = {
  minItems: "{} or more items",
  maxItems: "{} items at most",
  minLength: "{} or more characters",
  maxLength: "{} characters at most",
  minimum: "minimum {}",
  maximum: "maximum {}",
  format: "format {}",
};

const MAX_SAFE_HINT = 1_000_000;

const describeDropped = (node: JsonSchema): string[] => {
  const notes: string[] = [];
  for (const [key, label] of Object.entries(CONSTRAINT_LABELS)) {
    const value = node[key];
    if (value === undefined) {
      continue;
    }
    // zod adds safe-integer bounds to every int; they say nothing useful.
    if (typeof value === "number" && Math.abs(value) > MAX_SAFE_HINT) {
      continue;
    }
    // A minimum length of 1 on a string just means "not empty".
    if (key === "minLength" && value === 1) {
      continue;
    }
    notes.push(label.replace("{}", String(value)));
  }
  return notes;
};

const strictify = (input: unknown): unknown => {
  if (Array.isArray(input)) {
    return input.map(strictify);
  }
  if (input === null || typeof input !== "object") {
    return input;
  }
  const node = input as JsonSchema;
  const out: JsonSchema = {};
  for (const [key, value] of Object.entries(node)) {
    if (!STRICT_KEYWORDS.has(key)) {
      continue;
    }
    if (key === "properties") {
      out.properties = Object.fromEntries(
        Object.entries(value as JsonSchema).map(([name, child]) => [
          name,
          strictify(child),
        ])
      );
    } else if (key === "description" || key === "enum" || key === "const") {
      out[key] = value;
    } else {
      out[key] = strictify(value);
    }
  }
  if (node.type === "object") {
    out.additionalProperties = false;
    out.required = Object.keys((node.properties as JsonSchema) ?? {});
  }
  const notes = describeDropped(node);
  if (notes.length > 0) {
    const base =
      typeof out.description === "string" ? `${out.description} ` : "";
    out.description = `${base}(${notes.join(", ")})`;
  }
  return out;
};

export const toStrictJsonSchema = (schema: z.ZodType): JsonSchema =>
  strictify(
    z.toJSONSchema(schema, { target: "draft-7", io: "output" })
  ) as JsonSchema;

/** `response_format` for one option. */
export const scopeResponseFormat = {
  type: "json_schema",
  json_schema: {
    name: "scope",
    strict: true,
    schema: toStrictJsonSchema(scopeSchema),
  },
} as const;

/** `response_format` for the full synthesis result. */
export const synthesisResponseFormat = {
  type: "json_schema",
  json_schema: {
    name: "synthesis",
    strict: true,
    schema: toStrictJsonSchema(synthesisSchema),
  },
} as const;
