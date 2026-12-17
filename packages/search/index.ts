import "server-only";
import { getPool } from "@repo/database";
import { log } from "@repo/log";
import { createFakeSearch } from "./fake";
import { keys } from "./keys";
import { createParallelSearch } from "./parallel";
import {
  type SearchClient,
  SearchError,
  type SearchRequest,
  type SearchResponse,
} from "./types";
import { insertSearchUsage } from "./usage";

export type {
  SearchClient,
  SearchRequest,
  SearchResponse,
  SearchResult,
} from "./types";
export { SearchError } from "./types";

let client: SearchClient | undefined;

const recordUsage = (row: Parameters<typeof insertSearchUsage>[1]) =>
  insertSearchUsage(getPool(), row);

/** The configured client: the fake with SEARCH_FAKE=1 (never in production), else Parallel. */
export const searchClient = (): SearchClient => {
  if (client) {
    return client;
  }
  const env = keys();
  if (env.SEARCH_FAKE === "1") {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "SEARCH_FAKE must not be set in production. It exists for local development and tests only."
      );
    }
    client = createFakeSearch({ recordUsage });
    return client;
  }
  const apiKey = env.PARALLEL_API_KEY;
  if (!apiKey) {
    // A usage-style line so the missing key shows up next to search_usage.
    log.error("search.usage", {
      provider: "parallel",
      ok: false,
      error: "not_configured",
    });
    throw new SearchError(
      "not_configured",
      "PARALLEL_API_KEY is not set: web research cannot run. Set it, or SEARCH_FAKE=1 in development."
    );
  }
  client = createParallelSearch({
    apiKey,
    fetch: (input, init) => fetch(input, init),
    recordUsage,
  });
  return client;
};

/** One web search. Writes one search_usage row. */
export const search = (request: SearchRequest): Promise<SearchResponse> =>
  searchClient().search(request);
