import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export interface PaymentDetails {
  bank: {
    accountName: string;
    accountNumber: string;
    bankCode: string | null;
    bankName: string;
    swiftCode: string | null;
  } | null;
  fps: {
    accountName: string;
    fpsId: string;
  } | null;
  legalName: string;
}

export const keys = () =>
  createEnv({
    emptyStringAsUndefined: true,
    skipValidation: process.env.SKIP_ENV_VALIDATION === "true",
    server: {
      // Where users reach a person (deposit invoices, rounds after the free
      // two, a failed synthesis). Placeholder until Sean sets it.
      CONTACT_EMAIL: z.email().default("hello@roald.ai"),
      // "1" or "true" closes the launch offer early.
      LAUNCH_OFFER_CLOSED: z.enum(["0", "1", "true", "false"]).optional(),
      // Optional deposit transfer & invoice details. Never committed in code.
      PAYMENT_LEGAL_NAME: z.string().min(1).optional(),
      PAYMENT_FPS_ID: z.string().min(1).optional(),
      PAYMENT_FPS_NAME: z.string().min(1).optional(),
      PAYMENT_BANK_NAME: z.string().min(1).optional(),
      PAYMENT_BANK_CODE: z.string().min(1).optional(),
      PAYMENT_BANK_ACCOUNT_NUMBER: z.string().min(1).optional(),
      PAYMENT_BANK_ACCOUNT_NAME: z.string().min(1).optional(),
      PAYMENT_BANK_SWIFT: z.string().min(1).optional(),
    },
    runtimeEnv: {
      CONTACT_EMAIL: process.env.CONTACT_EMAIL,
      LAUNCH_OFFER_CLOSED: process.env.LAUNCH_OFFER_CLOSED,
      PAYMENT_LEGAL_NAME: process.env.PAYMENT_LEGAL_NAME,
      PAYMENT_FPS_ID: process.env.PAYMENT_FPS_ID,
      PAYMENT_FPS_NAME: process.env.PAYMENT_FPS_NAME,
      PAYMENT_BANK_NAME: process.env.PAYMENT_BANK_NAME,
      PAYMENT_BANK_CODE: process.env.PAYMENT_BANK_CODE,
      PAYMENT_BANK_ACCOUNT_NUMBER: process.env.PAYMENT_BANK_ACCOUNT_NUMBER,
      PAYMENT_BANK_ACCOUNT_NAME: process.env.PAYMENT_BANK_ACCOUNT_NAME,
      PAYMENT_BANK_SWIFT: process.env.PAYMENT_BANK_SWIFT,
    },
  });

/** Builds structured FPS / bank transfer details from env vars. */
export const paymentDetailsFromEnv = (
  env: Readonly<Record<string, string | undefined>> = process.env
): PaymentDetails => {
  const clean = (key: string): string | null => {
    const value = env[key]?.trim();
    return value ? value : null;
  };
  const legalName = clean("PAYMENT_LEGAL_NAME") ?? "Roald";
  const fpsId = clean("PAYMENT_FPS_ID");
  const bankName = clean("PAYMENT_BANK_NAME");
  const accountNumber = clean("PAYMENT_BANK_ACCOUNT_NUMBER");
  return {
    legalName,
    fps: fpsId
      ? {
          fpsId,
          accountName: clean("PAYMENT_FPS_NAME") ?? legalName,
        }
      : null,
    bank:
      bankName && accountNumber
        ? {
            bankName,
            bankCode: clean("PAYMENT_BANK_CODE"),
            accountNumber,
            accountName: clean("PAYMENT_BANK_ACCOUNT_NAME") ?? legalName,
            swiftCode: clean("PAYMENT_BANK_SWIFT"),
          }
        : null,
  };
};
