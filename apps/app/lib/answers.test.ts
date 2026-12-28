import { describe, expect, it } from "vitest";
import { givenAnswers } from "./answers";

const message = (
  sequence: number,
  role: "roald" | "user",
  content: string
) => ({
  content,
  id: `m${sequence}`,
  role,
});

describe("the earlier answers", () => {
  it("puts each answer with the last question before it", () => {
    expect(
      givenAnswers([
        message(1, "roald", "First?"),
        message(2, "user", "One."),
        message(3, "roald", "Second?"),
        // Back after a break: the welcome repeats the question.
        message(4, "roald", "Welcome back. Second?"),
        message(5, "user", "Two."),
        message(6, "roald", "Third?"),
      ])
    ).toEqual([
      { answer: "One.", id: "m2", question: "First?" },
      { answer: "Two.", id: "m5", question: "Welcome back. Second?" },
    ]);
  });
});
