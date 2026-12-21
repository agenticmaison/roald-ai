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

describe("sendNoticeEmail without RESEND_TOKEN", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("logs the options-ready link outside production, without the address", async () => {
    vi.stubEnv("RESEND_TOKEN", "");
    vi.stubEnv("NODE_ENV", "development");
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const { sendNoticeEmail } = await import("./send");
    await sendNoticeEmail({
      kind: "options_ready",
      locale: "en",
      to: "owner@example.com",
      url: "http://localhost:3000/options",
    });
    const line = info.mock.calls[0]?.[0] as string;
    expect(JSON.parse(line)).toMatchObject({
      msg: "email.dev_link",
      kind: "options_ready",
      url: "http://localhost:3000/options",
    });
    expect(line).not.toContain("owner@example.com");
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
