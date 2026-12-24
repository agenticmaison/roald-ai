import { describe, expect, it } from "vitest";
import {
  candidatesMessages,
  optionsChatMessages,
  SCOPE_RULES,
  SCORING_RULES,
} from "./prompt";
import { completeRecord } from "./test-helpers";

// Rules added after the first run with a real model (internal test).
describe("synthesis prompts", () => {
  it("judges the chat flags by how the build would work", () => {
    const rules = SCORING_RULES.join("\n");
    expect(rules).toContain("not by how the business works today");
    expect(rules).toContain("never flagged");
  });

  it("anchors feasibility: a documented API such as the WhatsApp Cloud API is a 3 on its own", () => {
    const rules = SCORING_RULES.join("\n");
    expect(rules).toContain(
      "5: uploaded files or email only, clean consistent data, one or two users"
    );
    expect(rules).toContain(
      "3: one documented connection, some messy data, a few people changing a habit"
    );
    expect(rules).toContain(
      "1: needs an undocumented system or the data doesn't exist"
    );
    expect(rules).toContain("WhatsApp Business Platform (Cloud API)");
    expect(rules).toContain("puts a candidate at 3, not 2");
    expect(rules).toContain("never takes it below 3 by itself");
    expect(rules).toContain("data_problem");
    expect(rules).toContain("heavy_staff_change");
  });

  it("keeps reviewer notes out of the connection fields the user reads", () => {
    expect(SCOPE_RULES.join("\n")).toContain('"To be confirmed"');
  });

  it("enforces the vibe-coding bar and allows recommended commercial APIs", () => {
    const candidateSystem =
      candidatesMessages(
        {
          round: 1,
          locale: "en",
          business: { name: "Acme", staffCount: "2", role: "owner" },
          record: completeRecord(),
          check: { mandate: true, number: true, systems: [], gaps: [] },
          websiteSummary: null,
          feedback: [],
          previousOptions: [],
        },
        { workflows: [] }
      )[0]?.content ?? "";
    expect(candidateSystem).toContain("Meta Muse Spaces");
    expect(candidateSystem).toContain("documented commercial third-party APIs");
    expect(SCORING_RULES.join("\n")).toContain("Meta Muse Spaces");
    expect(SCOPE_RULES.join("\n")).toContain("max 60 characters");
  });

  it("includes web search results in optionsChatMessages when provided", () => {
    const messages = optionsChatMessages({
      canRegenerate: true,
      history: [],
      locale: "en",
      message: "Why not use Meta Muse Spaces?",
      noneLetter: "A",
      options: [],
      record: null,
      selectedOptionId: "none",
      webSearchResults: [
        {
          url: "https://example.com/muse",
          title: "Meta Muse Spaces",
          excerpts: ["Free mini-app hosting."],
        },
      ],
    });
    expect(messages[0]?.content).toContain("WEB_SEARCH_RESULTS");
    expect(messages[1]?.content).toContain("WEB_SEARCH_RESULTS_JSON:");
    expect(messages[1]?.content).toContain("Free mini-app hosting.");
    expect(messages[0]?.content).toContain(
      "previous proposals won't stay available afterward"
    );
    expect(messages[0]?.content).not.toContain("final automated revision");
  });

  it("reminds the user on their final automated revision in optionsChatMessages", () => {
    const messages = optionsChatMessages({
      canRegenerate: true,
      roundsLeft: 1,
      history: [],
      locale: "en",
      message: "Can you change option 1?",
      noneLetter: "A",
      options: [],
      record: null,
      selectedOptionId: "none",
    });
    expect(messages[0]?.content).toContain("final automated revision");
  });

  it("explains the HK$3,000 deposit, FPS/bank transfer, review, and refund terms in optionsChatMessages", () => {
    const messages = optionsChatMessages({
      canRegenerate: true,
      depositHkd: 3000,
      history: [],
      locale: "en",
      message: "Do I pay the full build price upfront?",
      noneLetter: "A",
      options: [],
      record: null,
      selectedOptionId: "none",
    });
    const system = messages[0]?.content ?? "";
    expect(system).toContain("HK$3,000");
    expect(system).toContain("FPS or bank transfer");
    expect(system).toContain("3 working days");
    expect(system).toContain("refunded in full");
  });
});
