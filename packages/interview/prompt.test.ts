import { describe, expect, it } from "vitest";
import {
  type BusinessFacts,
  buildRecordMessages,
  buildSystemPrompt,
  buildTurnMessages,
  CLOSE_NOW,
  HOW_WE_ASK,
  LANGUAGE_RULE,
  MIRROR_RULE,
  NO_GUESSED_NUMBERS,
  openingBrief,
  type PromptInput,
  QUESTION_BANK_RULE,
  TRANSCRIPT_END,
  TRANSCRIPT_START,
  WHAT_WE_COVER,
} from "./prompt";
import { emptyRecord } from "./record";
import { fullRecord, workflow } from "./test-helpers";

const business: BusinessFacts = {
  name: "Acme Trading",
  description: null,
  website: "acme.com.hk",
  staffCount: "6-20",
  role: "owner",
  roleOther: null,
};

const input = (overrides: Partial<PromptInput> = {}): PromptInput => ({
  business,
  locale: "en",
  questionBank: null,
  record: emptyRecord(),
  recordCurrent: true,
  task: "reply",
  transcript: [
    {
      role: "interviewer",
      content: "Where is the biggest bottleneck in how Acme runs today?",
    },
    { role: "user", content: "Orders get lost." },
  ],
  websiteSummary: "Acme sells kitchen tools to restaurants.",
  ...overrides,
});

describe("the interviewer's system prompt", () => {
  it("contains every method rule and every item to cover, in order", () => {
    const prompt = buildSystemPrompt(input());
    for (const rule of HOW_WE_ASK) {
      expect(prompt).toContain(rule);
    }
    let last = -1;
    for (const item of WHAT_WE_COVER) {
      const at = prompt.indexOf(item);
      expect(at).toBeGreaterThan(last);
      last = at;
    }
    expect(prompt).toContain("Ask one question at a time");
    expect(prompt).toContain("Never quote a price");
    expect(prompt).toContain("Never invent or estimate one");
    expect(prompt).toContain(NO_GUESSED_NUMBERS);
    expect(prompt).toContain("Never ask a question whose answer is obvious");
    expect(prompt).toContain("sharp analyst on tap");
    expect(prompt).toContain("hypothesis to test");
  });

  it("gives the interviewer the question bank as a guide, only when there is one", () => {
    expect(buildSystemPrompt(input())).not.toContain("Question bank");
    const prompt = buildSystemPrompt(
      input({ questionBank: "- Who chases late deliveries?" })
    );
    expect(prompt).toContain(QUESTION_BANK_RULE);
    expect(prompt).toContain("- Who chases late deliveries?");
  });

  it("tells the interviewer the language and to mirror a switch", () => {
    const en = buildSystemPrompt(input());
    expect(en).toContain(LANGUAGE_RULE.en);
    expect(en).toContain(MIRROR_RULE);
    const zh = buildSystemPrompt(input({ locale: "zh-Hant" }));
    expect(zh).toContain(LANGUAGE_RULE["zh-Hant"]);
    expect(zh).toContain("Traditional Chinese");
    expect(zh).toContain(MIRROR_RULE);
    expect(zh).not.toContain(LANGUAGE_RULE.en);
  });

  it("includes the current record, coverage, known facts and website", () => {
    const record = emptyRecord();
    record.mandate.in_their_words = "Stop losing WhatsApp orders";
    record.coverage.mandate = true;
    const prompt = buildSystemPrompt(input({ record }));
    expect(prompt).toContain(JSON.stringify(record));
    expect(prompt).toContain("- the mandate: covered");
    expect(prompt).toContain("- the number: NOT covered yet");
    expect(prompt).toContain("Business name: Acme Trading");
    expect(prompt).toContain("Acme sells kitchen tools to restaurants.");
  });

  it("has the interviewer ask for the role and team size the operator left blank", () => {
    const prompt = buildSystemPrompt(
      input({ business: { ...business, role: null, staffCount: null } })
    );
    expect(prompt).toContain(
      "The user's role is not known. Ask early in the interview what their role is and what part of the business they look after."
    );
    expect(prompt).toContain("Staff: not known.");
    expect(prompt).toContain("if the user turns out not to be the owner");
    expect(buildSystemPrompt(input())).not.toContain("Two views");
  });

  it("tells the interviewer what is still missing as a compass, so it doesn't close early", () => {
    const record = emptyRecord();
    expect(buildSystemPrompt(input({ record }))).toContain(
      "- the workflows and decisions in the areas they named: NOT covered yet (still missing: no workflow recorded yet)"
    );
    record.workflows.push({
      name: "Night orders",
      area: "orders",
      who_starts_it: "Restaurants, on WhatsApp",
      stages: [],
      where_exceptions_go: null,
      what_done_looks_like: null,
      where_time_and_money_pile_up: null,
      systems_touched: ["Google Sheets"],
      data_location_and_form: null,
      who_would_use_a_build: null,
      channel: null,
      how_often: "Nightly",
    });
    const prompt = buildSystemPrompt(input({ record, task: "reply" }));
    const coverageAndNow = prompt.slice(prompt.indexOf("## Coverage so far"));
    expect(coverageAndNow).toContain(
      '(still missing: "Night orders": the handoffs, where exceptions go; key decisions and information gaps)'
    );
    expect(coverageAndNow).toContain(
      '(still missing: "Night orders": where the data lives and in what form)'
    );
    expect(coverageAndNow).not.toContain('what "done" looks like');
    expect(coverageAndNow).not.toContain("who would use a build");
    expect(coverageAndNow).not.toContain("the channel");
    expect(coverageAndNow).toContain(
      "- the confirm pass (playback confirmed by the user): NOT covered yet (still missing: the user has not confirmed your playback)"
    );
    expect(coverageAndNow).toContain(
      "Still open (compass, not a rigid script):"
    );
    expect(coverageAndNow).toContain("notes can lag one turn behind");
    expect(coverageAndNow).not.toContain("ask about the first of these now");
    expect(coverageAndNow).toContain("The interview is NOT over");
    expect(coverageAndNow).not.toContain(CLOSE_NOW);
  });

  it("names what a workflow is missing even when the flags say covered", () => {
    const record = fullRecord();
    record.workflows.push(workflow({ name: "Night orders", stages: [] }));
    const prompt = buildSystemPrompt(input({ record }));
    expect(prompt).toContain('"Night orders": the handoffs');
    expect(prompt).toContain("The interview is NOT over");
    expect(prompt).not.toContain(CLOSE_NOW);
  });

  it("lets the interviewer close only when all five are covered and saved", () => {
    const done = buildSystemPrompt(input({ record: fullRecord() }));
    expect(done).toContain(CLOSE_NOW);
    expect(done).not.toContain("The interview is NOT over");
    expect(done).not.toContain("exactly one question");

    const behind = buildSystemPrompt(
      input({ record: fullRecord(), recordCurrent: false })
    );
    expect(behind).not.toContain(CLOSE_NOW);
    expect(behind).toContain("The interview is NOT over");

    const unconfirmed = fullRecord();
    unconfirmed.coverage.confirm_pass = false;
    const prompt = buildSystemPrompt(input({ record: unconfirmed }));
    expect(prompt).not.toContain(CLOSE_NOW);
    expect(prompt).toContain("ask them to confirm once more");
  });

  it("always gives the interviewer something to ask when decisions are still missing", () => {
    const record = fullRecord();
    record.decisions = [];
    expect(buildSystemPrompt(input({ record }))).toContain(
      "key decisions and information gaps"
    );
  });

  it("says when the website couldn't be read", () => {
    const prompt = buildSystemPrompt(
      input({ websiteSummary: null, task: "opening", transcript: [] })
    );
    expect(prompt).toContain("The website could not be read");
    expect(prompt).toContain("TASK: opening");
  });

  it("asks non-owners (and unknown roles) for both views of the mandate, never owners", () => {
    const owner = buildSystemPrompt(input());
    expect(owner).not.toContain("Two views of the mandate");

    for (const role of ["department_head", "other", null] as const) {
      const prompt = buildSystemPrompt(
        input({
          business: {
            ...business,
            role,
            roleOther: role === "other" ? "Operations lead" : null,
          },
        })
      );
      expect(prompt).toContain("Two views of the mandate");
      expect(prompt).toContain("what they believe the owner cares most about");
      expect(prompt).toContain("note that without pushing");
      expect(prompt).toContain("before you move on to the number");
    }
  });

  it("tailors the opening brief to the user's role and never asks why they came", () => {
    const owner = buildSystemPrompt(
      input({ task: "opening", transcript: [], business })
    );
    expect(owner).toContain(openingBrief(business));
    expect(owner).toContain(
      "where the biggest bottleneck, pain, or opportunity sits in how the business runs today"
    );
    expect(owner).toContain("Strictly one question only");
    expect(owner).toContain(
      "brand name naturally without pointing out the mismatch"
    );

    const headBusiness: BusinessFacts = {
      ...business,
      role: "department_head",
    };
    const head = buildSystemPrompt(
      input({ task: "opening", transcript: [], business: headBusiness })
    );
    expect(head).toContain(openingBrief(headBusiness));
    expect(head).toContain("part of the business they handle");
    expect(head).toContain("Do not assume they run the whole business.");

    const otherBusiness: BusinessFacts = {
      ...business,
      role: "other",
      roleOther: "Operations Coordinator",
    };
    const other = buildSystemPrompt(
      input({ task: "opening", transcript: [], business: otherBusiness })
    );
    expect(other).toContain(openingBrief(otherBusiness));
    expect(other).toContain("Operations Coordinator");
    expect(other).toContain("part of the business they handle");
    expect(other).toContain("Do not assume they run the whole business.");

    const otherUnnamed = openingBrief({
      ...business,
      role: "other",
      roleOther: null,
    });
    expect(otherUnnamed).toContain("part of the business they handle");
    expect(otherUnnamed).not.toContain("referencing their role as");

    const unknownBusiness: BusinessFacts = { ...business, role: null };
    const unknown = buildSystemPrompt(
      input({ task: "opening", transcript: [], business: unknownBusiness })
    );
    expect(unknown).toContain(openingBrief(unknownBusiness));
    expect(unknown).toContain("what their role is in the business");
    expect(unknown).toContain("Do not assume they own or run the business.");

    for (const text of [owner, head, other, unknown]) {
      const lower = text.toLowerCase();
      expect(lower).not.toContain("why they came");
      expect(lower).not.toContain("why did you come");
      expect(lower).not.toContain("why the user came");
    }
  });
});

describe("turn messages", () => {
  it("maps the interviewer to the assistant and ends on the user's message", () => {
    const messages = buildTurnMessages(input());
    expect(messages.map((m) => m.role)).toEqual([
      "system",
      "assistant",
      "user",
    ]);
    expect(messages.at(-1)?.content).toBe("Orders get lost.");
  });

  it("gives the opening and the recap a stage direction to answer", () => {
    const opening = buildTurnMessages(
      input({ task: "opening", transcript: [] })
    );
    expect(opening.map((m) => m.role)).toEqual(["system", "user"]);
    const recap = buildTurnMessages(
      input({
        task: "recap",
        transcript: [{ role: "interviewer", content: "Which systems?" }],
      })
    );
    expect(recap.at(-1)).toEqual({
      role: "user",
      content: "(The user has come back to the interview.)",
    });
    expect(recap[0]?.content).toContain("TASK: recap");
  });
});

describe("record messages", () => {
  it("carries the record and the transcript as JSON", () => {
    const transcript = input().transcript;
    const messages = buildRecordMessages({
      business,
      record: emptyRecord(),
      transcript,
      websiteSummary: null,
    });
    const user = messages[1]?.content ?? "";
    const raw = user.slice(
      user.indexOf(TRANSCRIPT_START) + TRANSCRIPT_START.length,
      user.indexOf(TRANSCRIPT_END)
    );
    expect(JSON.parse(raw)).toEqual(transcript);
    expect(messages[0]?.content).toContain("Never guess");
    expect(messages[0]?.content).toContain(
      "clearly implied or self-evident from what the user already said"
    );
    expect(messages[0]?.content).toContain("Record in decisions");
    expect(messages[0]?.content).toContain(
      "If the user is not the owner (a department head or another team member)"
    );
    expect(messages[0]?.content).toContain(
      "Set confirm_pass back to false when the user corrects"
    );
  });
});

describe("a business without a website", () => {
  const without = {
    ...business,
    website: null,
    description: "We bake bread for hotels.",
  };

  it("goes by what they told us, and doesn't say a website failed", () => {
    const prompt = buildSystemPrompt(
      input({ business: without, websiteSummary: null })
    );
    expect(prompt).toContain("They have no website.");
    expect(prompt).toContain('"We bake bread for hotels."');
    expect(prompt).not.toContain("The website could not be read.");
  });
});
