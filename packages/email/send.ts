import { render } from "@react-email/components";
import { type Locale, loadMessages } from "@repo/internationalization";
import { deadlineText } from "@repo/internationalization/moment";
import { Resend } from "resend";
import { keys } from "./keys";
import { AuthEmail, type EmailDetailRow } from "./templates/auth-email";
import { MessageEmail } from "./templates/message-email";

export type { EmailDetailRow } from "./templates/auth-email";

export type AuthEmailKind = "invite" | "reset_password";

/** News for the user, with a link to act on it. */
export type NoticeEmailKind = "options_ready";

type LinkEmailKind = AuthEmailKind | NoticeEmailKind;
type EmailKind = LinkEmailKind | "waitlist_joined";

interface SendEmailInput<K extends LinkEmailKind> {
  readonly idempotencyKey?: string;
  readonly kind: K;
  readonly locale: Locale;
  readonly to: string;
  readonly url: string;
}

const MESSAGE_GROUP = {
  invite: "invite",
  reset_password: "reset",
  options_ready: "optionsReady",
  waitlist_joined: "waitlistJoined",
} as const;

interface Delivery {
  /** What development logs in place of sending. Never the address. */
  readonly dev: Record<string, unknown> & { readonly msg: string };
  readonly html: () => Promise<string>;
  readonly idempotencyKey?: string;
  readonly kind: string;
  readonly locale: Locale;
  readonly subject: string;
  readonly to: string | string[];
}

/**
 * With RESEND_TOKEN set, the email goes through Resend. Without it, outside
 * production only, it logs one JSON line. In production a missing token is an
 * error.
 */
const deliver = async ({
  dev,
  html,
  idempotencyKey,
  kind,
  locale,
  subject,
  to,
}: Delivery): Promise<void> => {
  const { RESEND_FROM, RESEND_TOKEN } = keys();
  if (!RESEND_TOKEN) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("RESEND_TOKEN is not set: cannot send email.");
    }
    console.info(JSON.stringify({ level: "info", ...dev, kind, locale }));
    return;
  }
  if (!RESEND_FROM) {
    throw new Error("RESEND_FROM is not set: cannot send email.");
  }
  const { error } = await new Resend(RESEND_TOKEN).emails.send(
    { from: RESEND_FROM, to, subject, html: await html() },
    idempotencyKey ? { idempotencyKey } : undefined
  );
  if (error) {
    throw new Error(`Resend refused the ${kind} email: ${error.name}`);
  }
};

const devLine = (url?: string) =>
  url ? { msg: "email.dev_link", url } : { msg: "email.dev_notice" };

/** Sends a Roald email in the user's locale. */
const sendEmail = async ({
  idempotencyKey,
  kind,
  locale,
  to,
  url,
}: {
  readonly idempotencyKey?: string;
  readonly kind: EmailKind;
  readonly locale: Locale;
  readonly to: string;
  readonly url?: string;
}): Promise<void> => {
  const messages = await loadMessages(locale);
  const text = messages.email[MESSAGE_GROUP[kind]];
  const minimal = kind === "options_ready";
  await deliver({
    dev: devLine(url),
    html: () =>
      render(
        AuthEmail({
          action: "action" in text ? text.action : undefined,
          body: minimal ? undefined : text.body,
          fallback: url ? messages.email.fallback : undefined,
          heading: text.heading,
          ignore: minimal ? undefined : text.ignore,
          lang: locale,
          preview: text.preview,
          url,
          wordmark: minimal ? undefined : messages.common.wordmark,
        })
      ),
    idempotencyKey,
    kind,
    locale,
    subject: text.subject,
    to,
  });
};

const TRAILING_SLASH = /\/$/;

/** An address in the app that opens in the reader's language. */
const appLink = (path: string, locale: Locale): string =>
  `${(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(TRAILING_SLASH, "")}${path}?locale=${locale}`;

/** The 6-digit number that confirms a new account's address. */
export const sendNumberEmail = async ({
  locale,
  number,
  to,
}: {
  readonly locale: Locale;
  readonly number: string;
  readonly to: string;
}): Promise<void> => {
  const messages = await loadMessages(locale);
  const text = messages.email.number;
  await deliver({
    dev: { msg: "email.dev_number", number },
    html: () =>
      render(
        MessageEmail({
          body: [text.body],
          brand: messages.common.brand,
          footer: text.footer,
          heading: text.heading,
          lang: locale,
          number,
          preview: text.body,
          seal: appLink("/icon.png", locale),
        })
      ),
    kind: "number",
    locale,
    // Two groups of three read more easily in a notification.
    subject: text.subject.replace(
      "{number}",
      `${number.slice(0, 3)} ${number.slice(3)}`
    ),
    to,
  });
};

const STEP_EMAIL = {
  /** No invite code: we will email to arrange a call. */
  interest: "/code",
  /** Their interview is prepared. */
  questions: "/",
} as const;

/** News about joining, with one button into the app. */
export const sendStepEmail = async ({
  idempotencyKey,
  kind,
  locale,
  to,
}: {
  readonly idempotencyKey: string;
  readonly kind: keyof typeof STEP_EMAIL;
  readonly locale: Locale;
  readonly to: string;
}): Promise<void> => {
  const messages = await loadMessages(locale);
  const text = messages.email[kind];
  const url = appLink(STEP_EMAIL[kind], locale);
  await deliver({
    dev: devLine(url),
    html: () =>
      render(
        MessageEmail({
          action: text.action,
          body: [text.body, text.more],
          brand: messages.common.brand,
          footer: text.footer,
          heading: text.heading,
          lang: locale,
          preview: text.body,
          seal: appLink("/icon.png", locale),
          url,
        })
      ),
    idempotencyKey,
    kind,
    locale,
    subject: text.heading,
    to,
  });
};

/** The three proposals are ready, and when their 50% off ends. */
export const sendProposalsEmail = async ({
  locale,
  offerEndsAt,
  timeZone,
  to,
}: {
  readonly locale: Locale;
  readonly offerEndsAt: Date;
  /** Null: the deadline is given in UTC. */
  readonly timeZone: string | null;
  readonly to: string;
}): Promise<void> => {
  const messages = await loadMessages(locale);
  const text = messages.email.proposals;
  const url = appLink("/proposals", locale);
  const deadline = deadlineText(offerEndsAt, {
    locale,
    nameZone: true,
    timeZone,
  });
  await deliver({
    dev: devLine(url),
    html: () =>
      render(
        MessageEmail({
          action: text.action,
          body: [text.body, text.more.replace("{deadline}", deadline)],
          brand: messages.common.brand,
          footer: text.footer,
          heading: text.heading,
          lang: locale,
          preview: text.body,
          seal: appLink("/icon.png", locale),
          url,
        })
      ),
    kind: "proposals",
    locale,
    subject: text.heading,
    to,
  });
};

export interface CodeEmailInput {
  readonly code: string;
  /** Without one, the button leads to creating it. */
  readonly hasAccount: boolean;
  readonly locale: Locale;
  readonly to: string;
}

/** The invite code, from Sean, for someone who asked for a call. */
export const sendCodeEmail = async ({
  code,
  hasAccount,
  locale,
  to,
}: CodeEmailInput): Promise<void> => {
  const messages = await loadMessages(locale);
  const text = messages.email.code;
  const next = hasAccount ? text.account : text.waitlist;
  const body = text.body.replace("{code}", code);
  const url = appLink(hasAccount ? "/code" : "/create-account", locale);
  await deliver({
    dev: devLine(url),
    html: () =>
      render(
        MessageEmail({
          action: next.action,
          body: [body, next.more],
          brand: messages.common.brand,
          footer: next.footer,
          heading: text.heading,
          lang: locale,
          preview: body,
          seal: appLink("/icon.png", locale),
          url,
        })
      ),
    kind: "code",
    locale,
    subject: text.heading,
    to,
  });
};

export const sendAuthEmail = (
  input: SendEmailInput<AuthEmailKind>
): Promise<void> => sendEmail(input);

/**
 * Sends a notice with one link, such as "your options are ready", in the
 * user's locale. Same delivery rules as sendAuthEmail.
 */
export const sendNoticeEmail = (
  input: SendEmailInput<NoticeEmailKind>
): Promise<void> => sendEmail(input);

/** Confirms that someone joined the waitlist, in their locale. */
export const sendWaitlistEmail = (input: {
  readonly idempotencyKey?: string;
  readonly locale: Locale;
  readonly to: string;
}): Promise<void> => sendEmail({ ...input, kind: "waitlist_joined" });

export interface CustomEmailInput {
  readonly action?: string;
  readonly body?: string;
  readonly details?: readonly EmailDetailRow[];
  readonly heading: string;
  readonly idempotencyKey?: string;
  readonly ignore?: string;
  readonly kind: string;
  readonly locale: Locale;
  readonly note?: string;
  readonly preview: string;
  readonly subject: string;
  readonly to: string | readonly string[];
  readonly url?: string;
}

/**
 * Sends a structured transactional email (deposit invoice to customer, or
 * operator alert). Same delivery and dev-logging rules as sendAuthEmail
 * (never addresses, names or figures in the log).
 */
export const sendCustomEmail = async (
  input: CustomEmailInput
): Promise<void> => {
  const recipients = [input.to]
    .flat()
    .map((r) => r.trim())
    .filter(Boolean);
  if (recipients.length === 0) {
    return;
  }
  const messages = await loadMessages(input.locale);
  await deliver({
    dev: devLine(input.url),
    html: () =>
      render(
        AuthEmail({
          action: input.action,
          body: input.body,
          details: input.details,
          fallback: input.url ? messages.email.fallback : undefined,
          heading: input.heading,
          ignore: input.ignore,
          lang: input.locale,
          note: input.note,
          preview: input.preview,
          url: input.url,
          wordmark: messages.common.wordmark,
        })
      ),
    idempotencyKey: input.idempotencyKey,
    kind: input.kind,
    locale: input.locale,
    subject: input.subject,
    to: recipients.length === 1 ? (recipients[0] as string) : recipients,
  });
};
