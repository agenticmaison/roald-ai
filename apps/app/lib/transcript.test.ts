import type { InterviewMessage } from "@repo/interview/types";
import { describe, expect, it } from "vitest";
import { transcriptName, transcriptOf } from "./transcript";

const said = (role: "roald" | "user", content: string) =>
  ({ content, id: content, role }) as InterviewMessage;

const PERSON = {
  businessName: "Harbour Packaging",
  contactName: "Kelvin Reid",
  email: "kelvin@harbour.example",
  interviewStatus: "in_progress" as const,
  messages: [
    said("roald", "How many orders?"),
    said("user", "About 40."),
    said("roald", "Who types them?"),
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

  it("is named after the business, with nothing a header can't hold", () => {
    expect(transcriptName(PERSON)).toBe("harbour-packaging-interview.txt");
    expect(
      transcriptName({ ...PERSON, businessName: 'Tea"\r\nSet-Cookie: 茶' })
    ).toBe("tea-set-cookie-interview.txt");
    expect(transcriptName({ ...PERSON, businessName: "茶行" })).toBe(
      "interview.txt"
    );
  });
});
