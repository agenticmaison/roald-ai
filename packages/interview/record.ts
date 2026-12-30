import { z } from "zod";

// The interview record: what the interviewer keeps from the interview for
// Sean's proposals. The user sees none of it except through the confirm pass.
// It is rewritten after every user turn by an `interview_record` model call
// with this schema in strict mode, so every field is required (null or an
// empty list when unknown) and no other field is allowed. Nothing in it is a
// guess: what is missing goes in `gaps`.

const text = z.string();
const short = z.string();

export const COVERAGE_KEYS = [
  "mandate",
  "number",
  "workflows",
  "feasibility_facts",
  "confirm_pass",
] as const;

export type CoverageKey = (typeof COVERAGE_KEYS)[number];

const stage = z.strictObject({
  step: short,
  owner: short.nullable(),
  hands_to: short.nullable(),
});

const workflow = z.strictObject({
  name: short,
  area: short.nullable(),
  who_starts_it: short.nullable(),
  stages: z.array(stage),
  where_exceptions_go: text.nullable(),
  what_done_looks_like: text.nullable(),
  where_time_and_money_pile_up: text.nullable(),
  // The facts feasibility and price depend on.
  systems_touched: z.array(short),
  data_location_and_form: text.nullable(),
  who_would_use_a_build: short.nullable(),
  channel: short.nullable(),
  how_often: short.nullable(),
});

const decision = z.strictObject({
  role: short,
  decision: text,
  information_used: text.nullable(),
  decided_by_feel: text.nullable(),
  found_out_too_late: text.nullable(),
  information_lacking: text.nullable(),
});

export const interviewRecordSchema = z.strictObject({
  mandate: z.strictObject({
    // The biggest bottleneck, pain or opportunity, and what a win looks like: in
    // the user's own words.
    in_their_words: text.nullable(),
    biggest_pain_or_opportunity: text.nullable(),
    what_a_win_looks_like: text.nullable(),
    // Non-owners only: what they believe the owner wants, and the gap.
    owner_view: text.nullable(),
    gap_between_views: text.nullable(),
    // What the user offered as evidence when the diagnosis was tested.
    evidence: text.nullable(),
  }),
  number: z.strictObject({
    kind: z.enum(["annual_revenue", "operating_number"]).nullable(),
    // As the user said it, e.g. "about HK$12M a year" or "40 quotes a week".
    value_as_stated: short.nullable(),
    // What the number counts when it is an operating number.
    label: short.nullable(),
  }),
  workflows: z.array(workflow),
  decisions: z.array(decision),
  terms: z.array(z.strictObject({ term: short, meaning: text })),
  systems: z.array(
    z.strictObject({
      name: short,
      plan_or_edition: short.nullable(),
      used_for: text.nullable(),
    })
  ),
  data: z.array(
    z.strictObject({
      what: short,
      where: short.nullable(),
      form: short.nullable(),
    })
  ),
  channels: z.array(z.strictObject({ name: short, used_for: text.nullable() })),
  // Needed from the user, never filled with a guess.
  gaps: z.array(z.strictObject({ topic: short, needed_from_user: text })),
  contradictions: z.array(
    z.strictObject({
      statement: text,
      conflicts_with: text,
      settled: z.boolean(),
    })
  ),
  // From the sweep near the end: opportunities the user didn't name.
  unnamed_opportunities: z.array(text),
  coverage: z.strictObject({
    mandate: z.boolean(),
    number: z.boolean(),
    workflows: z.boolean(),
    feasibility_facts: z.boolean(),
    // True only once the user has confirmed the interviewer's playback.
    confirm_pass: z.boolean(),
  }),
  // Stage 1 counts interviews with a need that depends on WhatsApp or WeChat.
  needs_whatsapp_or_wechat: z.boolean(),
});

export type InterviewRecord = z.infer<typeof interviewRecordSchema>;

export const emptyRecord = (): InterviewRecord => ({
  mandate: {
    in_their_words: null,
    biggest_pain_or_opportunity: null,
    what_a_win_looks_like: null,
    owner_view: null,
    gap_between_views: null,
    evidence: null,
  },
  number: { kind: null, value_as_stated: null, label: null },
  workflows: [],
  decisions: [],
  terms: [],
  systems: [],
  data: [],
  channels: [],
  gaps: [],
  contradictions: [],
  unnamed_opportunities: [],
  coverage: {
    mandate: false,
    number: false,
    workflows: false,
    feasibility_facts: false,
    confirm_pass: false,
  },
  needs_whatsapp_or_wechat: false,
});

/** Reads a stored record; anything that doesn't parse counts as empty. */
export const parseRecord = (value: unknown): InterviewRecord => {
  const parsed = interviewRecordSchema.safeParse(value);
  return parsed.success ? parsed.data : emptyRecord();
};

export type Coverage = Record<CoverageKey, boolean>;

export type Workflow = InterviewRecord["workflows"][number];

export type Decision = InterviewRecord["decisions"][number];

type WorkflowFact = readonly [keyof Workflow, string];

/**
 * Load-bearing facts every recorded workflow needs, with the words the interviewer sees
 * for them. Obvious or premature fields (`what_done_looks_like`,
 * `who_would_use_a_build`, `channel`) stay in the schema so the note-taker can
 * capture them when stated or implied, without blocking completion.
 */
const WORKFLOW_FACTS: readonly WorkflowFact[] = [
  ["who_starts_it", "who starts it"],
  ["stages", "the handoffs"],
  ["where_exceptions_go", "where exceptions go"],
];

const FEASIBILITY_FACTS: readonly WorkflowFact[] = [
  ["systems_touched", "the systems it touches"],
  ["data_location_and_form", "where the data lives and in what form"],
  ["how_often", "how often it happens"],
];

const isBlank = (value: string | null): boolean => !value?.trim();

/** A stage says what happens, and who does it or gets it next. */
const isStageKnown = (stage: Workflow["stages"][number]): boolean =>
  !(isBlank(stage.step) || (isBlank(stage.owner) && isBlank(stage.hands_to)));

/** A decision names who decides, what they decide, and at least one basis or blind spot. */
const isDecisionKnown = (item: Decision): boolean =>
  !(
    isBlank(item.role) ||
    isBlank(item.decision) ||
    (isBlank(item.information_used) &&
      isBlank(item.decided_by_feel) &&
      isBlank(item.found_out_too_late) &&
      isBlank(item.information_lacking))
  );

/** Nothing usable in it. Every stage has to be known, but any one system is enough. */
const isMissing = (
  field: keyof Workflow,
  value: Workflow[keyof Workflow]
): boolean => {
  if (field === "stages") {
    const stages = value as Workflow["stages"];
    return stages.length === 0 || !stages.every(isStageKnown);
  }
  return Array.isArray(value)
    ? (value as string[]).every(isBlank)
    : isBlank(value);
};

/**
 * What is missing for the workflows (including decisions) or the feasibility
 * facts; empty when every load-bearing fact is covered. The prompt and the end
 * conditions both read this, so the interviewer knows exactly what still blocks the
 * Finish button.
 */
export const missingFacts = (
  key: "workflows" | "feasibility_facts",
  record: InterviewRecord
): string[] => {
  if (record.workflows.length === 0) {
    return ["no workflow recorded yet"];
  }
  const facts = key === "workflows" ? WORKFLOW_FACTS : FEASIBILITY_FACTS;
  const gaps = record.workflows.flatMap((workflow) => {
    const missing = facts
      .filter(([field]) => isMissing(field, workflow[field]))
      .map(([, label]) => label);
    return missing.length > 0
      ? [`"${workflow.name}": ${missing.join(", ")}`]
      : [];
  });
  if (key === "workflows" && !record.decisions.some(isDecisionKnown)) {
    gaps.push("key decisions and information gaps");
  }
  return gaps;
};

/**
 * Which of the five end conditions are covered. The model's flags are
 * checked against the record itself, so a flag without the facts behind it
 * does not count: no mandate text, no pinned number, no workflow, a workflow
 * missing a load-bearing fact, or no substantive decision / intelligence gap
 * recorded. Workflows and feasibility facts are read from the record alone:
 * once every load-bearing fact and at least one substantive decision are
 * filled in, a stray false flag must not hold the interview open. The confirm
 * pass counts only once the other four are covered.
 */
export const coverageOf = (record: InterviewRecord): Coverage => {
  const flags = record.coverage;
  const mandate = flags.mandate && !isBlank(record.mandate.in_their_words);
  const number =
    flags.number &&
    record.number.kind !== null &&
    !isBlank(record.number.value_as_stated);
  const workflows = missingFacts("workflows", record).length === 0;
  const feasibility = missingFacts("feasibility_facts", record).length === 0;
  const confirm =
    flags.confirm_pass && mandate && number && workflows && feasibility;
  return {
    mandate,
    number,
    workflows,
    feasibility_facts: feasibility,
    confirm_pass: confirm,
  };
};

export const coveredCount = (coverage: Coverage): number =>
  COVERAGE_KEYS.filter((key) => coverage[key]).length;

export const isComplete = (coverage: Coverage): boolean =>
  coveredCount(coverage) === COVERAGE_KEYS.length;

/** Everything but the confirm pass is covered: the interview is near its end. */
export const readyToConfirm = (coverage: Coverage): boolean =>
  COVERAGE_KEYS.every((key) => key === "confirm_pass" || coverage[key]);
