// The steps the waiting page shows, in order. No imports: safe in the browser.
export const STEPS = [
  "record",
  "map",
  "candidates",
  "research",
  "score",
  "scopes",
  "price",
] as const;

export type Step = (typeof STEPS)[number] | "done";
