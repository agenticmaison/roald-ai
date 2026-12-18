import "server-only";
import { getPool } from "@repo/database";
import { sendNoticeEmail } from "@repo/email/send";
import { type ApprovedAccount, createPgOpsStore, type OpsStore } from "./store";

// The operator screens' store, on the shared pool.

let store: OpsStore | undefined;

export const opsStore = (): OpsStore => {
  store ??= createPgOpsStore(getPool());
  return store;
};

const TRAILING_SLASH = /\/$/;

/** Emails the user that their account is approved, with a link to the app. */
export const notifyApproved = async ({
  email,
  locale,
}: ApprovedAccount): Promise<void> => {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  await sendNoticeEmail({
    kind: "account_approved",
    locale,
    to: email,
    url: `${appUrl.replace(TRAILING_SLASH, "")}/`,
  });
};
