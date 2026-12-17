import { render } from "@react-email/components";
import { type Locale, loadMessages } from "@repo/internationalization";
import { Resend } from "resend";
import { keys } from "./keys";
import { AuthEmail } from "./templates/auth-email";

export type AuthEmailKind = "verify_email" | "reset_password";

interface SendAuthEmailInput {
  readonly kind: AuthEmailKind;
  readonly locale: Locale;
  readonly to: string;
  readonly url: string;
}

const MESSAGE_GROUP = {
  verify_email: "verify",
  reset_password: "reset",
} as const;

/**
 * Sends a verification or password-reset email in the user's locale.
 *
 * With RESEND_TOKEN set, it goes through Resend. Without it, outside
 * production only, the link is logged as one JSON line so local sign-up works.
 * In production a missing token is an error.
 */
export const sendAuthEmail = async ({
  kind,
  locale,
  to,
  url,
}: SendAuthEmailInput): Promise<void> => {
  const { RESEND_FROM, RESEND_TOKEN } = keys();

  if (!RESEND_TOKEN) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("RESEND_TOKEN is not set: cannot send email.");
    }
    // Development only. No address: logs carry no customer data.
    console.info(
      JSON.stringify({
        level: "info",
        msg: "email.dev_link",
        kind,
        locale,
        url,
      })
    );
    return;
  }
  if (!RESEND_FROM) {
    throw new Error("RESEND_FROM is not set: cannot send email.");
  }

  const messages = await loadMessages(locale);
  const text = messages.email[MESSAGE_GROUP[kind]];
  const html = await render(
    AuthEmail({
      action: text.action,
      body: text.body,
      fallback: messages.email.fallback,
      heading: text.heading,
      ignore: text.ignore,
      lang: locale,
      preview: text.preview,
      url,
      wordmark: messages.common.wordmark,
    })
  );

  const { error } = await new Resend(RESEND_TOKEN).emails.send({
    from: RESEND_FROM,
    to,
    subject: text.subject,
    html,
  });
  if (error) {
    throw new Error(`Resend refused the ${kind} email: ${error.name}`);
  }
};
