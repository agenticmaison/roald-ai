import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

const CAL_PAGE = /^[\w.-]+\/[\w.-]+$/;

/** Null until booking is set up. */
export const booking = () => {
  const { CAL_LINK: link, CAL_WEBHOOK_SECRET: secret } = keys();
  return link && secret ? { link, secret } : null;
};

export const keys = () =>
  createEnv({
    emptyStringAsUndefined: true,
    skipValidation: process.env.SKIP_ENV_VALIDATION === "true",
    server: {
      // Where customers reach a person.
      CONTACT_EMAIL: z.email().default("hello@agenticmaison.com"),
      // Booking calls: the Cal.com page people book on, as "name/event", and
      // the secret of its webhook. Without both, "Book a call" is an email.
      CAL_LINK: z
        .string()
        .regex(CAL_PAGE, 'Use "name/event", without https://.')
        .optional(),
      CAL_WEBHOOK_SECRET: z.string().min(20).optional(),
    },
    runtimeEnv: {
      CAL_LINK: process.env.CAL_LINK,
      CAL_WEBHOOK_SECRET: process.env.CAL_WEBHOOK_SECRET,
      CONTACT_EMAIL: process.env.CONTACT_EMAIL,
    },
  });
