import { beforeEach, describe, expect, it, vi } from "vitest";

// next/navigation's notFound throws to stop rendering; mimic that.
class NotFound extends Error {}

const getSessionMock = vi.fn();
const lines: string[] = [];

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound("not found");
  },
}));
vi.mock("@repo/auth/session", () => ({ getSession: getSessionMock }));

process.env.OPERATOR_EMAILS = " Sean@Example.com , ops@example.com,";

const { setLogWriter } = await import("@repo/log");
const {
  currentOperator,
  logOps,
  operatorOf,
  opsNotFound,
  parseOperatorEmails,
  requireOperator,
} = await import("./access");

setLogWriter((line) => lines.push(line));

const session = (email: string, emailVerified: boolean) => ({
  session: { id: "s1", userId: "u1" },
  user: { id: "u1", email, emailVerified },
});

const notFoundOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    return error instanceof NotFound;
  }
  return false;
};

describe("parseOperatorEmails", () => {
  it("trims, lowercases and drops empty entries", () => {
    expect([...parseOperatorEmails(" A@x.com ,b@x.com,, ")]).toEqual([
      "a@x.com",
      "b@x.com",
    ]);
  });

  it("is empty for a missing or empty value", () => {
    expect(parseOperatorEmails(undefined).size).toBe(0);
    expect(parseOperatorEmails("").size).toBe(0);
  });
});

describe("operatorOf", () => {
  const allowed = parseOperatorEmails("sean@example.com");

  it("accepts a verified listed email, whatever its case", () => {
    expect(operatorOf(session("SEAN@example.com", true), allowed)).toEqual({
      email: "sean@example.com",
      userId: "u1",
    });
  });

  it("refuses a listed but unverified email", () => {
    expect(operatorOf(session("sean@example.com", false), allowed)).toBeNull();
  });

  it("refuses an unlisted email and no session", () => {
    expect(operatorOf(session("user@example.com", true), allowed)).toBeNull();
    expect(operatorOf(null, allowed)).toBeNull();
  });

  it("refuses everyone when the list is empty", () => {
    expect(operatorOf(session("", true), new Set())).toBeNull();
    expect(operatorOf(session("sean@example.com", true), new Set())).toBeNull();
  });
});

describe("requireOperator", () => {
  beforeEach(() => {
    getSessionMock.mockReset();
  });

  it("is a 404 when signed out", async () => {
    getSessionMock.mockResolvedValue(null);
    expect(await notFoundOf(requireOperator())).toBe(true);
  });

  it("is a 404 for a verified user who isn't an operator", async () => {
    getSessionMock.mockResolvedValue(session("user@example.com", true));
    expect(await notFoundOf(requireOperator())).toBe(true);
  });

  it("is a 404 for an operator's address that isn't verified", async () => {
    getSessionMock.mockResolvedValue(session("sean@example.com", false));
    expect(await notFoundOf(requireOperator())).toBe(true);
  });

  it("returns the operator, reading the session on every call", async () => {
    getSessionMock.mockResolvedValue(session("sean@example.com", true));
    expect(await requireOperator()).toEqual({
      email: "sean@example.com",
      userId: "u1",
    });
    getSessionMock.mockResolvedValue(null);
    expect(await currentOperator()).toBeNull();
    expect(getSessionMock).toHaveBeenCalledTimes(2);
  });
});

describe("route helpers", () => {
  it("opsNotFound is an uncached 404", async () => {
    const response = opsNotFound();
    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ error: "not_found" });
  });

  it("logOps writes who and which interview, nothing else", () => {
    lines.length = 0;
    logOps({ email: "sean@example.com", userId: "u1" }, "view", {
      interview_id: "i1",
    });
    const line = JSON.parse(lines[0] as string);
    expect(line).toMatchObject({
      msg: "ops.view",
      operator_user_id: "u1",
      interview_id: "i1",
    });
    expect(lines[0]).not.toContain("sean@example.com");
  });
});
