import { setLogWriter } from "@repo/log";
import { describe, expect, it, vi } from "vitest";
import {
  handleCreateCode,
  handleInvite,
  handleMarkChoice,
  handlePrepareAgain,
  handlePriceReview,
  handleRetrySynthesis,
  handleSavePreparation,
  handleSendInvite,
  handleSendProposals,
  handleSetCodeActive,
  type OpsRouteDeps,
} from "./routes";

const ID = "6f0c1f9e-6a4c-4d2a-9d1e-0c6f1d2b3a4e";
const SEAN = { email: "sean@example.com", userId: "u1" };

const LINK = {
  email: "owner@example.com",
  locale: "zh-Hant" as const,
  token: "t",
};
const INVITE = {
  email: "owner@example.com",
  name: "",
  businessName: "Acme",
  website: "acme.hk",
  staffCount: "",
  role: "",
  roleOther: "",
  locale: "zh-Hant",
};
const SYNTHESIS = "0b8e2f4a-1c3d-4e5f-8a9b-0c1d2e3f4a5b";

const deps = (operator: typeof SEAN | null): OpsRouteDeps => ({
  operator: async () => operator,
  log: vi.fn(),
  kick: vi.fn(),
  sendInvite: vi.fn(async () => undefined),
  sendProposals: vi.fn(async () => ({
    status: "ok" as const,
    interviewId: ID,
  })),
  store: {
    createCode: vi.fn(async () => true),
    setCodeActive: vi.fn(async () => true),
    createInvite: vi.fn(async () => "u2"),
    issueInviteLink: vi.fn(async () => LINK),
    markInviteSent: vi.fn(async () => undefined),
    prepareAgain: vi.fn(async () => true),
    savePreparation: vi.fn(async () => true),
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
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

describe("ops routes", () => {
  it("are a 404 for anyone but an operator, before reading anything", async () => {
    for (const handler of [
      handleInvite,
      handleMarkChoice,
      handlePriceReview,
      handlePrepareAgain,
      handleSavePreparation,
      handleSendInvite,
      handleRetrySynthesis,
      handleSendProposals,
    ]) {
      const d = deps(null);
      const response = await handler(post({ synthesisId: SYNTHESIS }), d);
      expect(response.status).toBe(404);
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      expect(d.store.createInvite).not.toHaveBeenCalled();
      expect(d.store.issueInviteLink).not.toHaveBeenCalled();
      expect(d.store.markChoice).not.toHaveBeenCalled();
      expect(d.store.addPriceReview).not.toHaveBeenCalled();
      expect(d.store.retrySynthesis).not.toHaveBeenCalled();
      expect(d.sendProposals).not.toHaveBeenCalled();
      expect(d.kick).not.toHaveBeenCalled();
    }
  });

  it("refuse a body that isn't sent as JSON, as a cross-origin form would be", async () => {
    const d = deps(SEAN);
    const response = await handleInvite(
      new Request("http://localhost/api/ops/x", {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify(INVITE),
      }),
      d
    );
    expect(response.status).toBe(400);
    expect(d.store.createInvite).not.toHaveBeenCalled();
  });

  it("creates an account and has Roald prepare, without emailing anyone", async () => {
    const d = deps(SEAN);
    const response = await handleInvite(post(INVITE), d);
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ userId: "u2" });
    expect(d.store.createInvite).toHaveBeenCalledWith(
      expect.objectContaining({ websiteHost: "acme.hk", role: null }),
      SEAN.email
    );
    expect(d.kick).toHaveBeenCalledOnce();
    expect(d.sendInvite).not.toHaveBeenCalled();
    expect(d.log).toHaveBeenCalledExactlyOnceWith(SEAN, "invite", {
      subject_user_id: "u2",
    });
  });

  it("names the fields to fix, and an email that already has an account", async () => {
    const d = deps(SEAN);
    const invalid = await handleInvite(post({ ...INVITE, website: "" }), d);
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({
      error: "invalid",
      fields: { website: "required" },
    });
    vi.mocked(d.store.createInvite).mockResolvedValueOnce(null);
    expect((await handleInvite(post(INVITE), d)).status).toBe(409);
    expect(d.kick).not.toHaveBeenCalled();
  });

  it("sends the link, says when the email failed, and refuses when there is none", async () => {
    const d = deps(SEAN);
    const sent = await handleSendInvite(post({ userId: "u2" }), d);
    expect(await sent.json()).toEqual({ ok: true, emailed: true });
    expect(d.sendInvite).toHaveBeenCalledWith(LINK);
    expect(d.store.markInviteSent).toHaveBeenCalledExactlyOnceWith("u2");

    vi.mocked(d.sendInvite).mockRejectedValueOnce(new Error("refused"));
    const failed = await handleSendInvite(post({ userId: "u2" }), d);
    expect(await failed.json()).toEqual({ ok: true, emailed: false });
    expect(d.store.markInviteSent).toHaveBeenCalledOnce();

    vi.mocked(d.store.issueInviteLink).mockResolvedValueOnce(null);
    const refused = await handleSendInvite(post({ userId: "u2" }), d);
    expect(refused.status).toBe(409);
    expect(d.sendInvite).toHaveBeenCalledTimes(2);
  });

  it("saves edits, not empty ones, and refuses once they have started", async () => {
    const d = deps(SEAN);
    const edits = { userId: "u2", opening: " Hi ", questionBank: "- Why?" };
    expect((await handleSavePreparation(post(edits), d)).status).toBe(200);
    expect(d.store.savePreparation).toHaveBeenCalledExactlyOnceWith("u2", {
      opening: "Hi",
      questionBank: "- Why?",
    });
    const empty = await handleSavePreparation(
      post({ ...edits, opening: " " }),
      d
    );
    expect(empty.status).toBe(400);
    vi.mocked(d.store.savePreparation).mockResolvedValueOnce(false);
    expect((await handleSavePreparation(post(edits), d)).status).toBe(409);
  });

  it("prepares again only when the store allows it", async () => {
    const d = deps(SEAN);
    expect((await handlePrepareAgain(post({ userId: "u2" }), d)).status).toBe(
      200
    );
    vi.mocked(d.store.prepareAgain).mockResolvedValueOnce(false);
    expect((await handlePrepareAgain(post({ userId: "u2" }), d)).status).toBe(
      409
    );
    expect(d.kick).toHaveBeenCalledOnce();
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

  it("sends proposals and logs who, and says when it can't", async () => {
    const d = deps(SEAN);
    const send = () => handleSendProposals(post({ synthesisId: SYNTHESIS }), d);
    expect((await send()).status).toBe(200);
    expect(d.sendProposals).toHaveBeenCalledWith(SYNTHESIS);
    expect(d.log).toHaveBeenCalledExactlyOnceWith(SEAN, "proposals_send", {
      interview_id: ID,
      synthesis_id: SYNTHESIS,
    });
    vi.mocked(d.sendProposals).mockResolvedValueOnce({ status: "not_ready" });
    expect((await send()).status).toBe(409);
    vi.mocked(d.sendProposals).mockResolvedValueOnce({ status: "not_found" });
    expect((await send()).status).toBe(404);
    const restore = setLogWriter(() => undefined);
    vi.mocked(d.sendProposals).mockRejectedValueOnce(new Error("mail down"));
    expect((await send()).status).toBe(502);
    setLogWriter(restore);
    expect(d.log).toHaveBeenCalledOnce();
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

describe("invite codes", () => {
  const patch = (body: unknown) =>
    new Request("http://localhost/api/ops/codes", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  it("is a 404 for anyone else", async () => {
    const d = deps(null);
    const body = { code: "MAISON-26", maxUses: "20", active: true };
    expect((await handleCreateCode(post(body), d)).status).toBe(404);
    expect((await handleSetCodeActive(patch(body), d)).status).toBe(404);
    expect(d.store.createCode).not.toHaveBeenCalled();
    expect(d.store.setCodeActive).not.toHaveBeenCalled();
  });

  it("creates a code, and says when it is taken", async () => {
    const d = deps(SEAN);
    const body = { code: "maison 26", maxUses: "20" };
    expect((await handleCreateCode(post(body), d)).status).toBe(201);
    expect(d.store.createCode).toHaveBeenCalledWith(
      { code: "MAISON-26", maxUses: 20 },
      SEAN.email
    );
    vi.mocked(d.store.createCode).mockResolvedValueOnce(false);
    expect((await handleCreateCode(post(body), d)).status).toBe(409);
  });

  it("refuses a short code and a limit of none", async () => {
    const d = deps(SEAN);
    for (const body of [
      { code: "a", maxUses: "20" },
      { code: "MAISON-26", maxUses: "0" },
      { code: "MAISON-26", maxUses: "" },
    ]) {
      expect((await handleCreateCode(post(body), d)).status).toBe(400);
    }
  });

  it("turns a code off", async () => {
    const d = deps(SEAN);
    const body = { code: "MAISON-26", active: false };
    expect((await handleSetCodeActive(patch(body), d)).status).toBe(200);
    expect(d.store.setCodeActive).toHaveBeenCalledWith("MAISON-26", false);
  });
});
