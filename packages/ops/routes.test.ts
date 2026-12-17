import { describe, expect, it, vi } from "vitest";
import {
  handleMarkChoice,
  handlePriceReview,
  handleRetrySynthesis,
  type OpsRouteDeps,
} from "./routes";

const ID = "6f0c1f9e-6a4c-4d2a-9d1e-0c6f1d2b3a4e";
const SEAN = { email: "sean@example.com", userId: "u1" };

const SYNTHESIS = "0b8e2f4a-1c3d-4e5f-8a9b-0c1d2e3f4a5b";

const deps = (operator: typeof SEAN | null): OpsRouteDeps => ({
  operator: async () => operator,
  log: vi.fn(),
  kick: vi.fn(),
  store: {
    markChoice: vi.fn(async () => "ok" as const),
    addPriceReview: vi.fn(async () => ({ interviewId: ID })),
    retrySynthesis: vi.fn(async () => ({
      status: "ok" as const,
      interviewId: ID,
    })),
  },
});

const post = (body: unknown) =>
  new Request("http://localhost/api/ops/x", {
    method: "POST",
    body: JSON.stringify(body),
  });

describe("ops routes", () => {
  it("are a 404 for anyone but an operator, before reading anything", async () => {
    for (const handler of [
      handleMarkChoice,
      handlePriceReview,
      handleRetrySynthesis,
    ]) {
      const d = deps(null);
      const response = await handler(post({ synthesisId: SYNTHESIS }), d);
      expect(response.status).toBe(404);
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      expect(d.store.markChoice).not.toHaveBeenCalled();
      expect(d.store.addPriceReview).not.toHaveBeenCalled();
      expect(d.store.retrySynthesis).not.toHaveBeenCalled();
      expect(d.kick).not.toHaveBeenCalled();
    }
  });

  it("re-queues a failed synthesis round with the operator's email, logs who, and kicks the jobs", async () => {
    const d = deps(SEAN);
    const response = await handleRetrySynthesis(
      post({ synthesisId: SYNTHESIS }),
      d
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(d.store.retrySynthesis).toHaveBeenCalledWith(SYNTHESIS, SEAN.email);
    expect(d.log).toHaveBeenCalledWith(SEAN, "synthesis_retry", {
      interview_id: ID,
      synthesis_id: SYNTHESIS,
    });
    expect(d.kick).toHaveBeenCalledTimes(1);
  });

  it("refuses a retry of a round that isn't failed, or doesn't exist, without kicking", async () => {
    for (const [status, code] of [
      ["not_failed", 409],
      ["not_found", 404],
    ] as const) {
      const d = deps(SEAN);
      vi.mocked(d.store.retrySynthesis).mockResolvedValueOnce({
        status,
      } as never);
      const response = await handleRetrySynthesis(
        post({ synthesisId: SYNTHESIS }),
        d
      );
      expect(response.status).toBe(code);
      expect(d.kick).not.toHaveBeenCalled();
      expect(d.log).not.toHaveBeenCalled();
    }
    const d = deps(SEAN);
    expect(
      (await handleRetrySynthesis(post({ synthesisId: "nope" }), d)).status
    ).toBe(400);
    expect(d.store.retrySynthesis).not.toHaveBeenCalled();
  });

  it("marks a choice with the operator's email and logs no content", async () => {
    const d = deps(SEAN);
    const response = await handleMarkChoice(
      post({ interviewId: ID, action: "mark_paid" }),
      d
    );
    expect(response.status).toBe(200);
    expect(d.store.markChoice).toHaveBeenCalledWith(
      ID,
      "mark_paid",
      SEAN.email
    );
    expect(d.log).toHaveBeenCalledWith(SEAN, "choice_mark", {
      interview_id: ID,
      action: "mark_paid",
    });
  });

  it("refuses an unknown action and reports a conflict", async () => {
    const d = deps(SEAN);
    expect(
      (await handleMarkChoice(post({ interviewId: ID, action: "refund" }), d))
        .status
    ).toBe(400);
    d.store.markChoice = vi.fn(async () => "conflict" as const);
    expect(
      (
        await handleMarkChoice(
          post({ interviewId: ID, action: "mark_paid" }),
          d
        )
      ).status
    ).toBe(409);
  });

  it("saves a price review and validates it", async () => {
    const d = deps(SEAN);
    const ok = await handlePriceReview(
      post({ optionId: ID, realCostHkd: 24_000, note: "Xero webhooks" }),
      d
    );
    expect(ok.status).toBe(201);
    expect(d.store.addPriceReview).toHaveBeenCalledWith({
      optionId: ID,
      realCostHkd: 24_000,
      note: "Xero webhooks",
      operatorEmail: SEAN.email,
    });
    for (const bad of [
      { optionId: ID, realCostHkd: -1, note: "x" },
      { optionId: ID, realCostHkd: 1.5, note: "x" },
      { optionId: ID, realCostHkd: 100, note: "  " },
      { optionId: "nope", realCostHkd: 100, note: "x" },
    ]) {
      expect((await handlePriceReview(post(bad), d)).status).toBe(400);
    }
  });
});
