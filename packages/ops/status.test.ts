import { describe, expect, it } from "vitest";
import { type PersonFacts, statusOf, statusText } from "./status";

const NOW = new Date("2026-12-28T12:00:00+08:00");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

const person = (facts: Partial<PersonFacts> = {}): PersonFacts => ({
  askedAt: null,
  callStartsAt: null,
  codeSentAt: null,
  codeUsed: null,
  coveredCount: 0,
  finishedAt: null,
  hasBusiness: false,
  interviewStatus: null,
  joinedAt: ago(60 * 24),
  lastActiveAt: ago(60),
  offerEndsAt: null,
  preparation: null,
  preparationStartedAt: null,
  preparationStep: null,
  proposals: "none",
  proposalsSentAt: null,
  telling: false,
  toldAt: null,
  ...facts,
});
const business = (facts: Partial<PersonFacts>) =>
  person({ codeUsed: "MAISON-26", hasBusiness: true, ...facts });

describe("where someone is", () => {
  it("follows them from signing up to the proposals", () => {
    const at = (facts: PersonFacts) => statusOf(facts, NOW);
    expect(at(person())).toBe("signed_up");
    expect(at(person({ askedAt: ago(60) }))).toBe("wants_call");
    expect(at(person({ askedAt: ago(60), codeSentAt: ago(5) }))).toBe(
      "code_sent"
    );
    expect(at(person({ askedAt: ago(60), codeUsed: "MAISON-26" }))).toBe(
      "signed_up"
    );
    expect(
      at(business({ preparation: "preparing", preparationStartedAt: ago(2) }))
    ).toBe("preparing");
    expect(at(business({ preparation: "ready", telling: true }))).toBe(
      "preparing"
    );
    expect(at(business({ preparation: "ready", toldAt: ago(1) }))).toBe(
      "questions_ready"
    );
    expect(at(business({ interviewStatus: "in_progress" }))).toBe(
      "interviewing"
    );
    const finished = {
      finishedAt: ago(60),
      interviewStatus: "complete",
    } as const;
    expect(at(business(finished))).toBe("needs_proposals");
    expect(at(business({ ...finished, proposals: "to_send" }))).toBe(
      "ready_to_send"
    );
    expect(at(business({ ...finished, proposals: "sent" }))).toBe("sent");
    expect(
      at(business({ ...finished, callStartsAt: ago(-60), proposals: "sent" }))
    ).toBe("call_booked");
  });

  it("asks for Sean when a job failed, died, or couldn't email", () => {
    expect(statusOf(business({ preparation: "failed" }), NOW)).toBe(
      "not_prepared"
    );
    expect(
      statusOf(
        business({ preparation: "preparing", preparationStartedAt: ago(16) }),
        NOW
      )
    ).toBe("not_prepared");
    expect(statusOf(business({ preparation: "ready" }), NOW)).toBe("not_told");
  });

  it("says when proposals are due, and when they are late", () => {
    const facts = (finishedAt: Date) =>
      business({ finishedAt, interviewStatus: "complete" });
    expect(statusText(facts(ago(60)), NOW)).toEqual({
      detail: "Due 6:00 pm, Wed 30 Dec",
      label: "Needs proposals",
      problem: false,
    });
    expect(statusText(facts(ago(60 * 24 * 7)), NOW)).toMatchObject({
      detail: "Was due 6:00 pm, Wed 23 Dec",
      problem: true,
    });
  });

  it("says when the call is, and when it was", () => {
    const call = (callStartsAt: Date) =>
      statusText(
        business({
          callStartsAt,
          interviewStatus: "complete",
          proposals: "sent",
        }),
        NOW
      );
    expect(call(new Date("2027-01-05T10:00:00+08:00"))).toEqual({
      detail: "10:00 am, Tue 5 Jan",
      label: "Call booked",
    });
    expect(call(ago(60)).detail).toBe("Was 11:00 am, today");
  });

  it("says when the 50% off ends, to the minute", () => {
    const sent = (offerEndsAt: Date) =>
      statusText(
        business({
          interviewStatus: "complete",
          offerEndsAt,
          proposals: "sent",
        }),
        NOW
      ).detail;
    expect(sent(ago(-(60 * 9 + 40)))).toBe("50% off ends 9:40 pm today");
    expect(sent(ago(-(60 * 24 - 1)))).toBe("50% off ends 11:59 am tomorrow");
    expect(sent(NOW)).toBe("50% off ended today");
    expect(sent(ago(60 * 24 * 3))).toBe("50% off ended 3 days ago");
  });
});
