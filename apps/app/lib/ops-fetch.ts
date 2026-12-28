/** Sends an operator action. The status, or 0 when it didn't arrive. */
export const sendOps = async (
  path: `/api/ops/${string}`,
  body: unknown,
  method: "PATCH" | "POST" = "POST"
): Promise<number> => {
  try {
    const response = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return response.status;
  } catch {
    return 0;
  }
};

export const TRY_AGAIN = "That didn’t work. Try again.";
