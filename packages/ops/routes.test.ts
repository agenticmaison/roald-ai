import { describe, expect, it, vi } from "vitest";
import {
  handleMarkChoice,
  handlePriceReview,
  type OpsRouteDeps,
} from "./routes";

const ID = "6f0c1f9e-6a4c-4d2a-9d1e-0c6f1d2b3a4e";
const SEAN = { email: "sean@example.com", userId: "u1" };

const deps = (operator: typeof SEAN | null): OpsRouteDeps => ({
  operator: async () => operator,
  log: vi.fn(),
  store: {
    markChoice: vi.fn(async () => "ok" as const),
    addPriceReview: vi.fn(async () => ({ interviewId: ID })),
  },
});

const post = (body: unknown) =>
  new Request("http://localhost/api/ops/x", {
    method: "POST",
    body: JSON.stringify(body),
  });

describe("ops routes", () => {
  it("are a 404 for anyone but an operator, before reading anything", async () => {
    for (const handler of [handleMarkChoice, handlePriceReview]) {
      const d = deps(null);
      const response = await handler(post({}), d);
      expect(response.status).toBe(404);
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      expect(d.store.markChoice).not.toHaveBeenCalled();
      expect(d.store.addPriceReview).not.toHaveBeenCalled();
    }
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
