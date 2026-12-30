interface OpsAnswer {
  readonly data: unknown;
  /** The HTTP status, or 0 when it didn't arrive. */
  readonly status: number;
}

/** Sends an operator action, and reads the answer. */
export const callOps = async (
  path: `/api/ops/${string}`,
  body: unknown,
  method: "PATCH" | "POST" = "POST"
): Promise<OpsAnswer> => {
  try {
    const response = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return {
      data: await response.json().catch(() => null),
      status: response.status,
    };
  } catch {
    return { data: null, status: 0 };
  }
};

/** Sends an operator action. The status, or 0 when it didn't arrive. */
export const sendOps = async (
  ...action: Parameters<typeof callOps>
): Promise<number> => (await callOps(...action)).status;

/** Why an email didn't go out, when the server knows. */
export const emailProblem = (text: string, data: unknown): string => {
  const reason = (data as { reason?: unknown } | null)?.reason;
  return typeof reason === "string" ? `${text} ${reason}` : text;
};

export const TRY_AGAIN = "That didn’t work. Try again.";
