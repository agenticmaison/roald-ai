import { describe, expect, it } from "vitest";
import { SCOPE_RULES, SCORING_RULES } from "./prompt";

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
});
