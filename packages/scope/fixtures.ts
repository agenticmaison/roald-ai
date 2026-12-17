import type { Check, Connection, Scope } from "./schema.ts";

export const xero: Connection = {
  system: "Xero",
  purpose: "Mark invoices as paid.",
  method: "Xero Accounting API (OAuth 2.0)",
  planTier: "Any paid plan",
  sourceUrls: [
    "https://developer.xero.com/documentation/api/accounting/overview",
  ],
  difficulty: "standard",
};

export const shopify: Connection = {
  system: "Shopify",
  purpose: "Read orders.",
  method: "Shopify Admin GraphQL API",
  planTier: "Basic or above",
  sourceUrls: ["https://shopify.dev/docs/api/admin-graphql"],
  difficulty: "standard",
};

export const checks = (count: number): Check[] =>
  Array.from({ length: count }, (_, i) => ({
    description: `Check ${i + 1} visibly happens.`,
    assumption: "The statement has one row per payment.",
  }));

/** Two standard connections, two data sources, one role, web and email: HK$28,000. */
export const sampleScope: Scope = {
  name: "Payment matcher",
  whatItDoes: "Matches bank payments to open invoices.",
  whatItChanges: "Invoices are marked paid the same day.",
  pricingInputs: {
    connections: [xero, shopify],
    dataSources: [
      { name: "Bank statement CSV", description: "Daily export from HSBC." },
      { name: "Remittance emails", description: "Forwarded by customers." },
    ],
    userRoles: [{ name: "Accounts clerk", description: "Reviews matches." }],
    channels: ["web", "email"],
  },
  sampleFiles: [
    { name: "Last month's bank statement", description: "CSV export." },
  ],
  checks: checks(5),
  trial: { days: 30, reason: "Covers one month-end." },
  deliveryDate: "2027-01-15",
  wontDo: ["Chase unpaid invoices."],
  review: {
    scores: {
      impact: { score: 4, reasoning: "Saves the clerk a day a week." },
      feasibility: { score: 5, reasoning: "Both APIs are well documented." },
      time: { score: 4, reasoning: "Two weeks." },
    },
    valueType: "time_saved",
    metric: {
      measure: "Hours per month spent matching payments",
      baseline: "32",
      expected: "4",
    },
  },
};
