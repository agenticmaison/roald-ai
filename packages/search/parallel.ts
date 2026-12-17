import { z } from "zod";
import {
  type SearchClient,
  SearchError,
  type SearchRequest,
  type SearchResponse,
  type SearchUsageRow,
} from "./types";

// Parallel's Search API with plain fetch (docs.parallel.ai, POST /v1/search).
//   Request:  { objective, search_queries[], mode, max_chars_total,
//               advanced_settings: { max_results, source_policy } }
//   Auth:     x-api-key header
//   Response: { search_id, results: [{ url, title, publish_date, excerpts[] }],
//               warnings, usage: [{ name, count }], session_id }
// Every call writes one search_usage row, failed calls included.

export const PARALLEL_BASE_URL = "https://api.parallel.ai";

export type ParallelMode = "turbo" | "fast" | "basic" | "advanced";

/**
 * Parallel's published prices (USD per 1,000 requests of up to 10 results,
 * plus USD 1 per 1,000 results beyond the first 10), checked 2026-12-17.
 * Used only to estimate cost: Parallel reports SKU counts, not money.
 */
export const PARALLEL_PRICES = {
  perThousandRequests: { turbo: 1, fast: 1, basic: 5, advanced: 5 },
  includedResults: 10,
  perThousandExtraResults: 1,
} as const;

export const estimateParallelCost = (
  mode: ParallelMode,
  maxResults: number
): number => {
  const base = PARALLEL_PRICES.perThousandRequests[mode] / 1000;
  const extra =
    (Math.max(0, maxResults - PARALLEL_PRICES.includedResults) *
      PARALLEL_PRICES.perThousandExtraResults) /
    1000;
  return base + extra;
};

const responseSchema = z.object({
  search_id: z.string().nullish(),
  results: z.array(
    z.object({
      url: z.string(),
      title: z.string().nullish(),
      publish_date: z.string().nullish(),
      excerpts: z.array(z.string()).nullish(),
    })
  ),
});

export interface ParallelDeps {
  apiKey: string;
  baseUrl?: string;
  fetch: typeof fetch;
  /** Characters of excerpts across all results; keeps prompts small. */
  maxCharsTotal?: number;
  mode?: ParallelMode;
  now?: () => number;
  recordUsage: (row: SearchUsageRow) => Promise<unknown>;
  timeoutMs?: number;
}

const DEFAULT_MAX_RESULTS = 5;

/** The request body Parallel expects. Exported for tests. */
export const parallelBody = (
  request: SearchRequest,
  mode: ParallelMode,
  maxCharsTotal: number
) => ({
  objective: request.objective,
  search_queries: request.queries.slice(0, 3),
  mode,
  max_chars_total: maxCharsTotal,
  advanced_settings: {
    max_results: request.maxResults ?? DEFAULT_MAX_RESULTS,
    ...(request.includeDomains && request.includeDomains.length > 0
      ? { source_policy: { include_domains: request.includeDomains } }
      : {}),
  },
});

const isHttpUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
};

const send = async (
  deps: ParallelDeps,
  body: unknown,
  timeoutMs: number
): Promise<Response> => {
  let response: Response;
  try {
    response = await deps.fetch(
      `${deps.baseUrl ?? PARALLEL_BASE_URL}/v1/search`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": deps.apiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      }
    );
  } catch (cause) {
    throw cause instanceof DOMException && cause.name === "TimeoutError"
      ? new SearchError("timeout", "Parallel search timed out", { cause })
      : new SearchError("network", "Could not reach Parallel", { cause });
  }
  if (!response.ok) {
    throw new SearchError("http", `Parallel returned HTTP ${response.status}`, {
      status: response.status,
    });
  }
  return response;
};

/** Reads Parallel's response; drops results that aren't http(s) URLs. */
export const parseParallelResponse = (
  json: unknown
): { searchId: string | null; results: SearchResponse["results"] } => {
  const parsed = responseSchema.safeParse(json);
  if (!parsed.success) {
    throw new SearchError(
      "bad_response",
      "Unexpected response shape from Parallel",
      { cause: parsed.error }
    );
  }
  return {
    searchId: parsed.data.search_id ?? null,
    results: parsed.data.results
      .filter((r) => isHttpUrl(r.url))
      .map((r) => ({
        url: r.url,
        title: r.title ?? null,
        publishDate: r.publish_date ?? null,
        excerpts: r.excerpts ?? [],
      })),
  };
};

export const createParallelSearch = (deps: ParallelDeps): SearchClient => {
  const mode = deps.mode ?? "advanced";
  const now = deps.now ?? Date.now;
  const timeoutMs = deps.timeoutMs ?? 30_000;
  const maxCharsTotal = deps.maxCharsTotal ?? 6000;

  return {
    async search(request: SearchRequest): Promise<SearchResponse> {
      if (request.queries.length === 0) {
        throw new SearchError("bad_response", "A search needs a query");
      }
      const started = now();
      const cost = estimateParallelCost(
        mode,
        request.maxResults ?? DEFAULT_MAX_RESULTS
      );
      let results = 0;
      let error: SearchError | null = null;
      let charged = false;
      try {
        const response = await send(
          deps,
          parallelBody(request, mode, maxCharsTotal),
          timeoutMs
        );
        charged = true;
        const parsed = parseParallelResponse(
          await response.json().catch(() => null)
        );
        results = parsed.results.length;
        return { provider: "parallel", ...parsed, costUsd: cost };
      } catch (caught) {
        error =
          caught instanceof SearchError
            ? caught
            : new SearchError("network", "Search failed", { cause: caught });
        throw error;
      } finally {
        await deps.recordUsage({
          provider: "parallel",
          purpose: request.purpose,
          resultsCount: results,
          // A rejected request (non-2xx) is not charged.
          costUsd: charged ? cost : 0,
          ok: error === null,
          error: error?.summary ?? null,
          latencyMs: now() - started,
          subjectType: request.subject?.type ?? null,
          subjectId: request.subject?.id ?? null,
        });
      }
    },
  };
};
