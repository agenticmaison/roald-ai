import type { InterviewRecord } from "@repo/interview/record";
import type { Candidate, CandidateScore, SystemResearch } from "./schema";

// The rules synthesis applies in code, so they are the same every time and
// can be tested: the record check, the feasibility gate, the ranking, the
// choice of three options that solve different problems, and Roald's pick.

/** Weeks: a candidate that can't show a first result within this is dropped. */
export const MAX_WEEKS = 4;
/** Feasibility at or below this is dropped. */
export const MIN_FEASIBILITY_DROPPED = 2;

/** Same name whatever the case, spacing or width. */
export const normalise = (value: string): string =>
  value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

// ---------------------------------------------------------- step 1: the record

export interface RecordCheck {
  /** What is missing. A gap stays a gap: it is never filled with a guess. */
  gaps: string[];
  mandate: boolean;
  number: boolean;
  systems: string[];
}

/** What the notes write when the user has none, or doesn't know. */
const NO_SYSTEM = new Set(["none", "unknown"]);

export const checkRecord = (record: InterviewRecord | null): RecordCheck => {
  if (!record) {
    return {
      mandate: false,
      number: false,
      systems: [],
      gaps: ["The interview record is missing."],
    };
  }
  const systems = [
    ...new Map(
      [
        ...record.systems.map((s) => s.name),
        ...record.workflows.flatMap((w) => w.systems_touched),
      ]
        .filter((name) => name.trim() && !NO_SYSTEM.has(normalise(name)))
        .map((name) => [normalise(name), name.trim()])
    ).values(),
  ];
  const mandate = Boolean(record.mandate.in_their_words?.trim());
  const number = Boolean(record.number.value_as_stated?.trim());
  const gaps = [
    ...(mandate ? [] : ["The mandate (why they came) is missing."]),
    ...(number ? [] : ["The pinned number is missing."]),
    ...(systems.length > 0
      ? []
      : [
          "No systems were found: a build can only use uploaded files or email.",
        ]),
    ...record.gaps.map((g) => `${g.topic}: ${g.needed_from_user}`),
  ];
  return { mandate, number, systems, gaps };
};

/** Synthesis can't run without the mandate and the number. */
export const recordUsable = (check: RecordCheck): boolean =>
  check.mandate && check.number;

// ------------------------------------------------------- step 7: the gate

export type GateReason =
  | "feasibility"
  | "reads_screens"
  | "logs_in_as_staff"
  | "reads_mailbox"
  | "chat_outside_official_api"
  | "undocumented_system"
  | "over_four_weeks"
  | "over_cap";

export const GATE_LINES: Record<GateReason, string> = {
  feasibility: "Feasibility 2 or below.",
  reads_screens: "It would read a website's screens.",
  logs_in_as_staff: "It would log in as a staff member.",
  reads_mailbox: "It would read a mailbox.",
  chat_outside_official_api:
    "It needs WhatsApp or WeChat outside their official business APIs.",
  undocumented_system:
    "It connects to a system with no published, documented way to connect",
  over_four_weeks: "It can't be delivered within 4 weeks.",
  over_cap:
    "Its original price is above the cap even after proposing a smaller first build.",
};

export interface Assessed {
  candidate: Candidate;
  score: CandidateScore;
}

export interface Rejected {
  /**
   * For the reviewer: a score that looks wrong against the rubric. The
   * score still stands; code never overrides it.
   */
  flag?: string;
  id: string;
  name: string;
  reason: string;
}

/** Research looked up by normalised system name. */
export type ResearchIndex = Map<string, SystemResearch>;

export const indexResearch = (research: SystemResearch[]): ResearchIndex =>
  new Map(research.map((r) => [normalise(r.system), r]));

/** The first rule a candidate breaks, or null when it passes. */
export const gateReason = (
  { candidate, score }: Assessed,
  research: ResearchIndex
): { reason: GateReason; detail?: string } | null => {
  if (score.feasibility.score <= MIN_FEASIBILITY_DROPPED) {
    return { reason: "feasibility" };
  }
  if (score.reads_screens) {
    return { reason: "reads_screens" };
  }
  if (score.logs_in_as_staff) {
    return { reason: "logs_in_as_staff" };
  }
  if (score.reads_mailbox) {
    return { reason: "reads_mailbox" };
  }
  if (score.chat_outside_official_api) {
    return { reason: "chat_outside_official_api" };
  }
  const undocumented = candidate.systems.find(
    (system) => !research.get(normalise(system))?.documented
  );
  if (undocumented !== undefined) {
    return { reason: "undocumented_system", detail: undocumented };
  }
  if (score.weeks_to_first_result > MAX_WEEKS || score.time.score === 1) {
    return { reason: "over_four_weeks" };
  }
  return null;
};

export const rejectLine = (reason: GateReason, detail?: string): string =>
  detail ? `${GATE_LINES[reason]} (${detail}).` : GATE_LINES[reason];

/**
 * A sanity check on a low feasibility score. The rubric puts one documented
 * connection at 3: only data that doesn't exist, an undocumented system or
 * heavy staff change should push a candidate to 2 or below. So a score of 2
 * or below where every system the candidate connects to is documented, and
 * the scorer names no data or adoption problem, is flagged for the
 * reviewer. The score itself stands.
 */
export const feasibilityFlag = (
  { candidate, score }: Assessed,
  research: ResearchIndex
): string | null => {
  if (score.feasibility.score > MIN_FEASIBILITY_DROPPED) {
    return null;
  }
  const allDocumented = candidate.systems.every(
    (system) => research.get(normalise(system))?.documented === true
  );
  // Scores saved before these fields existed count as naming no problem.
  const namesProblem =
    score.data_problem === true ||
    score.heavy_staff_change === true ||
    score.adoption <= 2;
  if (!allDocumented || namesProblem) {
    return null;
  }
  return `Check the score: feasibility ${score.feasibility.score} although every connection is documented and the scorer names no data or adoption problem (the rubric puts one documented connection at 3).`;
};

export interface GateResult {
  /** Candidates whose low feasibility score looks wrong, for the reviewer. */
  flagged: Rejected[];
  passed: Assessed[];
  rejected: Rejected[];
}

/** Splits candidates into those that pass the gate and one line per rejection. */
export const applyGate = (
  assessed: Assessed[],
  research: ResearchIndex
): GateResult => {
  const passed: Assessed[] = [];
  const rejected: Rejected[] = [];
  const flagged: Rejected[] = [];
  for (const item of assessed) {
    const broken = gateReason(item, research);
    if (broken) {
      const flag = feasibilityFlag(item, research);
      const line: Rejected = {
        id: item.candidate.id,
        name: item.candidate.name,
        reason: rejectLine(broken.reason, broken.detail),
        ...(flag ? { flag } : {}),
      };
      rejected.push(line);
      if (flag) {
        flagged.push(line);
      }
    } else {
      passed.push(item);
    }
  }
  return { passed, rejected, flagged };
};

// ------------------------------------------------------- step 8: the ranking

/** Feasibility 3 or more: something Roald could actually build. */
export const workable = (item: Assessed): boolean =>
  item.score.feasibility.score > MIN_FEASIBILITY_DROPPED;

/**
 * An order of what to do first. Workable candidates come before any that
 * aren't, however high their impact. Then impact; ties go to grounding in
 * what the user said, then feasibility, then adoption, then time, then the
 * order the candidates were listed in.
 */
export const rank = (items: Assessed[]): Assessed[] => {
  const keys = (item: Assessed) => [
    workable(item) ? 1 : 0,
    item.score.impact.score,
    item.score.grounding,
    item.score.feasibility.score,
    item.score.adoption,
    item.score.time.score,
  ];
  return items
    .map((item, index) => ({ item, index, key: keys(item) }))
    .sort((a, b) => {
      for (let i = 0; i < a.key.length; i++) {
        const diff = (b.key[i] as number) - (a.key[i] as number);
        if (diff !== 0) {
          return diff;
        }
      }
      return a.index - b.index;
    })
    .map(({ item }) => item);
};

// ---------------------------------------------- step 9: three different problems

/**
 * The first candidates in ranked order that each solve a different problem.
 * `exclude` holds ids already ruled out (e.g. over the price cap).
 */
export const chooseDistinct = (
  ranked: Assessed[],
  count: number,
  exclude: ReadonlySet<string> = new Set(),
  /** Normalised problems already solved, e.g. by options kept from before. */
  taken: ReadonlySet<string> = new Set()
): Assessed[] => {
  const chosen: Assessed[] = [];
  const problems = new Set<string>(taken);
  for (const item of ranked) {
    if (chosen.length === count) {
      break;
    }
    const problem = normalise(item.candidate.problem);
    if (exclude.has(item.candidate.id) || problems.has(problem)) {
      continue;
    }
    problems.add(problem);
    chosen.push(item);
  }
  return chosen;
};

/** One line for each ranked candidate that wasn't chosen. */
export const notChosenLines = (
  ranked: Assessed[],
  chosen: Assessed[],
  exclude: ReadonlySet<string> = new Set(),
  /** Option names by normalised problem, for options kept from before. */
  kept: ReadonlyMap<string, string> = new Map()
): Rejected[] => {
  const chosenIds = new Set(chosen.map((c) => c.candidate.id));
  const byProblem = new Map([
    ...kept,
    ...chosen.map(
      (c) => [normalise(c.candidate.problem), c.candidate.name] as const
    ),
  ]);
  return ranked
    .filter(
      (item) =>
        !(chosenIds.has(item.candidate.id) || exclude.has(item.candidate.id))
    )
    .map((item) => {
      const same = byProblem.get(normalise(item.candidate.problem));
      return {
        id: item.candidate.id,
        name: item.candidate.name,
        reason: same
          ? `Solves the same problem as ${same}, which ranks higher.`
          : "Ranks below the three options proposed.",
      };
    });
};

/**
 * Roald's pick: the strongest first build — meaningfully high impact paired
 * with clean feasibility, easy adoption and fast proof. Weighting impact by 2
 * prevents trivial 0-connection toys from beating genuinely valuable builds.
 * Ties go to the higher-ranked option. Returns an index.
 */
export const pickStrength = ({ score }: Assessed): number =>
  score.impact.score * 2 +
  score.feasibility.score +
  score.time.score +
  score.adoption -
  Math.max(0, score.connections_count - 1);

export const pickIndex = (chosen: Assessed[]): number => {
  const strength = pickStrength;
  let best = 0;
  for (let i = 1; i < chosen.length; i++) {
    if (strength(chosen[i] as Assessed) > strength(chosen[best] as Assessed)) {
      best = i;
    }
  }
  return best;
};
