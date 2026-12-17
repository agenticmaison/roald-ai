import { describe, expect, it } from "vitest";
import { SCOPE_RULES, SCORING_RULES } from "./prompt";

// Rules added after the first run with a real model (internal test).
describe("synthesis prompts", () => {
  it("judges the chat flags by how the build would work", () => {
    const rules = SCORING_RULES.join("\n");
    expect(rules).toContain("not by how the business works today");
    expect(rules).toContain("never flagged");
  });

  it("keeps reviewer notes out of the connection fields the user reads", () => {
    expect(SCOPE_RULES.join("\n")).toContain('"To be confirmed"');
  });
});
