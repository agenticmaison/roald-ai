import { describe, expect, it } from "vitest";
import {
  type BusinessFacts,
  buildRecordMessages,
  buildSystemPrompt,
  buildTurnMessages,
  HOW_ROALD_ASKS,
  LANGUAGE_RULE,
  MIRROR_RULE,
  type PromptInput,
  TRANSCRIPT_END,
  TRANSCRIPT_START,
  WHAT_ROALD_COVERS,
} from "./prompt";
import { emptyRecord } from "./record";

const business: BusinessFacts = {
  name: "Acme Trading",
  website: "acme.com.hk",
  staffCount: "6-20",
  role: "owner",
  roleOther: null,
};

const input = (overrides: Partial<PromptInput> = {}): PromptInput => ({
  business,
  locale: "en",
  record: emptyRecord(),
  task: "reply",
  transcript: [
    { role: "roald", content: "Why did you come to Roald?" },
    { role: "user", content: "Orders get lost." },
  ],
  websiteSummary: "Acme sells kitchen tools to restaurants.",
  ...overrides,
});

describe("Roald's system prompt", () => {
  it("contains every method rule and every item to cover, in order", () => {
    const prompt = buildSystemPrompt(input());
    for (const rule of HOW_ROALD_ASKS) {
      expect(prompt).toContain(rule);
    }
    let last = -1;
    for (const item of WHAT_ROALD_COVERS) {
      const at = prompt.indexOf(item);
      expect(at).toBeGreaterThan(last);
      last = at;
    }
    expect(prompt).toContain("Ask one question at a time");
    expect(prompt).toContain("Never quote a price");
    expect(prompt).toContain("Never invent or estimate one");
  });

  it("tells Roald the language and to mirror a switch", () => {
    const en = buildSystemPrompt(input());
    expect(en).toContain(LANGUAGE_RULE.en);
    expect(en).toContain(MIRROR_RULE);
    const zh = buildSystemPrompt(input({ locale: "zh-Hant" }));
    expect(zh).toContain(LANGUAGE_RULE["zh-Hant"]);
    expect(zh).toContain("Hong Kong");
    expect(zh).toContain(MIRROR_RULE);
    expect(zh).not.toContain(LANGUAGE_RULE.en);
  });

  it("includes the current record, coverage, sign-up facts and website", () => {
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

  it("says when the website couldn't be read", () => {
    const prompt = buildSystemPrompt(
      input({ websiteSummary: null, task: "opening", transcript: [] })
    );
    expect(prompt).toContain("The website could not be read");
    expect(prompt).toContain("TASK: opening");
  });

  it("asks a department head for both views of the mandate", () => {
    const owner = buildSystemPrompt(input());
    expect(owner).not.toContain("Two views of the mandate");
    const head = buildSystemPrompt(
      input({ business: { ...business, role: "department_head" } })
    );
    expect(head).toContain("Two views of the mandate");
    expect(head).toContain("what they believe the owner wants");
  });
});

describe("turn messages", () => {
  it("maps Roald to the assistant and ends on the user's message", () => {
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
        transcript: [{ role: "roald", content: "Which systems?" }],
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
  });
});
