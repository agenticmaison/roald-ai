import { describe, expect, it } from "vitest";
import {
  ABANDONED_AFTER_DAYS,
  activeMinutes,
  type ChoiceFacts,
  type InterviewFacts,
  isPaid,
  PIPELINE_STATUS_ORDER,
  PIPELINE_STATUSES,
  pipelineStatusOf,
  progressOf,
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

describe("activeMinutes and isPaid", () => {
  it("formats minutes to one decimal place", () => {
    expect(activeMinutes(0)).toBe(0);
    expect(activeMinutes(1530)).toBe(25.5);
    expect(activeMinutes(100)).toBe(1.7);
  });

  it("counts only choices invoiced and paid", () => {
    expect(isPaid(choice())).toBe(false);
    expect(isPaid(choice({ status: "invoiced", invoicedAt: NOW }))).toBe(false);
    expect(isPaid(choice({ status: "chosen", paidAt: NOW }))).toBe(false);
    expect(
      isPaid(choice({ status: "invoiced", invoicedAt: NOW, paidAt: NOW }))
    ).toBe(true);
  });
});

describe("pipelineStatusOf", () => {
  it("maps every funnel stage and error state in order", () => {
    expect(pipelineStatusOf({})).toBe("requested");
    expect(
      pipelineStatusOf({
        invite: { accepted: false, preparation: "preparing", sentAt: null },
      })
    ).toBe("preparing");
    expect(
      pipelineStatusOf({
        invite: { accepted: false, preparation: "failed", sentAt: null },
      })
    ).toBe("prep_failed");
    expect(
      pipelineStatusOf({
        invite: {
          accepted: false,
          preparation: "ready",
          sending: true,
          sentAt: null,
        },
      })
    ).toBe("preparing");
    expect(
      pipelineStatusOf({
        invite: {
          accepted: false,
          preparation: "ready",
          sending: false,
          sentAt: null,
        },
      })
    ).toBe("send_failed");
    expect(
      pipelineStatusOf({
        invite: { accepted: false, preparation: "ready", sentAt: NOW },
      })
    ).toBe("invited");
    expect(
      pipelineStatusOf({
        invite: { accepted: true, preparation: "ready", sentAt: NOW },
      })
    ).toBe("interviewing");
    expect(
      pipelineStatusOf({
        interview: { status: "in_progress", latestSynthesisStatus: null },
      })
    ).toBe("interviewing");
    expect(
      pipelineStatusOf({
        interview: { status: "complete", latestSynthesisStatus: "running" },
      })
    ).toBe("synthesizing");
    expect(
      pipelineStatusOf({
        interview: { status: "complete", latestSynthesisStatus: "failed" },
      })
    ).toBe("synthesis_failed");
    expect(
      pipelineStatusOf({
        interview: { status: "complete", latestSynthesisStatus: "to_send" },
      })
    ).toBe("to_send");
    expect(
      pipelineStatusOf({
        interview: { status: "complete", latestSynthesisStatus: "complete" },
      })
    ).toBe("scoping");
    expect(
      pipelineStatusOf({
        interview: { status: "complete", latestSynthesisStatus: "complete" },
        choice: choice(),
      })
    ).toBe("for_review");
    expect(
      pipelineStatusOf({
        choice: choice({ status: "invoiced", invoicedAt: NOW }),
      })
    ).toBe("invoiced");
    expect(
      pipelineStatusOf({
        choice: choice({ status: "invoiced", invoicedAt: NOW, paidAt: NOW }),
      })
    ).toBe("paid");
  });

  it("orders statuses monotonically through the funnel", () => {
    const indices = PIPELINE_STATUSES.map((s) => PIPELINE_STATUS_ORDER[s]);
    expect(indices).toEqual(PIPELINE_STATUSES.map((_, i) => i));
  });
});
