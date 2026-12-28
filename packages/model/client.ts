import { errorFields, log } from "@repo/log";
import { z } from "zod";
import {
  ModelAbortedError,
  ModelConfigError,
  ModelError,
  ModelHttpError,
  ModelMismatchError,
  ModelNetworkError,
  ModelProviderError,
  ModelResponseError,
  ModelTimeoutError,
} from "./errors";
import {
  type ModelEnv,
  type Purpose,
  priceCost,
  type ResolvedPolicy,
  resolvePolicy,
  servedMismatch,
} from "./policy";
import { sseData } from "./sse";
import type { UsageRow } from "./usage";

// Calls OpenRouter's chat completions API with plain fetch. No SDK and no
// agent framework. Every call writes exactly one usage row, failed calls
// included, and logs one line without prompt or reply text.

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";

export interface ChatMessage {
  content: string;
  role: "system" | "user" | "assistant";
}

/** What a call is about, stored on its usage row (e.g. an interview id). */
export interface Subject {
  id: string;
  type: string;
}

export interface CallInput {
  messages: ChatMessage[];
  purpose: Purpose;
  /** Aborts the call, e.g. when the user leaves the page. */
  signal?: AbortSignal;
  subject?: Subject;
}

/** Ask for JSON matching `schema` (OpenRouter `response_format: json_schema`). */
export interface Structured<T> {
  /**
   * The JSON Schema sent as `response_format`. Defaults to `schema`'s own
   * export; pass a strict-mode version (e.g. from `@repo/scope`) when the
   * default uses keywords strict mode refuses. The reply is always
   * validated with `schema`.
   */
  jsonSchema?: Record<string, unknown>;
  name: string;
  schema: z.ZodType<T>;
}

export interface CallResult {
  completionTokens: number | null;
  costUsd: number | null;
  finishReason: string | null;
  latencyMs: number;
  /** True when the served model or provider did not match and the policy says to flag, not throw. */
  mismatch: boolean;
  promptTokens: number | null;
  requestedModel: string;
  servedModel: string | null;
  servedProvider: string | null;
  text: string;
  /** The model_usage row written for this call, when the store returns one. */
  usageId: string | null;
}

export interface CompleteResult<T> extends CallResult {
  /** Parsed and validated structured output; undefined without `structured`. */
  data: T;
}

/** Text deltas as they arrive; `result` settles when the stream ends. */
export interface ModelStream extends AsyncIterable<string> {
  result: Promise<CallResult>;
}

export interface ModelClientDeps {
  apiKey: string | undefined;
  baseUrl?: string;
  env: ModelEnv;
  fetch: typeof fetch;
  now?: () => number;
  /** Writes one model_usage row; may return its id. */
  recordUsage: (row: UsageRow) => Promise<string | undefined>;
  /** Wait before the single retry. Defaults to 1 s, or Retry-After up to 10 s. */
  sleep?: (ms: number) => Promise<void>;
}

const RETRY_DELAY_MS = 1000;
const MAX_RETRY_AFTER_MS = 10_000;

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

// The parts of OpenRouter's response this client reads. Everything is
// optional so a surprising response gives a typed error, not a crash.
const usageSchema = z
  .object({
    prompt_tokens: z.number().nullish(),
    completion_tokens: z.number().nullish(),
    cost: z.number().nullish(),
  })
  .nullish();

const errorSchema = z
  .object({ code: z.union([z.string(), z.number()]).nullish() })
  .nullish();

const completionSchema = z.object({
  model: z.string().nullish(),
  provider: z.string().nullish(),
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().nullish() }).nullish(),
        finish_reason: z.string().nullish(),
      })
    )
    .nullish(),
  usage: usageSchema,
  error: errorSchema,
});

const chunkSchema = z.object({
  model: z.string().nullish(),
  provider: z.string().nullish(),
  choices: z
    .array(
      z.object({
        delta: z.object({ content: z.string().nullish() }).nullish(),
        finish_reason: z.string().nullish(),
      })
    )
    .nullish(),
  usage: usageSchema,
  error: errorSchema,
});

/** State gathered over one call, used for the usage row and log line. */
interface CallState {
  completionTokens: number | null;
  costUsd: number | null;
  finishReason: string | null;
  mismatch: boolean;
  promptTokens: number | null;
  servedModel: string | null;
  servedProvider: string | null;
}

const emptyState = (): CallState => ({
  completionTokens: null,
  costUsd: null,
  finishReason: null,
  mismatch: false,
  promptTokens: null,
  servedModel: null,
  servedProvider: null,
});

const applyUsage = (state: CallState, usage: z.infer<typeof usageSchema>) => {
  if (!usage) {
    return;
  }
  state.promptTokens = usage.prompt_tokens ?? state.promptTokens;
  state.completionTokens = usage.completion_tokens ?? state.completionTokens;
  state.costUsd = usage.cost ?? state.costUsd;
};

const toModelError = (
  error: unknown,
  timeoutMs: number,
  callerSignal: AbortSignal | undefined
): ModelError => {
  if (error instanceof ModelError) {
    return error;
  }
  if (callerSignal?.aborted) {
    return new ModelAbortedError({ cause: error });
  }
  if (error instanceof DOMException && error.name === "TimeoutError") {
    return new ModelTimeoutError(timeoutMs, { cause: error });
  }
  if (error instanceof DOMException && error.name === "AbortError") {
    return new ModelAbortedError({ cause: error });
  }
  return new ModelNetworkError({ cause: error });
};

const retryDelay = (response: Response | undefined): number => {
  const header = response?.headers.get("retry-after");
  const seconds = header ? Number(header) : Number.NaN;
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, MAX_RETRY_AFTER_MS);
  }
  return RETRY_DELAY_MS;
};

export const createModelClient = (deps: ModelClientDeps) => {
  const baseUrl = deps.baseUrl ?? OPENROUTER_BASE_URL;
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? wait;

  /** Checks what served the reply. Throws or flags per the policy. */
  const checkServed = (policy: ResolvedPolicy, state: CallState) => {
    const reason = servedMismatch(
      policy,
      state.servedModel,
      state.servedProvider
    );
    if (reason === null) {
      return;
    }
    if (policy.onMismatch === "flag") {
      if (!state.mismatch) {
        log.warn("model.served_mismatch", {
          purpose: policy.purpose,
          requested_model: policy.model,
          served_model: state.servedModel,
          served_provider: state.servedProvider,
          reason,
        });
      }
      state.mismatch = true;
      return;
    }
    throw new ModelMismatchError(
      reason,
      policy.model,
      state.servedModel,
      state.servedProvider
    );
  };

  /** POSTs once, retrying once on 429, 5xx or a network failure. */
  const post = async (
    policy: ResolvedPolicy,
    body: Record<string, unknown>,
    signal: AbortSignal,
    callerSignal: AbortSignal | undefined
  ): Promise<Response> => {
    if (!deps.apiKey) {
      throw new ModelConfigError("OPENROUTER_API_KEY is not set.");
    }
    for (let attempt = 1; ; attempt++) {
      let response: Response | undefined;
      let failure: ModelError;
      try {
        response = await deps.fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${deps.apiKey}`,
            "Content-Type": "application/json",
            "X-Title": "Agentic Maison",
          },
          body: JSON.stringify(body),
          signal,
        });
        if (response.ok) {
          return response;
        }
        // Drain the body; it is not logged because it may echo the request.
        await response.body?.cancel().catch(() => undefined);
        failure = new ModelHttpError(response.status);
      } catch (error) {
        failure = toModelError(error, policy.timeoutMs, callerSignal);
      }
      const retryable =
        (failure instanceof ModelHttpError && failure.retryable) ||
        failure instanceof ModelNetworkError;
      if (attempt >= 2 || !retryable) {
        throw failure;
      }
      log.warn("model.retry", {
        purpose: policy.purpose,
        ...errorFields(failure),
        status: failure instanceof ModelHttpError ? failure.status : undefined,
      });
      await sleep(retryDelay(response));
    }
  };

  const requestBody = (
    policy: ResolvedPolicy,
    input: CallInput,
    extra: Record<string, unknown>
  ): Record<string, unknown> => ({
    model: policy.model,
    messages: input.messages,
    ...(policy.maxTokens !== undefined ? { max_tokens: policy.maxTokens } : {}),
    temperature: policy.temperature,
    provider: policy.provider,
    usage: { include: true },
    ...(policy.reasoning ? { reasoning: policy.reasoning } : {}),
    ...extra,
  });

  /** One call's bookkeeping: its usage row and log line, written once. */
  const begin = (input: CallInput) => {
    const startedAt = now();
    const state = emptyState();
    let policy: ResolvedPolicy | null = null;
    let configError: ModelError | null = null;
    try {
      policy = resolvePolicy(input.purpose, deps.env);
    } catch (error) {
      configError =
        error instanceof ModelError
          ? error
          : new ModelConfigError(String(error));
    }
    const requestedModel = policy?.model ?? "(not configured)";

    const record = async (
      error: ModelError | null
    ): Promise<{ latencyMs: number; usageId: string | null }> => {
      const latencyMs = Math.max(0, Math.round(now() - startedAt));
      if (state.costUsd === null && policy) {
        state.costUsd = priceCost(
          policy,
          state.promptTokens,
          state.completionTokens
        );
      }
      const flagged = state.mismatch ? "served_model_mismatch (flagged)" : null;
      const errorText = error ? error.summary : flagged;
      const row: UsageRow = {
        purpose: input.purpose,
        requestedModel,
        servedModel: state.servedModel,
        servedProvider: state.servedProvider,
        promptTokens: state.promptTokens,
        completionTokens: state.completionTokens,
        costUsd: state.costUsd,
        latencyMs,
        ok: error === null,
        error: errorText,
        subjectType: input.subject?.type ?? null,
        subjectId: input.subject?.id ?? null,
      };
      (error ? log.error : log.info)("model.call", {
        purpose: input.purpose,
        requested_model: requestedModel,
        served_model: state.servedModel,
        served_provider: state.servedProvider,
        prompt_tokens: state.promptTokens,
        completion_tokens: state.completionTokens,
        cost_usd: state.costUsd,
        finish_reason: state.finishReason ?? undefined,
        latency_ms: latencyMs,
        ok: row.ok,
        error_code: errorText ?? undefined,
        subject_type: row.subjectType ?? undefined,
        subject_id: row.subjectId ?? undefined,
      });
      const usageId = await deps.recordUsage(row);
      return { latencyMs, usageId: usageId ?? null };
    };

    return {
      state,
      /** The resolved policy; throws the config error if there is none. */
      policy: (): ResolvedPolicy => {
        if (!policy) {
          throw configError ?? new ModelConfigError("No policy");
        }
        return policy;
      },
      succeed: async (text: string): Promise<CallResult> => {
        const { latencyMs, usageId } = await record(null);
        return {
          text,
          usageId,
          requestedModel,
          servedModel: state.servedModel,
          servedProvider: state.servedProvider,
          promptTokens: state.promptTokens,
          completionTokens: state.completionTokens,
          costUsd: state.costUsd,
          finishReason: state.finishReason,
          latencyMs,
          mismatch: state.mismatch,
        };
      },
      fail: async (error: unknown): Promise<ModelError> => {
        const modelError = toModelError(
          error,
          policy?.timeoutMs ?? 0,
          input.signal
        );
        await record(modelError);
        return modelError;
      },
    };
  };

  const timeoutSignal = (policy: ResolvedPolicy, input: CallInput) => {
    const timeout = AbortSignal.timeout(policy.timeoutMs);
    return input.signal ? AbortSignal.any([timeout, input.signal]) : timeout;
  };

  /** Sends a non-streamed request and returns the parsed body. */
  const fetchCompletion = async (
    policy: ResolvedPolicy,
    input: CallInput,
    extra: Record<string, unknown>
  ) => {
    let json: unknown;
    try {
      const response = await post(
        policy,
        requestBody(policy, input, extra),
        timeoutSignal(policy, input),
        input.signal
      );
      json = await response.json();
    } catch (error) {
      throw toModelError(error, policy.timeoutMs, input.signal);
    }
    const parsed = completionSchema.safeParse(json);
    if (!parsed.success) {
      throw new ModelResponseError("Unexpected response shape from OpenRouter");
    }
    return parsed.data;
  };

  /**
   * Yields text deltas from a streaming body. Checks the served model on the
   * first chunk that names it (before any text), again if the provider
   * changes, and at the end if no chunk named it.
   */
  async function* readStream(
    policy: ResolvedPolicy,
    state: CallState,
    body: ReadableStream<Uint8Array>
  ): AsyncGenerator<string> {
    let checked = false;
    for await (const payload of sseData(body)) {
      const { delta, recheck } = applyChunk(state, parseChunk(payload));
      if (recheck || !(checked || !(state.servedModel || delta))) {
        checkServed(policy, state);
        checked = true;
      }
      if (delta) {
        yield delta;
      }
    }
    if (!checked) {
      checkServed(policy, state);
    }
  }

  /** One non-streamed reply. With `structured`, `data` holds the parsed JSON. */
  async function complete(input: CallInput): Promise<CompleteResult<undefined>>;
  async function complete<T>(
    input: CallInput & { structured: Structured<T> }
  ): Promise<CompleteResult<T>>;
  async function complete<T>(
    input: CallInput & { structured?: Structured<T> }
  ): Promise<CompleteResult<T | undefined>> {
    const call = begin(input);
    try {
      const policy = call.policy();
      const body = await fetchCompletion(
        policy,
        input,
        responseFormat(input.structured)
      );
      const text = readCompletion(body, call.state);
      checkServed(policy, call.state);
      if (input.structured && call.state.finishReason === "length") {
        throw new ModelResponseError(
          "Structured output was cut off at max_tokens",
          "truncated"
        );
      }
      const data = input.structured
        ? parseStructured(text, input.structured)
        : undefined;
      return { ...(await call.succeed(text)), data };
    } catch (error) {
      throw await call.fail(error);
    }
  }

  /**
   * A streamed reply. Iterate it for text deltas; `result` settles when the
   * stream ends (iterate it to the end, or stop early to cancel the call).
   * The served model is checked on the first chunk, before any text is
   * yielded.
   */
  const stream = (input: CallInput): ModelStream => {
    let resolve: (value: CallResult) => void = () => undefined;
    let reject: (reason: ModelError) => void = () => undefined;
    const result = new Promise<CallResult>((onResolve, onReject) => {
      resolve = onResolve;
      reject = onReject;
    });
    // The caller may only iterate; keep an unread rejection from crashing.
    result.catch(() => undefined);

    async function* run(): AsyncGenerator<string> {
      const call = begin(input);
      const controller = new AbortController();
      let text = "";
      let finished = false;
      try {
        const policy = call.policy();
        const response = await post(
          policy,
          requestBody(policy, input, { stream: true }),
          AbortSignal.any([timeoutSignal(policy, input), controller.signal]),
          input.signal
        );
        if (!response.body) {
          throw new ModelResponseError("Streaming response has no body");
        }
        for await (const delta of readStream(
          policy,
          call.state,
          response.body
        )) {
          text += delta;
          yield delta;
        }
        finished = true;
        resolve(await call.succeed(text));
      } catch (error) {
        if (finished) {
          throw error;
        }
        finished = true;
        const modelError = await call.fail(error);
        reject(modelError);
        throw modelError;
      } finally {
        if (!finished) {
          // The consumer stopped iterating early.
          controller.abort();
          reject(await call.fail(new ModelAbortedError()));
        }
      }
    }

    const iterator = run();
    return { result, [Symbol.asyncIterator]: () => iterator };
  };

  return { complete, stream };
};

export type ModelClient = ReturnType<typeof createModelClient>;

const responseFormat = <T>(
  structured: Structured<T> | undefined
): Record<string, unknown> =>
  structured
    ? {
        response_format: {
          type: "json_schema",
          json_schema: {
            name: structured.name,
            strict: true,
            schema: structured.jsonSchema ?? z.toJSONSchema(structured.schema),
          },
        },
      }
    : {};

/** Reads served model, provider, usage and text from a completion. */
const readCompletion = (
  body: z.infer<typeof completionSchema>,
  state: CallState
): string => {
  state.servedModel = body.model ?? null;
  state.servedProvider = body.provider ?? null;
  applyUsage(state, body.usage);
  if (body.error) {
    throw new ModelProviderError(body.error.code ?? undefined);
  }
  const choice = body.choices?.[0];
  const text = choice?.message?.content;
  state.finishReason = choice?.finish_reason ?? null;
  if (typeof text !== "string" || text === "") {
    throw new ModelResponseError(
      state.finishReason === "length"
        ? "Response has no message content: the output budget ran out first (a reasoning model counts its reasoning against max_tokens; see MODEL_<PURPOSE>_REASONING)"
        : "Response has no message content",
      state.finishReason === "length" ? "truncated" : "bad_response"
    );
  }
  return text;
};

const parseStructured = <T>(text: string, structured: Structured<T>): T => {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new ModelResponseError(
      "Structured output is not valid JSON",
      "bad_structured_output",
      { cause: error }
    );
  }
  const result = structured.schema.safeParse(value);
  if (!result.success) {
    throw new ModelResponseError(
      "Structured output does not match the schema",
      "bad_structured_output",
      { cause: result.error }
    );
  }
  return result.data;
};

const parseChunk = (payload: string): z.infer<typeof chunkSchema> => {
  let json: unknown;
  try {
    json = JSON.parse(payload);
  } catch (error) {
    throw new ModelResponseError("Stream chunk is not JSON", "bad_response", {
      cause: error,
    });
  }
  const parsed = chunkSchema.safeParse(json);
  if (!parsed.success) {
    throw new ModelResponseError("Unexpected stream chunk shape");
  }
  return parsed.data;
};

/**
 * Applies one stream chunk to the call state. Returns its text delta, and
 * whether the serving provider changed (so the check must run again).
 */
const applyChunk = (
  state: CallState,
  chunk: z.infer<typeof chunkSchema>
): { delta: string; recheck: boolean } => {
  state.servedModel = chunk.model ?? state.servedModel;
  const recheck =
    Boolean(chunk.provider) && chunk.provider !== state.servedProvider;
  state.servedProvider = chunk.provider ?? state.servedProvider;
  applyUsage(state, chunk.usage);
  if (chunk.error) {
    throw new ModelProviderError(chunk.error.code ?? undefined);
  }
  const choice = chunk.choices?.[0];
  state.finishReason = choice?.finish_reason ?? state.finishReason;
  return { delta: choice?.delta?.content ?? "", recheck };
};
