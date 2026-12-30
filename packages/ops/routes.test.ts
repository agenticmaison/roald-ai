import { EmailError } from "@repo/email/error";
import { setLogWriter } from "@repo/log";
import { INTERVIEW, upload } from "@repo/proposals/fixtures";
import type { Findings } from "@repo/proposals/store";
import { readUpload } from "@repo/proposals/upload";
import { describe, expect, it, vi } from "vitest";
import type { PersonDetail } from "./people";
import {
  handleCreateCode,
  handleEmailCode,
  handleEmailQuestions,
  handlePrepareAgain,
  handleSaveProposals,
  handleSendProposals,
  handleSetCodeActive,
  handleUploadProposals,
  type OpsRouteDeps,
} from "./routes";

const ID = "6f0c1f9e-6a4c-4d2a-9d1e-0c6f1d2b3a4e";
const SEAN = { email: "sean@example.com", userId: "u1" };

const PERSON = {
  codeUsed: null,
  email: "ivy@example.com",
  hasBusiness: false,
  locale: "en",
  onWaitlist: false,
} as PersonDetail;

const deps = (operator: typeof SEAN | null): OpsRouteDeps => ({
  operator: async () => operator,
  log: vi.fn(),
  kick: vi.fn(),
  sendCode: vi.fn(async () => undefined),
  proposals: {
    findings: vi.fn(
      async () => ({ interviewId: INTERVIEW, locale: "en" }) as Findings
    ),
    replace: vi.fn(async () => true),
    save: vi.fn(async () => ({ savedAt: new Date(0), version: 3 })),
  },
  sendProposals: vi.fn(async () => "sent" as const),
  store: {
    createCode: vi.fn(async () => true),
    setCodeActive: vi.fn(async () => true),
    emailQuestionsAgain: vi.fn(async () => true),
    markCodeSent: vi.fn(async () => undefined),
    openCode: vi.fn(async () => "MAISON-26"),
    person: vi.fn(async () => PERSON),
    prepareAgain: vi.fn(async () => true),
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
      handleEmailCode,
      handleEmailQuestions,
      handlePrepareAgain,
      handleSaveProposals,
      handleSendProposals,
      handleUploadProposals,
    ]) {
      const d = deps(null);
      const response = await handler(post({ id: ID, interviewId: ID }), d);
      expect(response.status).toBe(404);
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      expect(d.store.person).not.toHaveBeenCalled();
      expect(d.store.prepareAgain).not.toHaveBeenCalled();
      expect(d.store.emailQuestionsAgain).not.toHaveBeenCalled();
      expect(d.sendCode).not.toHaveBeenCalled();
      expect(d.sendProposals).not.toHaveBeenCalled();
      expect(d.proposals.findings).not.toHaveBeenCalled();
      expect(d.proposals.save).not.toHaveBeenCalled();
      expect(d.kick).not.toHaveBeenCalled();
    }
  });

  it("refuse a body that isn't sent as JSON, as a cross-origin form would be", async () => {
    const d = deps(SEAN);
    const response = await handlePrepareAgain(
      new Request("http://localhost/api/ops/x", {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({ id: "u2" }),
      }),
      d
    );
    expect(response.status).toBe(400);
    expect(d.store.prepareAgain).not.toHaveBeenCalled();
  });

  it("prepares again only when the store allows it", async () => {
    const d = deps(SEAN);
    const again = await handlePrepareAgain(
      post({ id: "u2", withoutWebsite: true }),
      d
    );
    expect(again.status).toBe(200);
    expect(d.store.prepareAgain).toHaveBeenCalledWith("u2", {
      withoutWebsite: true,
    });
    vi.mocked(d.store.prepareAgain).mockResolvedValueOnce(false);
    expect((await handlePrepareAgain(post({ id: "u2" }), d)).status).toBe(409);
    expect(d.kick).toHaveBeenCalledOnce();
  });

  it("tries the questions email again only when the store allows it", async () => {
    const d = deps(SEAN);
    expect((await handleEmailQuestions(post({ id: "u2" }), d)).status).toBe(
      200
    );
    vi.mocked(d.store.emailQuestionsAgain).mockResolvedValueOnce(false);
    expect((await handleEmailQuestions(post({ id: "u2" }), d)).status).toBe(
      409
    );
    expect(d.kick).toHaveBeenCalledOnce();
  });

  it("emails the open code, and records it only when the email went", async () => {
    const d = deps(SEAN);
    expect((await handleEmailCode(post({ id: "u2" }), d)).status).toBe(200);
    expect(d.sendCode).toHaveBeenCalledExactlyOnceWith({
      code: "MAISON-26",
      hasAccount: true,
      locale: "en",
      to: PERSON.email,
    });
    expect(d.store.markCodeSent).toHaveBeenCalledExactlyOnceWith("u2");
    expect(JSON.stringify(vi.mocked(d.log).mock.calls)).not.toContain(
      PERSON.email
    );

    const lines: string[] = [];
    const restore = setLogWriter((line) => {
      lines.push(line);
    });
    vi.mocked(d.sendCode).mockRejectedValueOnce(new Error("refused"));
    expect((await handleEmailCode(post({ id: "u2" }), d)).status).toBe(502);
    setLogWriter(restore);
    expect(lines.join()).not.toContain(PERSON.email);
    expect(d.store.markCodeSent).toHaveBeenCalledOnce();
  });

  it("emails no code to someone who has one, or when none is open", async () => {
    const d = deps(SEAN);
    vi.mocked(d.store.person).mockResolvedValueOnce({
      ...PERSON,
      codeUsed: "MAISON-26",
    });
    expect((await handleEmailCode(post({ id: "u2" }), d)).status).toBe(409);
    vi.mocked(d.store.openCode).mockResolvedValueOnce(null);
    expect((await handleEmailCode(post({ id: "u2" }), d)).status).toBe(409);
    vi.mocked(d.store.person).mockResolvedValueOnce(null);
    expect((await handleEmailCode(post({ id: "u2" }), d)).status).toBe(404);
    expect(d.sendCode).not.toHaveBeenCalled();
  });

  it("saves an upload, or says what is wrong with it", async () => {
    const d = deps(SEAN);
    const send = (file: string) =>
      handleUploadProposals(post({ interviewId: INTERVIEW, file }), d);
    const good = JSON.stringify(upload());
    expect((await send(good)).status).toBe(201);
    expect(d.proposals.replace).toHaveBeenCalledWith(
      INTERVIEW,
      readUpload(good, { interviewId: INTERVIEW, locale: "en" })
    );

    const refused = await send("Sorry, I can’t do that.");
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({
      message: expect.stringContaining("We couldn’t use that file."),
    });
    expect(d.proposals.replace).toHaveBeenCalledOnce();

    // Sent in the meantime, or no finished interview.
    vi.mocked(d.proposals.replace).mockResolvedValueOnce(false);
    expect((await send(good)).status).toBe(409);
    vi.mocked(d.proposals.findings).mockResolvedValueOnce(null);
    expect((await send(good)).status).toBe(404);
  });

  it("saves edits that could be sent, over the version Sean has", async () => {
    const d = deps(SEAN);
    const read = readUpload(JSON.stringify(upload()), {
      interviewId: INTERVIEW,
      locale: "en",
    });
    const shown = read.ok ? read.shown : null;
    const save = (body: unknown) =>
      handleSaveProposals(
        post({ interviewId: ID, version: 2, shown: body }),
        d
      );
    const saved = await save(shown);
    expect(await saved.json()).toMatchObject({ version: 3 });
    expect(d.proposals.save).toHaveBeenCalledWith(ID, 2, shown);

    vi.mocked(d.proposals.save).mockResolvedValueOnce(null);
    expect((await save(shown)).status).toBe(409);
    const [first, ...rest] = shown?.builds ?? [];
    for (const change of [
      { name: "" },
      { fullPrice: 0 },
      { fullPrice: 1.5 },
      { icon: "rocket" },
      { why: "An extra field the customer would get" },
    ]) {
      const builds = [{ ...first, ...change }, ...rest];
      expect((await save({ ...shown, builds })).status).toBe(400);
    }
    expect(d.proposals.save).toHaveBeenCalledTimes(2);
  });

  it("sends proposals and logs who, and says when it can't", async () => {
    const d = deps(SEAN);
    const send = () =>
      handleSendProposals(post({ interviewId: ID, version: 2 }), d);
    expect((await send()).status).toBe(200);
    expect(d.sendProposals).toHaveBeenCalledWith(ID, 2);
    expect(d.log).toHaveBeenCalledExactlyOnceWith(SEAN, "proposals_send", {
      interview_id: ID,
    });
    vi.mocked(d.sendProposals).mockResolvedValueOnce("changed");
    expect((await send()).status).toBe(409);
    vi.mocked(d.sendProposals).mockResolvedValueOnce("not_found");
    expect((await send()).status).toBe(404);
    const restore = setLogWriter(() => undefined);
    vi.mocked(d.sendProposals).mockRejectedValueOnce(
      new EmailError("validation_error", "Resend says: not verified.")
    );
    const refused = await send();
    expect(refused.status).toBe(502);
    expect(await refused.json()).toMatchObject({
      reason: "Resend says: not verified.",
    });
    setLogWriter(restore);
    expect(d.log).toHaveBeenCalledOnce();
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
