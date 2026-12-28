import type {
  SearchClient,
  SearchRequest,
  SearchResponse,
  SearchResult,
  SearchUsageRow,
} from "./types";

// Canned search results for local runs and tests (SEARCH_FAKE=1, refused in
// production), matched on the query text; anything else gets no results.

interface Canned {
  match: RegExp;
  results: SearchResult[];
}

const doc = (url: string, title: string, excerpt: string): SearchResult => ({
  url,
  title,
  publishDate: null,
  excerpts: [excerpt],
});

export const CANNED: Canned[] = [
  {
    match: /Find background on the business/,
    results: [
      doc(
        "https://example.com/kitchen-suppliers",
        "Kitchen equipment suppliers for restaurants",
        "Suppliers to restaurants take most orders by phone and WhatsApp."
      ),
    ],
  },
];

export const createFakeSearch = (deps: {
  recordUsage: (row: SearchUsageRow) => Promise<unknown>;
}): SearchClient => ({
  async search(request: SearchRequest): Promise<SearchResponse> {
    const text = [request.objective, ...request.queries].join(" ");
    const results = CANNED.find((c) => c.match.test(text))?.results ?? [];
    const limited = results.slice(0, request.maxResults ?? 5);
    await deps.recordUsage({
      provider: "fake",
      purpose: request.purpose,
      resultsCount: limited.length,
      costUsd: 0,
      ok: true,
      error: null,
      latencyMs: 0,
      subjectType: request.subject?.type ?? null,
      subjectId: request.subject?.id ?? null,
    });
    return { provider: "fake", searchId: null, results: limited, costUsd: 0 };
  },
});
