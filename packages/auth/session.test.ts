import { beforeEach, describe, expect, it, vi } from "vitest";

// next/navigation's redirect throws to stop rendering; mimic that.
class Redirect extends Error {
  readonly url: string;
  constructor(url: string) {
    super(`redirect ${url}`);
    this.url = url;
  }
}

const getSessionMock = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "better-auth.session_token=x" }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Redirect(url);
  },
}));
vi.mock("./server", () => ({
  auth: { api: { getSession: getSessionMock } },
}));

const { getSession, requireSession, verifiedUserId } = await import(
  "./session"
);

const session = (emailVerified: boolean) => ({
  session: { id: "s1", userId: "u1" },
  user: { id: "u1", email: "a@example.com", emailVerified },
});

const redirectOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof Redirect) {
      return error.url;
    }
    throw error;
  }
  return null;
};

describe("session helpers", () => {
  beforeEach(() => {
    getSessionMock.mockReset();
  });

  it("reads the session from the database, never the cookie cache", async () => {
    getSessionMock.mockResolvedValue(null);
    await getSession();
    expect(getSessionMock).toHaveBeenCalledWith(
      expect.objectContaining({ query: { disableCookieCache: true } })
    );
    const { headers } = getSessionMock.mock.calls[0]?.[0] as {
      headers: Headers;
    };
    expect(headers.get("cookie")).toContain("session_token");
  });

  it("getSession returns null when signed out", async () => {
    getSessionMock.mockResolvedValue(null);
    expect(await getSession()).toBeNull();
  });

  it("requireSession sends a signed-out visitor to /sign-in", async () => {
    getSessionMock.mockResolvedValue(null);
    expect(await redirectOf(requireSession())).toBe("/sign-in");
  });

  it("requireSession sends an unverified user to /sign-in", async () => {
    getSessionMock.mockResolvedValue(session(false));
    expect(await redirectOf(requireSession())).toBe("/sign-in");
  });

  it("verifiedUserId is null unless signed in and verified", async () => {
    getSessionMock.mockResolvedValue(null);
    expect(await verifiedUserId()).toBeNull();
    getSessionMock.mockResolvedValue(session(false));
    expect(await verifiedUserId()).toBeNull();
    getSessionMock.mockResolvedValue(session(true));
    expect(await verifiedUserId()).toBe("u1");
  });

  it("requireSession returns a verified user's session", async () => {
    getSessionMock.mockResolvedValue(session(true));
    expect(await requireSession()).toEqual(session(true));
  });
});
