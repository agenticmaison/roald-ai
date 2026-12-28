import "server-only";
import { getPool } from "@repo/database";
import { sendProposalsEmail } from "@repo/email/send";
import {
  createPgProposalsStore,
  type ProposalsStore,
  type SendOutcome,
} from "./store";

// The proposals wired to the real database and email.

let store: ProposalsStore | undefined;

export const proposalsStore = (): ProposalsStore => {
  store ??= createPgProposalsStore(getPool());
  return store;
};

/** Sean's "Send now". Throws if the email fails, and then nothing is sent. */
export const sendProposals = (
  interviewId: string,
  version: number
): Promise<SendOutcome> =>
  proposalsStore().send(
    interviewId,
    version,
    ({ email, locale, timeZone }, offerEndsAt) =>
      sendProposalsEmail({ locale, offerEndsAt, timeZone, to: email })
  );
