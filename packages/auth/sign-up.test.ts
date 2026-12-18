import { beforeEach, describe, expect, it, vi } from "vitest";

const signUpEmail = vi.fn();
const sendVerificationEmail = vi.fn();
const query = vi.fn();
const createBusiness = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@repo/database", () => ({ query }));
vi.mock("./businesses", () => ({ createBusiness }));
vi.mock("./server", () => ({
  auth: { api: { signUpEmail, sendVerificationEmail } },
}));

const { signUpWithBusiness } = await import("./sign-up");

const data = {
  email: "owner@example.com",
  password: "correct horse",
  businessName: "Tai Kee Trading",
  website: "taikee.com.hk",
  websiteHost: "taikee.com.hk",
  staffCount: "6-20",
  role: "owner",
  roleOther: undefined,
} as const;

describe("signUpWithBusiness", () => {
  beforeEach(() => {
    for (const mock of [
      signUpEmail,
      sendVerificationEmail,
      query,
      createBusiness,
    ]) {
      mock.mockReset();
    }
    signUpEmail.mockResolvedValue({ user: { id: "u1" } });
    query.mockResolvedValue([{ "?column?": 1 }]);
  });

  it("saves the business, then sends the verification email", async () => {
    await signUpWithBusiness(data);
    expect(createBusiness).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerUserId: "u1",
        websiteHost: "taikee.com.hk",
        locale: "en",
      })
    );
    expect(sendVerificationEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        body: { email: "owner@example.com", callbackURL: "/verify-email" },
      })
    );
  });

  it("deletes the new user and sends nothing when the business can't be saved", async () => {
    createBusiness.mockRejectedValue(new Error("insert failed"));
    await expect(signUpWithBusiness(data)).rejects.toThrow("insert failed");
    expect(query).toHaveBeenLastCalledWith('DELETE FROM "user" WHERE id = $1', [
      "u1",
    ]);
    expect(sendVerificationEmail).not.toHaveBeenCalled();
  });

  it("writes and sends nothing for an address that already has an account", async () => {
    // Better Auth answers with a look-alike user that was never saved.
    query.mockResolvedValue([]);
    await signUpWithBusiness(data);
    expect(createBusiness).not.toHaveBeenCalled();
    expect(sendVerificationEmail).not.toHaveBeenCalled();
  });
});
