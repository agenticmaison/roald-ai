import { isAPIError } from "better-auth/api";

/** Better Auth's error code ("EMAIL_NOT_VERIFIED", ...), if it is one of its errors. */
export const authErrorCode = (error: unknown): string | undefined => {
  if (!isAPIError(error)) {
    return;
  }
  const code = (error.body as { code?: unknown } | undefined)?.code;
  return typeof code === "string" ? code : String(error.status);
};
