import { setLogWriter } from "@repo/log";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import {
  ModelConfigError,
  ModelHttpError,
  ModelMismatchError,
  ModelProviderError,
  ModelResponseError,
} from "./errors";
import {
  completion,
  jsonResponse,
  requestBody,
  setup,
  sseResponse,
  TEST_MODEL,
  testEnv,
} from "./test-helpers";

const messages = [{ role: "user" as const, content: "Hello" }];
const logLines: string[] = [];
let previousWriter: ReturnType<typeof setLogWriter>;

beforeAll(() => {
  previousWriter = setLogWriter((line) => logLines.push(line));
});
afterAll(() => {
  setLogWriter(previousWriter);
});

const collect = async (iterable: AsyncIterable<string>) => {
  const out: string[] = [];
  for await (const delta of iterable) {
    out.push(delta);
  }
  return out;
};

const chunk = (body: Record<string, unknown>) =>
  `data: ${JSON.stringify(body)}\n\n`;

describe("complete", () => {
  it("sends the policy and returns text, usage and one usage row", async () => {
    const { client, fetchMock, rows } = setup([
      jsonResponse(completion("Hi there")),
    ]);
    const result = await client.complete({
      purpose: "interview",
      messages,
      subject: { type: "interview", id: "abc" },
    });

    expect(result.text).toBe("Hi there");
    expect(result).toMatchObject({
      servedModel: TEST_MODEL,
      servedProvider: "TestCloud",
      promptTokens: 10,
      completionTokens: 5,
      costUsd: 0.0001,
      mismatch: false,
    });
    const body = requestBody(
      fetchMock.mock.calls[0] as Parameters<typeof fetch>
    );
    expect(body).toMatchObject({
      model: TEST_MODEL,
      max_tokens: 1200,
      usage: { include: true },
      provider: { allow_fallbacks: false, data_collection: "deny" },
    });
    expect(body.stream).toBeUndefined();
    expect(body.reasoning).toBeUndefined();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      purpose: "interview",
      ok: true,
      error: null,
      subjectType: "interview",
      subjectId: "abc",
    });
  });

  it("never logs prompt or reply text", async () => {
    logLines.length = 0;
    const { client } = setup([jsonResponse(completion("SECRET REPLY"))]);
    await client.complete({
      purpose: "interview",
      messages: [{ role: "user", content: "SECRET PROMPT" }],
    });
    expect(logLines.join("\n")).not.toContain("SECRET");
    expect(JSON.parse(logLines.at(-1) as string)).toMatchObject({
      msg: "model.call",
      purpose: "interview",
      served_model: TEST_MODEL,
      prompt_tokens: 10,
      cost_usd: 0.0001,
    });
  });

  it("asks for structured output and validates it", async () => {
    const schema = z.object({ options: z.array(z.string()) });
    const { client, fetchMock } = setup([
      jsonResponse(completion(JSON.stringify({ options: ["a", "b", "c"] }))),
    ]);
    const result = await client.complete({
      purpose: "synthesis",
      messages,
      structured: { name: "options", schema },
    });
    expect(result.data.options).toEqual(["a", "b", "c"]);
    const body = requestBody(
      fetchMock.mock.calls[0] as Parameters<typeof fetch>
    );
    expect(body.response_format).toMatchObject({
      type: "json_schema",
      json_schema: {
        name: "options",
        strict: true,
        schema: { type: "object" },
      },
    });
    expect(body.provider).toMatchObject({
      only: ["TestCloud"],
      order: ["TestCloud"],
      require_parameters: true,
    });
  });

  it("sends the purpose's reasoning setting", async () => {
    const { client, fetchMock } = setup([jsonResponse(completion("Hi"))], {
      env: testEnv({ MODEL_INTERVIEW_REASONING: "none" }),
    });
    await client.complete({ purpose: "interview", messages });
    const body = requestBody(
      fetchMock.mock.calls[0] as Parameters<typeof fetch>
    );
    expect(body.reasoning).toEqual({ enabled: false });
  });

  it("reports a reply cut off at max_tokens as truncated", async () => {
    // A reasoning model can spend the whole budget thinking: no content.
    const { client, rows } = setup([
      jsonResponse(
        completion("", {
          choices: [
            {
              message: { role: "assistant", content: null },
              finish_reason: "length",
            },
          ],
        })
      ),
      jsonResponse(
        completion('{"options": ["a"', {
          choices: [
            {
              message: { role: "assistant", content: '{"options": ["a"' },
              finish_reason: "length",
            },
          ],
        })
      ),
    ]);
    const schema = z.object({ options: z.array(z.string()) });
    await expect(
      client.complete({ purpose: "interview", messages })
    ).rejects.toMatchObject({ code: "truncated" });
    await expect(
      client.complete({
        purpose: "synthesis",
        messages,
        structured: { name: "o", schema },
      })
    ).rejects.toMatchObject({ code: "truncated" });
    expect(rows.map((row) => row.error)).toEqual(["truncated", "truncated"]);
  });

  it("rejects structured output that does not match, and records it", async () => {
    const schema = z.object({ options: z.array(z.string()) });
    const { client, rows } = setup([
      jsonResponse(completion('{"options": 3}')),
    ]);
    await expect(
      client.complete({
        purpose: "synthesis",
        messages,
        structured: { name: "o", schema },
      })
    ).rejects.toMatchObject({ code: "bad_structured_output" });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      ok: false,
      error: "bad_structured_output",
      promptTokens: 10,
    });
  });

  it("computes cost from the policy's prices when OpenRouter returns none", async () => {
    const { client, rows } = setup([
      jsonResponse(
        completion("{}", {
          usage: { prompt_tokens: 1_000_000, completion_tokens: 500_000 },
        })
      ),
    ]);
    const result = await client.complete({ purpose: "synthesis", messages });
    // MODEL_SYNTHESIS_PRICE="1,2": 1 USD + 0.5 * 2 USD.
    expect(result.costUsd).toBe(2);
    expect(rows[0]?.costUsd).toBe(2);
  });

  it("retries once on 429, then succeeds", async () => {
    const { client, fetchMock, rows, sleep } = setup([
      jsonResponse({ error: { code: 429 } }, 429, { "retry-after": "2" }),
      jsonResponse(completion("ok")),
    ]);
    const result = await client.complete({ purpose: "interview", messages });
    expect(result.text).toBe("ok");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(2000);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.ok).toBe(true);
  });

  it("retries once on 5xx, then gives up with a typed error and one row", async () => {
    const { client, fetchMock, rows } = setup([
      jsonResponse({}, 502),
      jsonResponse({}, 503),
    ]);
    const error = await client
      .complete({ purpose: "interview", messages })
      .catch((e) => e);
    expect(error).toBeInstanceOf(ModelHttpError);
    expect(error.status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      ok: false,
      error: "http_503",
      servedModel: null,
    });
  });

  it("retries a network failure once", async () => {
    const { client, fetchMock } = setup([
      new TypeError("fetch failed"),
      jsonResponse(completion("ok")),
    ]);
    await expect(
      client.complete({ purpose: "interview", messages })
    ).resolves.toMatchObject({
      text: "ok",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry a 400", async () => {
    const { client, fetchMock } = setup([jsonResponse({}, 400)]);
    await expect(
      client.complete({ purpose: "interview", messages })
    ).rejects.toBeInstanceOf(ModelHttpError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps a timeout to a typed error", async () => {
    const { client, rows } = setup([
      new DOMException("The operation timed out.", "TimeoutError"),
    ]);
    await expect(
      client.complete({ purpose: "interview", messages })
    ).rejects.toMatchObject({
      code: "timeout",
    });
    expect(rows[0]).toMatchObject({ ok: false, error: "timeout" });
  });

  it("stops when the caller aborts, without retrying", async () => {
    const { client, rows } = setup([], {
      env: testEnv(),
      fetch: (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(init.signal?.reason)
          );
        }),
    });
    const controller = new AbortController();
    const pending = client.complete({
      purpose: "interview",
      messages,
      signal: controller.signal,
    });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: "aborted" });
    expect(rows[0]).toMatchObject({ ok: false, error: "aborted" });
  });

  it("throws when the served model differs from the policy, and records it", async () => {
    const { client, rows } = setup([
      jsonResponse(completion("hi", { model: "othermaker/other-model" })),
    ]);
    const error = await client
      .complete({ purpose: "interview", messages })
      .catch((e) => e);
    expect(error).toBeInstanceOf(ModelMismatchError);
    expect(rows[0]).toMatchObject({
      ok: false,
      error: "served_model_mismatch",
      requestedModel: TEST_MODEL,
      servedModel: "othermaker/other-model",
    });
  });

  it("throws when a provider outside the policy served the reply", async () => {
    const { client } = setup([
      jsonResponse(completion("{}", { provider: "SomewhereElse" })),
    ]);
    await expect(
      client.complete({ purpose: "synthesis", messages })
    ).rejects.toBeInstanceOf(ModelMismatchError);
  });

  it("accepts a provider name that differs only in case and punctuation", async () => {
    const { client } = setup([
      jsonResponse(completion("{}", { provider: "testcloud" })),
    ]);
    await expect(
      client.complete({ purpose: "synthesis", messages })
    ).resolves.toMatchObject({
      mismatch: false,
    });
  });

  it("flags instead of throwing when the purpose is set to flag", async () => {
    const { POLICY } = await import("./policy");
    const original = POLICY.interview.onMismatch;
    POLICY.interview.onMismatch = "flag";
    try {
      const { client, rows } = setup([
        jsonResponse(completion("hi", { model: "othermaker/other-model" })),
      ]);
      const result = await client.complete({ purpose: "interview", messages });
      expect(result.mismatch).toBe(true);
      expect(rows[0]).toMatchObject({
        ok: true,
        error: "served_model_mismatch (flagged)",
      });
    } finally {
      POLICY.interview.onMismatch = original;
    }
  });

  it("turns an error inside a 200 response into a provider error", async () => {
    const { client } = setup([
      jsonResponse(completion("", { error: { code: 502 } })),
    ]);
    await expect(
      client.complete({ purpose: "interview", messages })
    ).rejects.toBeInstanceOf(ModelProviderError);
  });

  it("fails a purpose with no model set, without calling OpenRouter, and records it", async () => {
    const { client, fetchMock, rows } = setup([]);
    await expect(
      client.complete({ purpose: "research", messages })
    ).rejects.toBeInstanceOf(ModelConfigError);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(rows[0]).toMatchObject({
      purpose: "research",
      requestedModel: "(not configured)",
      ok: false,
      error: "config",
    });
  });

  it("refuses a model from a blocked maker before calling OpenRouter", async () => {
    const { client, fetchMock, rows } = setup([], {
      env: testEnv({ MODEL_INTERVIEW: "anthropic/some-model" }),
    });
    const error = await client
      .complete({ purpose: "interview", messages })
      .catch((e) => e);
    expect(error).toBeInstanceOf(ModelConfigError);
    expect(error.code).toBe("blocked_maker");
    expect(error.message).toContain("Hong Kong");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(rows[0]).toMatchObject({ ok: false, error: "blocked_maker" });
  });

  it("refuses without an API key", async () => {
    const { client } = setup([], { apiKey: undefined });
    await expect(
      client.complete({ purpose: "interview", messages })
    ).rejects.toBeInstanceOf(ModelConfigError);
  });
});

describe("stream", () => {
  const openRouterStream = (
    deltas: string[],
    extra: Record<string, unknown> = {}
  ) => [
    ": OPENROUTER PROCESSING\n\n",
    ": OPENROUTER PROCESSING\n\n",
    ...deltas.map((content) =>
      chunk({
        id: "gen-1",
        model: TEST_MODEL,
        provider: "TestCloud",
        choices: [
          {
            index: 0,
            delta: { role: "assistant", content },
            finish_reason: null,
          },
        ],
        ...extra,
      })
    ),
    chunk({
      id: "gen-1",
      model: TEST_MODEL,
      provider: "TestCloud",
      choices: [{ index: 0, delta: { content: "" }, finish_reason: "stop" }],
    }),
    // OpenRouter sends usage in a final chunk with empty choices.
    chunk({
      id: "gen-1",
      model: TEST_MODEL,
      provider: "TestCloud",
      choices: [],
      usage: {
        prompt_tokens: 20,
        completion_tokens: 3,
        total_tokens: 23,
        cost: 0.000_42,
      },
    }),
    "data: [DONE]\n\n",
  ];

  it("parses SSE, skipping comment lines, and reads the final usage chunk", async () => {
    const { client, fetchMock, rows } = setup([
      sseResponse(openRouterStream(["Hel", "lo", "!"])),
    ]);
    const s = client.stream({ purpose: "interview", messages });
    expect(await collect(s)).toEqual(["Hel", "lo", "!"]);
    const result = await s.result;
    expect(result).toMatchObject({
      text: "Hello!",
      promptTokens: 20,
      completionTokens: 3,
      costUsd: 0.000_42,
      finishReason: "stop",
      servedModel: TEST_MODEL,
      servedProvider: "TestCloud",
    });
    expect(
      requestBody(fetchMock.mock.calls[0] as Parameters<typeof fetch>)
    ).toMatchObject({
      stream: true,
      usage: { include: true },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      ok: true,
      promptTokens: 20,
      costUsd: 0.000_42,
    });
  });

  it("handles events split across network chunks and CRLF line endings", async () => {
    const whole = openRouterStream(["a", "b"])
      .join("")
      .replaceAll("\n", "\r\n");
    const parts: string[] = [];
    for (let i = 0; i < whole.length; i += 7) {
      parts.push(whole.slice(i, i + 7));
    }
    const { client } = setup([sseResponse(parts)]);
    const s = client.stream({ purpose: "interview", messages });
    expect((await collect(s)).join("")).toBe("ab");
    expect((await s.result).completionTokens).toBe(3);
  });

  it("refuses a mismatched served model before yielding any text", async () => {
    const { client, rows } = setup([
      sseResponse(
        openRouterStream(["secret"], { model: "othermaker/other-model" })
      ),
    ]);
    const s = client.stream({ purpose: "interview", messages });
    const seen: string[] = [];
    const error = await (async () => {
      for await (const delta of s) {
        seen.push(delta);
      }
    })().catch((e) => e);
    expect(error).toBeInstanceOf(ModelMismatchError);
    expect(seen).toEqual([]);
    await expect(s.result).rejects.toBeInstanceOf(ModelMismatchError);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      ok: false,
      error: "served_model_mismatch",
    });
  });

  it("turns a mid-stream error chunk into a provider error", async () => {
    const { client, rows } = setup([
      sseResponse([
        chunk({ model: TEST_MODEL, choices: [{ delta: { content: "par" } }] }),
        chunk({
          model: TEST_MODEL,
          error: { code: "server_error", message: "Provider disconnected" },
          choices: [{ delta: { content: "" }, finish_reason: "error" }],
        }),
      ]),
    ]);
    const s = client.stream({ purpose: "interview", messages });
    await expect(collect(s)).rejects.toBeInstanceOf(ModelProviderError);
    expect(rows[0]).toMatchObject({
      ok: false,
      error: "provider_error_server_error",
    });
  });

  it("rejects a chunk that is not JSON", async () => {
    const { client } = setup([sseResponse(["data: {not json\n\n"])]);
    await expect(
      collect(client.stream({ purpose: "interview", messages }))
    ).rejects.toBeInstanceOf(ModelResponseError);
  });

  it("records one row when the consumer stops early", async () => {
    const { client, rows } = setup([
      sseResponse(openRouterStream(["a", "b", "c"])),
    ]);
    const s = client.stream({ purpose: "interview", messages });
    for await (const _delta of s) {
      break;
    }
    await expect(s.result).rejects.toMatchObject({ code: "aborted" });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ ok: false, error: "aborted" });
  });

  it("retries a 429 before the stream starts", async () => {
    const { client, fetchMock } = setup([
      jsonResponse({}, 429),
      sseResponse(openRouterStream(["ok"])),
    ]);
    expect(
      await collect(client.stream({ purpose: "interview", messages }))
    ).toEqual(["ok"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
