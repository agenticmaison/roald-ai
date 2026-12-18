import type {
  SearchClient,
  SearchRequest,
  SearchResponse,
  SearchResult,
  SearchUsageRow,
} from "./types";

// Canned search results for local runs and tests (SEARCH_FAKE=1, refused in
// production). Real documentation URLs for a few common systems, matched on
// the query text; anything else gets no results, which research reads as
// "no published, documented way to connect found".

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
        "Kitchen equipment suppliers in Hong Kong",
        "Suppliers to restaurants take most orders by phone and WhatsApp."
      ),
    ],
  },
  {
    match: /xero/i,
    results: [
      doc(
        "https://developer.xero.com/documentation/api/accounting/overview",
        "Accounting API overview",
        "The Xero Accounting API exposes invoices, contacts and payments over REST with OAuth 2.0."
      ),
      doc(
        "https://www.xero.com/hk/pricing-plans/",
        "Xero pricing plans",
        "API access is included on every paid plan."
      ),
    ],
  },
  {
    match: /excel|microsoft 365|onedrive|sharepoint/i,
    results: [
      doc(
        "https://learn.microsoft.com/en-us/graph/api/resources/excel",
        "Working with Excel in Microsoft Graph",
        "Use Microsoft Graph to read and write workbooks stored in OneDrive for Business or SharePoint."
      ),
      doc(
        "https://learn.microsoft.com/en-us/graph/auth/auth-concepts",
        "Authentication and authorization basics for Microsoft Graph",
        "Apps get access tokens from the Microsoft identity platform; Microsoft 365 business plans include Graph access."
      ),
    ],
  },
  {
    match: /whatsapp/i,
    results: [
      doc(
        "https://developers.facebook.com/docs/whatsapp/cloud-api/",
        "WhatsApp Cloud API",
        "The official WhatsApp Business Platform Cloud API lets businesses send and receive messages."
      ),
      doc(
        "https://developers.facebook.com/docs/whatsapp/pricing/",
        "WhatsApp Business Platform pricing",
        "Conversations are charged per message category; a WhatsApp Business Account is required."
      ),
    ],
  },
  {
    match: /shopify/i,
    results: [
      doc(
        "https://shopify.dev/docs/api/admin-graphql",
        "Shopify Admin GraphQL API",
        "Read and write orders, products and customers with the Admin API."
      ),
    ],
  },
  {
    match: /google sheets|google workspace/i,
    results: [
      doc(
        "https://developers.google.com/workspace/sheets/api/reference/rest",
        "Google Sheets API reference",
        "Read and write spreadsheet values over REST."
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
