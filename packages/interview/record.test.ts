import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  coverageOf,
  coveredCount,
  emptyRecord,
  interviewRecordSchema,
  isComplete,
  missingFacts,
  parseRecord,
  readyToConfirm,
  type Workflow,
} from "./record";
import { fullRecord, workflow } from "./test-helpers";

interface Node {
  additionalProperties?: boolean;
  anyOf?: Node[];
  items?: Node;
  properties?: Record<string, Node>;
  required?: string[];
  type?: string | string[];
}

const objects = (node: Node, path = "$"): [string, Node][] => {
  const found: [string, Node][] = [];
  const isObject =
    node.type === "object" ||
    (Array.isArray(node.type) && node.type.includes("object"));
  if (isObject) {
    found.push([path, node]);
  }
  for (const [key, child] of Object.entries(node.properties ?? {})) {
    found.push(...objects(child, `${path}.${key}`));
  }
  if (node.items) {
    found.push(...objects(node.items, `${path}[]`));
  }
  for (const option of node.anyOf ?? []) {
    found.push(...objects(option, path));
  }
  return found;
};

describe("interview record schema", () => {
  it("is strict: every object closes its properties and requires them all", () => {
    const schema = z.toJSONSchema(interviewRecordSchema) as Node;
    const all = objects(schema);
    expect(all.length).toBeGreaterThan(10);
    for (const [path, node] of all) {
      expect(node.additionalProperties, path).toBe(false);
      expect([...(node.required ?? [])].sort(), path).toEqual(
        Object.keys(node.properties ?? {}).sort()
      );
    }
  });

  it("accepts the empty record and a full one", () => {
    expect(interviewRecordSchema.safeParse(emptyRecord()).success).toBe(true);
    expect(interviewRecordSchema.safeParse(fullRecord()).success).toBe(true);
  });

  it("rejects extra and missing fields", () => {
    const extra = { ...emptyRecord(), guess: "HK$10M" };
    expect(interviewRecordSchema.safeParse(extra).success).toBe(false);
    const nested = emptyRecord() as unknown as {
      number: Record<string, unknown>;
    };
    nested.number.estimate = 1;
    expect(interviewRecordSchema.safeParse(nested).success).toBe(false);
    const { gaps: _gaps, ...missing } = emptyRecord();
    expect(interviewRecordSchema.safeParse(missing).success).toBe(false);
  });

  it("rejects a number kind outside the two allowed", () => {
    const record = emptyRecord() as unknown as {
      number: { kind: string };
    };
    record.number.kind = "estimate";
    expect(interviewRecordSchema.safeParse(record).success).toBe(false);
  });

  it("reads anything unparseable as the empty record", () => {
    expect(parseRecord({ nope: true })).toEqual(emptyRecord());
    expect(parseRecord(null)).toEqual(emptyRecord());
  });
});

describe("coverage", () => {
  it("counts the five end conditions", () => {
    const record = fullRecord();
    expect(coveredCount(coverageOf(record))).toBe(5);
    expect(isComplete(coverageOf(record))).toBe(true);
    expect(coveredCount(coverageOf(emptyRecord()))).toBe(0);
  });

  it("does not count a flag without the facts behind it", () => {
    const record = emptyRecord();
    record.coverage = { ...fullRecord().coverage };
    const coverage = coverageOf(record);
    expect(coverage).toEqual({
      mandate: false,
      number: false,
      workflows: false,
      feasibility_facts: false,
      confirm_pass: false,
    });
  });

  it("needs a pinned number, never a missing one", () => {
    const record = fullRecord();
    record.number.value_as_stated = null;
    expect(coverageOf(record).number).toBe(false);
    expect(coverageOf(record).confirm_pass).toBe(false);
    expect(coveredCount(coverageOf(record))).toBe(3);
  });

  const UNANSWERED: [keyof Workflow, "workflows" | "feasibility_facts"][] = [
    ["who_starts_it", "workflows"],
    ["stages", "workflows"],
    ["where_exceptions_go", "workflows"],
    ["what_done_looks_like", "workflows"],
    ["systems_touched", "feasibility_facts"],
    ["data_location_and_form", "feasibility_facts"],
    ["who_would_use_a_build", "feasibility_facts"],
    ["channel", "feasibility_facts"],
    ["how_often", "feasibility_facts"],
  ];

  it.each(UNANSWERED)("needs %s, whatever the flags say", (field, item) => {
    const record = fullRecord();
    const list = field === "stages" || field === "systems_touched";
    record.workflows = [workflow({ [field]: list ? [] : null })];
    expect(coverageOf(record)[item]).toBe(false);
    expect(readyToConfirm(coverageOf(record))).toBe(false);
    expect(isComplete(coverageOf(record))).toBe(false);
    expect(missingFacts(item, record)).toHaveLength(1);
  });

  it("needs the facts for every workflow, not only the first", () => {
    const record = fullRecord();
    record.workflows.push(
      workflow({ name: "Payment chasing", channel: null, how_often: " " })
    );
    expect(coverageOf(record).workflows).toBe(true);
    expect(coverageOf(record).feasibility_facts).toBe(false);
    expect(missingFacts("feasibility_facts", record)).toEqual([
      '"Payment chasing": the channel, how often it happens',
    ]);
  });

  it("doesn't count a list of blanks as an answer", () => {
    const record = fullRecord();
    record.workflows = [
      workflow({
        stages: [{ step: " ", owner: null, hands_to: null }],
        systems_touched: [""],
      }),
    ];
    expect(missingFacts("workflows", record)).toEqual([
      '"Order taking": the handoffs',
    ]);
    expect(coverageOf(record).feasibility_facts).toBe(false);
  });

  it("needs to know who does a stage or gets it next", () => {
    const record = fullRecord();
    const step = "Review invoice";
    record.workflows = [
      workflow({ stages: [{ step, owner: null, hands_to: null }] }),
    ];
    expect(coverageOf(record).workflows).toBe(false);
    record.workflows = [
      workflow({ stages: [{ step, owner: "Mei", hands_to: null }] }),
    ];
    expect(coverageOf(record).workflows).toBe(true);
    // One known stage doesn't hide another that isn't.
    record.workflows[0]?.stages.push({ step, owner: null, hands_to: " " });
    expect(coverageOf(record).workflows).toBe(false);
  });

  it("doesn't count a blank mandate or number, which synthesis refuses", () => {
    const record = fullRecord();
    record.mandate.in_their_words = " ";
    expect(coverageOf(record).mandate).toBe(false);
    const other = fullRecord();
    other.number.value_as_stated = " ";
    expect(coverageOf(other).number).toBe(false);
  });

  it("takes answered unknowns, even when the model's flag lags", () => {
    const record = fullRecord();
    record.workflows = [
      workflow({
        systems_touched: ["None"],
        how_often: "The user doesn't know",
      }),
    ];
    record.coverage.feasibility_facts = false;
    expect(isComplete(coverageOf(record))).toBe(true);
  });

  it("is ready to confirm once only the confirm pass is left", () => {
    const record = fullRecord();
    record.coverage.confirm_pass = false;
    expect(readyToConfirm(coverageOf(record))).toBe(true);
    expect(isComplete(coverageOf(record))).toBe(false);
  });

  it("counts the confirm pass only after the other four", () => {
    const record = fullRecord();
    record.coverage.workflows = false;
    expect(coverageOf(record).confirm_pass).toBe(false);
    expect(coveredCount(coverageOf(record))).toBe(3);
  });
});
