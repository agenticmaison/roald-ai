import { afterEach, describe, expect, it, vi } from "vitest";
import { sendAuthEmail } from "./send";

const input = {
  kind: "invite",
  locale: "zh-Hant",
  to: "owner@example.com",
  url: "http://localhost:3000/invite?token=t",
} as const;

describe("sendAuthEmail without RESEND_TOKEN", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("logs the link as one JSON line outside production, without the address", async () => {
    vi.stubEnv("RESEND_TOKEN", "");
    vi.stubEnv("NODE_ENV", "development");
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);

    await sendAuthEmail(input);

    expect(info).toHaveBeenCalledTimes(1);
    const line = info.mock.calls[0]?.[0] as string;
    expect(JSON.parse(line)).toEqual({
      level: "info",
      msg: "email.dev_link",
      kind: "invite",
      locale: "zh-Hant",
      url: input.url,
    });
    expect(line).not.toContain("owner@example.com");
  });

  it("fails in production", async () => {
    vi.stubEnv("RESEND_TOKEN", "");
    vi.stubEnv("NODE_ENV", "production");
    await expect(sendAuthEmail(input)).rejects.toThrow("RESEND_TOKEN");
  });
});

describe("sendAuthEmail with RESEND_TOKEN", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("sends the email in the user's locale through Resend", async () => {
    vi.stubEnv("RESEND_TOKEN", "re_test_token");
    vi.stubEnv("RESEND_FROM", "roald@example.com");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: "email_1" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );

    await sendAuthEmail({ ...input, kind: "reset_password" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as {
      html: string;
      subject: string;
      to: string;
    };
    expect(body.subject).toBe("重設你的 Roald 密碼");
    expect(body.to).toBe("owner@example.com");
    expect(body.html).toContain('lang="zh-Hant"');
    expect(body.html).toContain(input.url.replace("&", "&amp;"));
  });
});

describe("sendProposalsEmail", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("gives the deadline where the customer is, and names the time zone", async () => {
    vi.stubEnv("RESEND_TOKEN", "re_test_token");
    vi.stubEnv("RESEND_FROM", "roald@example.com");
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => Response.json({ id: "email_3" }));
    const { sendProposalsEmail } = await import("./send");
    const send = async (locale: "en" | "zh-Hant", timeZone: string | null) => {
      await sendProposalsEmail({
        locale,
        offerEndsAt: new Date("2026-12-29T10:00:00Z"),
        timeZone,
        to: "owner@example.com",
      });
      const [, init] = fetchMock.mock.lastCall as [string, RequestInit];
      return JSON.parse(String(init.body)) as { html: string; subject: string };
    };

    const english = await send("en", "Asia/Taipei");
    expect(english.subject).toBe("Your three proposals are ready");
    expect(english.html).toContain(
      "Book a call by 6:00 pm, Tuesday 29 December (Taiwan Standard Time) and the price is 50% off."
    );
    expect(english.html).toContain("/proposals?locale=en");
    expect((await send("en", null)).html).toContain(
      "10:00 am, Tuesday 29 December (UTC)"
    );
    expect((await send("zh-Hant", "Asia/Taipei")).html).toContain(
      "12月29日星期二 下午6:00"
    );
  });
});

describe("sendWaitlistEmail", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("logs a dev notice without the address when RESEND_TOKEN is unset", async () => {
    vi.stubEnv("RESEND_TOKEN", "");
    vi.stubEnv("NODE_ENV", "development");
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const { sendWaitlistEmail } = await import("./send");

    await sendWaitlistEmail({ locale: "en", to: "owner@example.com" });

    const line = info.mock.calls[0]?.[0] as string;
    expect(JSON.parse(line)).toEqual({
      level: "info",
      msg: "email.dev_notice",
      kind: "waitlist_joined",
      locale: "en",
    });
    expect(line).not.toContain("owner@example.com");
  });

  it("sends a linkless confirmation email through Resend", async () => {
    vi.stubEnv("RESEND_TOKEN", "re_test_token");
    vi.stubEnv("RESEND_FROM", "roald@example.com");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: "email_2" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    const { sendWaitlistEmail } = await import("./send");

    await sendWaitlistEmail({ locale: "en", to: "owner@example.com" });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as {
      html: string;
      subject: string;
    };
    expect(body.subject).toBe("You've joined the Roald waitlist");
    expect(body.html).toContain("You&#x27;ve joined the waitlist");
  });
});

describe("sendCustomEmail", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("logs a dev link without addresses or figures when RESEND_TOKEN is unset", async () => {
    vi.stubEnv("RESEND_TOKEN", "");
    vi.stubEnv("NODE_ENV", "development");
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const { sendCustomEmail } = await import("./send");

    await sendCustomEmail({
      kind: "operator_choice",
      locale: "en",
      to: ["sean@example.com"],
      subject: "[Roald] Build chosen: Acme",
      preview: "Acme chose a build.",
      heading: "Build chosen",
      details: [{ label: "Amount", value: "HK$3,000" }],
      url: "http://localhost:3000/ops/interviews/123#choice",
    });

    expect(info).toHaveBeenCalledTimes(1);
    const line = info.mock.calls[0]?.[0] as string;
    expect(JSON.parse(line)).toEqual({
      level: "info",
      msg: "email.dev_link",
      kind: "operator_choice",
      locale: "en",
      url: "http://localhost:3000/ops/interviews/123#choice",
    });
    expect(line).not.toContain("sean@example.com");
    expect(line).not.toContain("HK$3,000");
  });

  it("sends structured detail rows through Resend", async () => {
    vi.stubEnv("RESEND_TOKEN", "re_test_token");
    vi.stubEnv("RESEND_FROM", "roald@example.com");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: "email_3" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    const { sendCustomEmail } = await import("./send");

    await sendCustomEmail({
      kind: "deposit_invoice",
      locale: "en",
      to: "owner@example.com",
      subject: "Your Roald deposit invoice (RLD-ABCDEF)",
      preview: "HK$3,000 deposit invoice.",
      heading: "Deposit invoice",
      details: [
        { label: "Invoice / Reference", value: "RLD-ABCDEF" },
        { label: "Deposit due now", value: "HK$3,000" },
      ],
      action: "View invoice",
      url: "http://localhost:3000/proposals/deposit",
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as {
      html: string;
      subject: string;
      to: string;
    };
    expect(body.to).toBe("owner@example.com");
    expect(body.html).toContain("RLD-ABCDEF");
    expect(body.html).toContain("HK$3,000");
  });
});
