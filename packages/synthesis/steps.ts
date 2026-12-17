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

/**
 * A rescoping round ("Not right? Tell Roald") reads the feedback instead of
 * mapping the business again: it keeps the round before's map.
 */
export const RESCOPE_STEPS = [
  "record",
  "feedback",
  "candidates",
  "research",
  "score",
  "scopes",
  "price",
] as const;

export type Step =
  | (typeof STEPS)[number]
  | (typeof RESCOPE_STEPS)[number]
  | "done";

/** The steps a round's waiting page shows. */
export const stepsFor = (round: number): readonly Step[] =>
  round > 1 ? RESCOPE_STEPS : STEPS;
