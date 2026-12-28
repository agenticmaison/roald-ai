import { describe, expect, it } from "vitest";
import { createFakeSearch } from "./fake";
import { createParallelSearch, estimateParallelCost } from "./parallel";
import { SearchError, type SearchUsageRow } from "./types";

const setup = (
  respond: (init: RequestInit) => Response | Promise<Response>
) => {
  const calls: { url: string; init: RequestInit }[] = [];
  const usage: SearchUsageRow[] = [];
  const client = createParallelSearch({
    apiKey: "par-test",
    fetch: (input, init = {}) => {
      calls.push({ url: String(input), init });
      return Promise.resolve(respond(init));
    },
    recordUsage: (row) => {
      usage.push(row);
      return Promise.resolve();
    },
  });
  return { client, calls, usage };
};

const request = {
  purpose: "business_background" as const,
  objective: "Find Xero's documented API.",
  queries: ["Xero accounting API", "Xero API plan"],
  includeDomains: ["developer.xero.com"],
  subject: { type: "synthesis", id: "s-1" },
};

const sample = {
  search_id: "search_123",
  results: [
    {
      url: "https://developer.xero.com/documentation/api/accounting/overview",
      title: "Accounting API overview",
      publish_date: "2026-01-02",
      excerpts: ["The Accounting API ..."],
    },
    { url: "javascript:alert(1)", title: null, excerpts: [] },
    { url: "https://www.xero.com/hk/pricing-plans/", title: null },
  ],
  warnings: null,
  usage: [{ name: "sku_search", count: 1 }],
  session_id: "sess_1",
};

describe("Parallel search client", () => {
  it("sends the documented request shape", async () => {
    const { client, calls } = setup(() => Response.json(sample));
    await client.search(request);
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call?.url).toBe("https://api.parallel.ai/v1/search");
    expect(call?.init.method).toBe("POST");
    expect((call?.init.headers as Record<string, string>)["x-api-key"]).toBe(
      "par-test"
    );
    expect(JSON.parse(String(call?.init.body))).toEqual({
      objective: "Find Xero's documented API.",
      search_queries: ["Xero accounting API", "Xero API plan"],
      mode: "advanced",
      max_chars_total: 6000,
      advanced_settings: {
        max_results: 5,
        source_policy: { include_domains: ["developer.xero.com"] },
      },
    });
  });

  it("parses results, drops non-http URLs and records usage without the query", async () => {
    const { client, usage } = setup(() => Response.json(sample));
    const response = await client.search(request);
    expect(response.searchId).toBe("search_123");
    expect(response.results).toEqual([
      {
        url: "https://developer.xero.com/documentation/api/accounting/overview",
        title: "Accounting API overview",
        publishDate: "2026-01-02",
        excerpts: ["The Accounting API ..."],
      },
      {
        url: "https://www.xero.com/hk/pricing-plans/",
        title: null,
        publishDate: null,
        excerpts: [],
      },
    ]);
    expect(response.costUsd).toBeCloseTo(0.005);
    expect(usage).toEqual([
      expect.objectContaining({
        provider: "parallel",
        purpose: "business_background",
        resultsCount: 2,
        ok: true,
        error: null,
        subjectType: "synthesis",
        subjectId: "s-1",
      }),
    ]);
    expect(JSON.stringify(usage)).not.toContain("Xero");
  });

  it("fails with a typed error on HTTP errors and records an uncharged failed call", async () => {
    const { client, usage } = setup(
      () =>
        new Response(JSON.stringify({ code: 401, message: "bad key" }), {
          status: 401,
        })
    );
    const error = await client.search(request).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SearchError);
    expect((error as SearchError).summary).toBe("http_401");
    expect(usage).toEqual([
      expect.objectContaining({ ok: false, error: "http_401", costUsd: 0 }),
    ]);
  });

  it("rejects an unexpected response shape", async () => {
    const { client, usage } = setup(() => Response.json({ nope: true }));
    await expect(client.search(request)).rejects.toMatchObject({
      code: "bad_response",
    });
    expect(usage[0]).toMatchObject({ ok: false, error: "bad_response" });
  });

  it("reports network failures", async () => {
    const usage: SearchUsageRow[] = [];
    const client = createParallelSearch({
      apiKey: "k",
      fetch: () => Promise.reject(new TypeError("fetch failed")),
      recordUsage: (row) => {
        usage.push(row);
        return Promise.resolve();
      },
    });
    await expect(client.search(request)).rejects.toMatchObject({
      code: "network",
    });
    expect(usage[0]?.ok).toBe(false);
  });

  it("estimates cost from the published prices", () => {
    expect(estimateParallelCost("advanced", 10)).toBeCloseTo(0.005);
    expect(estimateParallelCost("fast", 20)).toBeCloseTo(0.011);
  });
});

describe("fake search", () => {
  it("returns canned background on a business and nothing otherwise", async () => {
    const usage: SearchUsageRow[] = [];
    const fake = createFakeSearch({
      recordUsage: (row) => {
        usage.push(row);
        return Promise.resolve();
      },
    });
    const known = await fake.search({
      ...request,
      objective: "Find background on the business Acme Trading",
    });
    expect(known.results[0]?.url).toContain("kitchen-suppliers");
    const unknown = await fake.search({
      ...request,
      objective: "Find the API of SomeLocalPOS",
      queries: ["SomeLocalPOS API"],
    });
    expect(unknown.results).toEqual([]);
    expect(usage.map((u) => u.provider)).toEqual(["fake", "fake"]);
  });
});
