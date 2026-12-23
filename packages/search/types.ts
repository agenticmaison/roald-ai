// Web search: for synthesis, does a system have a published, documented way
// to connect, and on which plan; before an invitation, what is public about
// the business and its industry. One interface, a Parallel
// implementation (parallel.ts) and a canned fake for dev and tests (fake.ts).

/** Why a search was made. Stored on the usage row; never the query text. */
export type SearchPurpose =
  | "business_background"
  | "options_chat"
  | "system_connection_docs";

export interface SearchRequest {
  /** Restrict results to these domains, e.g. a vendor's developer site. */
  includeDomains?: string[];
  maxResults?: number;
  /** A self-contained goal in plain words. */
  objective: string;
  purpose: SearchPurpose;
  /** 1 to 3 short keyword queries. */
  queries: string[];
  /** What the search is for, stored on the usage row (e.g. a synthesis id). */
  subject?: { type: string; id: string };
}

export interface SearchResult {
  excerpts: string[];
  publishDate: string | null;
  title: string | null;
  url: string;
}

export interface SearchResponse {
  /** Estimated from the provider's published prices; null if unknown. */
  costUsd: number | null;
  provider: string;
  results: SearchResult[];
  /** The provider's id for the search, for support requests. */
  searchId: string | null;
}

export interface SearchClient {
  search(request: SearchRequest): Promise<SearchResponse>;
}

/** One row of search_usage. No query text: it may hold customer data. */
export interface SearchUsageRow {
  costUsd: number | null;
  error: string | null;
  latencyMs: number;
  ok: boolean;
  provider: string;
  purpose: SearchPurpose;
  resultsCount: number;
  subjectId: string | null;
  subjectType: string | null;
}

export type SearchErrorCode =
  | "not_configured"
  | "http"
  | "timeout"
  | "network"
  | "bad_response";

export class SearchError extends Error {
  readonly code: SearchErrorCode;
  readonly status: number | undefined;

  constructor(
    code: SearchErrorCode,
    message: string,
    options?: ErrorOptions & { status?: number }
  ) {
    super(message, options);
    this.name = "SearchError";
    this.code = code;
    this.status = options?.status;
  }

  /** Short text for search_usage.error and logs. */
  get summary(): string {
    return this.code === "http" && this.status
      ? `http_${this.status}`
      : this.code;
  }
}
