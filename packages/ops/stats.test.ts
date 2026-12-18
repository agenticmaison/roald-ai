import { describe, expect, it } from "vitest";
import {
  ABANDONED_AFTER_DAYS,
  activeMinutes,
  type ChoiceFacts,
  gateOf,
  type InterviewFacts,
  median,
  progressOf,
  stopPointOf,
  summarize,
} from "./stats";

const NOW = new Date("2026-12-17T12:00:00Z");
const daysAgo = (days: number) =>
  new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

const interview = (
  overrides: Partial<InterviewFacts> = {}
): InterviewFacts => ({
  status: "in_progress",
  lastActiveAt: daysAgo(1),
  activeSeconds: 600,
  coveredCount: 2,
  messageCount: 8,
  needsWhatsappOrWechat: false,
  lastLeft: null,
  optionRounds: 0,
  ...overrides,
});

const choice = (overrides: Partial<ChoiceFacts> = {}): ChoiceFacts => ({
  status: "chosen",
  invoicedAt: null,
  paidAt: null,
  ...overrides,
});

describe("the abandoned rule", () => {
  it("is 7 days without activity", () => {
    expect(ABANDONED_AFTER_DAYS).toBe(7);
  });

  it("counts an unfinished interview idle for 7 days or more", () => {
    expect(progressOf(interview({ lastActiveAt: daysAgo(7) }), NOW)).toBe(
      "abandoned"
    );
    expect(progressOf(interview({ lastActiveAt: daysAgo(30) }), NOW)).toBe(
      "abandoned"
    );
  });

  it("keeps one idle for less than 7 days in progress", () => {
    expect(progressOf(interview({ lastActiveAt: daysAgo(6.9) }), NOW)).toBe(
      "in_progress"
    );
    expect(
      progressOf(
        interview({ status: "reading_website", lastActiveAt: daysAgo(0) }),
        NOW
      )
    ).toBe("in_progress");
  });

  it("never counts a finished interview, however old", () => {
    expect(
      progressOf(
        interview({ status: "complete", lastActiveAt: daysAgo(90) }),
        NOW
      )
    ).toBe("finished");
  });

  it("counts one marked abandoned straight away", () => {
    expect(
      progressOf(interview({ status: "abandoned", lastActiveAt: NOW }), NOW)
    ).toBe("abandoned");
  });
});

describe("median", () => {
  it("is null for nothing", () => {
    expect(median([])).toBeNull();
  });

  it("is the middle value of an odd count, in any order", () => {
    expect(median([30, 10, 20])).toBe(20);
  });

  it("is the mean of the middle two of an even count", () => {
    expect(median([40, 10, 20, 30])).toBe(25);
  });

  it("minutes have one decimal place", () => {
    expect(activeMinutes(0)).toBe(0);
    expect(activeMinutes(1530)).toBe(25.5);
    expect(activeMinutes(100)).toBe(1.7);
  });
});

describe("the gate", () => {
  it("counts only choices invoiced and paid", () => {
    const gate = gateOf([
      choice(),
      choice({ status: "invoiced", invoicedAt: NOW }),
      choice({ status: "invoiced", invoicedAt: NOW, paidAt: NOW }),
      // Paid without an invoice can't happen in the database; never counted.
      choice({ status: "chosen", paidAt: NOW }),
    ]);
    expect(gate).toEqual({ paid: 1, invited: 10, target: 3, met: false });
  });

  it("is met at 3 of 10", () => {
    const paid = choice({ status: "invoiced", invoicedAt: NOW, paidAt: NOW });
    expect(gateOf([paid, paid]).met).toBe(false);
    expect(gateOf([paid, paid, paid])).toEqual({
      paid: 3,
      invited: 10,
      target: 3,
      met: true,
    });
  });
});

describe("summarize", () => {
  it("counts the funnel, medians and where users stop", () => {
    const interviews = [
      interview({
        status: "complete",
        activeSeconds: 1800,
        coveredCount: 5,
        optionRounds: 2,
        needsWhatsappOrWechat: true,
      }),
      interview({ status: "complete", activeSeconds: 2400, optionRounds: 1 }),
      interview({ activeSeconds: 300 }),
      interview({
        lastActiveAt: daysAgo(10),
        activeSeconds: 120,
        coveredCount: 3,
        messageCount: 14,
        lastLeft: { coveredCount: 1, messageCount: 5 },
        needsWhatsappOrWechat: true,
      }),
      interview({
        lastActiveAt: daysAgo(8),
        activeSeconds: 60,
        coveredCount: 0,
        messageCount: 1,
      }),
    ];
    const dashboard = summarize(
      {
        inviteRequests: 12,
        signUps: 7,
        verified: 6,
        signUpClicks: 30,
        signUpClickBrowsers: 20,
        waitingForApproval: 2,
        interviews,
        choices: [
          choice({ status: "invoiced", invoicedAt: NOW, paidAt: NOW }),
          choice(),
        ],
      },
      NOW
    );
    expect(dashboard).toMatchObject({
      inviteRequests: 12,
      signUps: 7,
      verified: 6,
      signUpClicks: 30,
      signUpClickBrowsers: 20,
      waitingForApproval: 2,
      started: 5,
      finished: 2,
      abandoned: 2,
      inProgress: 1,
      medianActiveMinutesFinished: 35,
      medianActiveMinutesStarted: 5,
      // The last `left` event wins over the current state.
      stopsByCoverage: [1, 1, 0, 0, 0, 0],
      stopMessageCounts: [1, 5],
      optionsShown: 2,
      optionRoundsShown: 3,
      choicesMade: 2,
      choicesInvoiced: 1,
      whatsappOrWechat: 2,
      gate: { paid: 1, invited: 10, target: 3, met: false },
    });
  });

  it("has no medians with no interviews", () => {
    const dashboard = summarize(
      {
        inviteRequests: 0,
        signUps: 0,
        verified: 0,
        signUpClicks: 0,
        signUpClickBrowsers: 0,
        waitingForApproval: 0,
        interviews: [],
        choices: [],
      },
      NOW
    );
    expect(dashboard.medianActiveMinutesFinished).toBeNull();
    expect(dashboard.medianActiveMinutesStarted).toBeNull();
    expect(dashboard.gate.paid).toBe(0);
  });

  it("a stop with no left event uses the current state", () => {
    expect(
      stopPointOf(interview({ coveredCount: 4, messageCount: 20 }))
    ).toEqual({ coveredCount: 4, messageCount: 20 });
  });
});
