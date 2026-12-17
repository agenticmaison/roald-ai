import { describe, expect, it } from "vitest";
import {
  type Assessed,
  applyGate,
  checkRecord,
  chooseDistinct,
  indexResearch,
  notChosenLines,
  pickIndex,
  rank,
  recordUsable,
} from "./gate";
import type { Candidate, CandidateScore, SystemResearch } from "./schema";
import { completeRecord } from "./test-helpers";

const candidate = (
  id: string,
  overrides: Partial<Candidate> = {}
): Candidate => ({
  id,
  name: `Build ${id}`,
  problem: `problem ${id}`,
  workflow: null,
  helps_decide: false,
  value_type: "time_saved",
  value_number: "hours a week",
  shape: { lives_in: "web", trigger: "upload", output: "list" },
  systems: [],
  grounding: "The user said so.",
  data_assumptions: "One row per order.",
  ...overrides,
});

const s = (score: 1 | 2 | 3 | 4 | 5) => ({ score, reasoning: "Because." });

const scored = (
  id: string,
  overrides: Partial<CandidateScore> = {}
): CandidateScore => ({
  id,
  impact: s(3),
  feasibility: s(4),
  time: s(4),
  feasibility_parts: {
    connections: "-",
    data_readiness: "-",
    staff_change: "-",
  },
  grounding: 3,
  adoption: 3,
  connections_count: 0,
  reads_screens: false,
  logs_in_as_staff: false,
  reads_mailbox: false,
  chat_outside_official_api: false,
  weeks_to_first_result: 2,
  ...overrides,
});

const item = (
  id: string,
  score: Partial<CandidateScore> = {},
  cand: Partial<Candidate> = {}
): Assessed => ({ candidate: candidate(id, cand), score: scored(id, score) });

const xero: SystemResearch = {
  system: "Xero",
  documented: true,
  method: "Xero Accounting API",
  plan_tier: "Any paid plan",
  difficulty: "standard",
  sources: [{ url: "https://developer.xero.com", title: "Xero", shows: "API" }],
  notes: "",
  queries: ["Xero API"],
};
const legacy: SystemResearch = {
  ...xero,
  system: "Legacy POS",
  documented: false,
  sources: [],
};
const research = indexResearch([xero, legacy]);

describe("the record check", () => {
  it("passes a record with the mandate, the number and systems", () => {
    const check = checkRecord(completeRecord());
    expect(recordUsable(check)).toBe(true);
    expect(check.systems).toEqual(["Microsoft 365 Excel"]);
    expect(check.gaps).toEqual([]);
  });

  it("keeps gaps as gaps instead of guessing", () => {
    const record = completeRecord();
    record.mandate.in_their_words = null;
    record.systems = [];
    record.gaps = [{ topic: "Volumes", needed_from_user: "Orders a week" }];
    const check = checkRecord(record);
    expect(recordUsable(check)).toBe(false);
    expect(check.gaps).toEqual([
      "The mandate (why they came) is missing.",
      "No systems were found: a build can only use uploaded files or email.",
      "Volumes: Orders a week",
    ]);
    expect(recordUsable(checkRecord(null))).toBe(false);
  });
});

describe("the feasibility gate", () => {
  const cases: [string, Assessed, string][] = [
    [
      "feasibility 2 or below",
      item("a", { feasibility: s(2) }),
      "Feasibility 2 or below.",
    ],
    [
      "reading screens",
      item("b", { reads_screens: true }),
      "It would read a website's screens.",
    ],
    [
      "logging in as staff",
      item("c", { logs_in_as_staff: true }),
      "It would log in as a staff member.",
    ],
    [
      "reading a mailbox",
      item("d", { reads_mailbox: true }),
      "It would read a mailbox.",
    ],
    [
      "WhatsApp or WeChat outside the official APIs",
      item("e", { chat_outside_official_api: true }),
      "It needs WhatsApp or WeChat outside their official business APIs.",
    ],
    [
      "a system with no documented way to connect",
      item("f", {}, { systems: ["Legacy POS"] }),
      "It connects to a system with no published, documented way to connect (Legacy POS).",
    ],
    [
      "a system never researched",
      item("g", {}, { systems: ["Unknown CRM"] }),
      "It connects to a system with no published, documented way to connect (Unknown CRM).",
    ],
    [
      "more than 4 weeks",
      item("h", { weeks_to_first_result: 6 }),
      "It can't be delivered within 4 weeks.",
    ],
    [
      "time score 1",
      item("i", { time: s(1) }),
      "It can't be delivered within 4 weeks.",
    ],
  ];

  it.each(cases)("drops a candidate for %s", (_label, assessed, line) => {
    const { passed, rejected } = applyGate([assessed, item("ok")], research);
    expect(passed.map((p) => p.candidate.id)).toEqual(["ok"]);
    expect(rejected).toEqual([
      {
        id: assessed.candidate.id,
        name: assessed.candidate.name,
        reason: line,
      },
    ]);
  });

  it("passes a documented system, matched whatever the case or spacing", () => {
    const { passed } = applyGate(
      [item("x", { feasibility: s(3) }, { systems: ["  xero "] })],
      research
    );
    expect(passed).toHaveLength(1);
  });
});

describe("the ranking", () => {
  const ids = (items: Assessed[]) => items.map((i) => i.candidate.id);

  it("puts every workable candidate above unworkable high impact", () => {
    const ranked = rank([
      item("big", { impact: s(5), feasibility: s(2) }),
      item("small", { impact: s(2), feasibility: s(3) }),
    ]);
    expect(ids(ranked)).toEqual(["small", "big"]);
  });

  it("ranks by impact, then grounding, feasibility, adoption, time, then listing order", () => {
    const ranked = rank([
      item("first-listed", { impact: s(3) }),
      item("time", {
        impact: s(3),
        grounding: 4,
        feasibility: s(4),
        adoption: 4,
        time: s(5),
      }),
      item("adoption", {
        impact: s(3),
        grounding: 4,
        feasibility: s(4),
        adoption: 5,
      }),
      item("feasibility", { impact: s(3), grounding: 4, feasibility: s(5) }),
      item("grounding", { impact: s(3), grounding: 5 }),
      item("impact", { impact: s(4) }),
      item("second-listed", { impact: s(3) }),
    ]);
    expect(ids(ranked)).toEqual([
      "impact",
      "grounding",
      "feasibility",
      "adoption",
      "time",
      "first-listed",
      "second-listed",
    ]);
  });

  it("never marks impact down for a simple build: a simple high-impact build ranks first", () => {
    const ranked = rank([
      item("complex", { impact: s(4), connections_count: 3 }),
      item("simple", { impact: s(5), connections_count: 0 }),
    ]);
    expect(ids(ranked)).toEqual(["simple", "complex"]);
  });
});

describe("three different problems and the pick", () => {
  const ranked = [
    item(
      "a",
      { impact: s(5), feasibility: s(3), time: s(3), connections_count: 2 },
      { problem: "Lost orders" }
    ),
    item("b", { impact: s(4) }, { problem: "lost  orders" }),
    item(
      "c",
      { impact: s(4), feasibility: s(5), time: s(5), adoption: 5 },
      { problem: "Late payments" }
    ),
    item("d", { impact: s(3) }, { problem: "Stock" }),
    item("e", { impact: s(2) }, { problem: "Quotes" }),
  ];

  it("chooses the top candidates that solve different problems", () => {
    const chosen = chooseDistinct(ranked, 3);
    expect(chosen.map((c) => c.candidate.id)).toEqual(["a", "c", "d"]);
    expect(notChosenLines(ranked, chosen)).toEqual([
      {
        id: "b",
        name: "Build b",
        reason: "Solves the same problem as Build a, which ranks higher.",
      },
      {
        id: "e",
        name: "Build e",
        reason: "Ranks below the three options proposed.",
      },
    ]);
  });

  it("skips excluded candidates", () => {
    const chosen = chooseDistinct(ranked, 3, new Set(["a"]));
    expect(chosen.map((c) => c.candidate.id)).toEqual(["b", "c", "d"]);
  });

  it("picks the strongest first build, not the biggest prize", () => {
    const chosen = chooseDistinct(ranked, 3);
    expect(pickIndex(chosen)).toBe(1);
  });

  it("breaks a pick tie in favour of the higher-ranked option", () => {
    expect(pickIndex([item("x"), item("y")])).toBe(0);
  });
});
