import type { InterviewMessage } from "@repo/interview/types";
import { describe, expect, it } from "vitest";
import { transcriptOf } from "./transcript";

const said = (role: "interviewer" | "user", content: string) =>
  ({ content, id: content, role }) as InterviewMessage;

const PERSON = {
  businessName: "Harbour Packaging",
  contactName: "Kelvin Reid",
  email: "kelvin@harbour.example",
  interviewStatus: "in_progress" as const,
  messages: [
    said("interviewer", "How many orders?"),
    said("user", "About 40."),
    said("interviewer", "Who types them?"),
  ],
  role: "owner",
  roleOther: null,
};

describe("the transcript", () => {
  it("has every question with its answer, and the one still open", () => {
    expect(transcriptOf(PERSON)).toBe(`Harbour Packaging
Kelvin Reid, owner


Question
How many orders?

Answer
About 40.


Question
Who types them?
`);
  });
});
