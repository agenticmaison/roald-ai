import { vi } from "vitest";
import { createModelClient, type ModelClientDeps } from "./client";
import type { ModelEnv } from "./policy";
import type { UsageRow } from "./usage";

// Made-up slugs: tests never name a real model.
export const TEST_MODEL = "testmaker/test-model";

export const testEnv = (extra: ModelEnv = {}): ModelEnv => ({
  MODEL_INTERVIEW: TEST_MODEL,
  MODEL_SYNTHESIS: TEST_MODEL,
  MODEL_SYNTHESIS_PROVIDERS: "TestCloud",
  MODEL_SYNTHESIS_PRICE: "1,2",
  ...extra,
});

export const jsonResponse = (body: unknown, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

/** A streaming response that delivers `parts` as separate network chunks. */
export const sseResponse = (parts: string[]) => {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const part of parts) {
          controller.enqueue(encoder.encode(part));
        }
        controller.close();
      },
    }),
    { status: 200, headers: { "content-type": "text/event-stream" } }
  );
};

export const completion = (
  content: string,
  overrides: Record<string, unknown> = {}
) => ({
  id: "gen-1",
  model: TEST_MODEL,
  provider: "TestCloud",
  choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }],
  usage: {
    prompt_tokens: 10,
    completion_tokens: 5,
    total_tokens: 15,
    cost: 0.0001,
  },
  ...overrides,
});

export const setup = (
  responses: (Response | Error)[],
  overrides: Partial<ModelClientDeps> = {}
) => {
  const rows: UsageRow[] = [];
  const queue = [...responses];
  const fetchMock = vi.fn<typeof fetch>(() => {
    const next = queue.shift();
    if (!next) {
      throw new Error("No more mocked responses");
    }
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  });
  const sleep = vi.fn((_ms: number) => Promise.resolve());
  const client = createModelClient({
    apiKey: "sk-or-test",
    env: testEnv(),
    fetch: fetchMock,
    recordUsage: (row) => {
      rows.push(row);
      return Promise.resolve(undefined);
    },
    sleep,
    ...overrides,
  });
  return { client, fetchMock, rows, sleep };
};

export const requestBody = (call: Parameters<typeof fetch>) =>
  JSON.parse(String(call[1]?.body)) as Record<string, unknown>;
