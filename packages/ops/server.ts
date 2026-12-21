import "server-only";
import { getPool } from "@repo/database";
import { sendAuthEmail } from "@repo/email/send";
import { createPgOpsStore, type InviteLink, type OpsStore } from "./store";

// The operator screens' store, on the shared pool.

let store: OpsStore | undefined;

export const opsStore = (): OpsStore => {
  store ??= createPgOpsStore(getPool());
  return store;
};

const TRAILING_SLASH = /\/$/;

/** Emails an invited person their link to set a password. */
export const sendInvite = async (
  { email, locale, token }: InviteLink,
  opts?: { idempotencyKey?: string }
): Promise<void> => {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  await sendAuthEmail({
    idempotencyKey: opts?.idempotencyKey,
    kind: "invite",
    locale,
    to: email,
    url: `${appUrl.replace(TRAILING_SLASH, "")}/invite?token=${token}&locale=${locale}`,
  });
};
