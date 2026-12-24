import { render } from "@react-email/components";
import { type Locale, loadMessages } from "@repo/internationalization";
import { Resend } from "resend";
import { keys } from "./keys";
import { AuthEmail, type EmailDetailRow } from "./templates/auth-email";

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

/**
 * Sends a Roald email in the user's locale.
 *
 * With RESEND_TOKEN set, it goes through Resend. Without it, outside
 * production only, it logs one JSON line (no customer address).
 * In production a missing token is an error.
 */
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
  const { RESEND_FROM, RESEND_TOKEN } = keys();

  if (!RESEND_TOKEN) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("RESEND_TOKEN is not set: cannot send email.");
    }
    // Development only. No address: logs carry no customer data.
    console.info(
      JSON.stringify({
        level: "info",
        msg: url ? "email.dev_link" : "email.dev_notice",
        kind,
        locale,
        ...(url ? { url } : {}),
      })
    );
    return;
  }
  if (!RESEND_FROM) {
    throw new Error("RESEND_FROM is not set: cannot send email.");
  }

  const messages = await loadMessages(locale);
  const text = messages.email[MESSAGE_GROUP[kind]];
  const action = "action" in text ? text.action : undefined;
  const minimal = kind === "options_ready";
  const html = await render(
    AuthEmail({
      action,
      body: minimal ? undefined : text.body,
      fallback: url ? messages.email.fallback : undefined,
      heading: text.heading,
      ignore: minimal ? undefined : text.ignore,
      lang: locale,
      preview: text.preview,
      url,
      wordmark: minimal ? undefined : messages.common.wordmark,
    })
  );

  const { error } = await new Resend(RESEND_TOKEN).emails.send(
    {
      from: RESEND_FROM,
      to,
      subject: text.subject,
      html,
    },
    idempotencyKey ? { idempotencyKey } : undefined
  );
  if (error) {
    throw new Error(`Resend refused the ${kind} email: ${error.name}`);
  }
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
 * operator alert). Same delivery and dev-logging rules as sendAuthEmail:
 * without RESEND_TOKEN outside production, logs only kind, locale and url
 * (never addresses, names or figures).
 */
export const sendCustomEmail = async (
  input: CustomEmailInput
): Promise<void> => {
  const recipients =
    typeof input.to === "string"
      ? [input.to.trim()].filter(Boolean)
      : input.to.map((r) => r.trim()).filter(Boolean);
  if (recipients.length === 0) {
    return;
  }

  const { RESEND_FROM, RESEND_TOKEN } = keys();
  if (!RESEND_TOKEN) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("RESEND_TOKEN is not set: cannot send email.");
    }
    console.info(
      JSON.stringify({
        level: "info",
        msg: input.url ? "email.dev_link" : "email.dev_notice",
        kind: input.kind,
        locale: input.locale,
        ...(input.url ? { url: input.url } : {}),
      })
    );
    return;
  }
  if (!RESEND_FROM) {
    throw new Error("RESEND_FROM is not set: cannot send email.");
  }

  const messages = await loadMessages(input.locale);
  const html = await render(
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
  );

  const { error } = await new Resend(RESEND_TOKEN).emails.send(
    {
      from: RESEND_FROM,
      to: recipients.length === 1 ? (recipients[0] as string) : recipients,
      subject: input.subject,
      html,
    },
    input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : undefined
  );
  if (error) {
    throw new Error(`Resend refused the ${input.kind} email: ${error.name}`);
  }
};
