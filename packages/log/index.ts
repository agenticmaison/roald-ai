// One JSON line per event on stdout (engineering conventions: logs).
// Fields must be safe to keep: ids, counts, durations, model names, status
// codes. Never prompt or reply text, names, or figures from customer data.

export type LogLevel = "debug" | "info" | "warn" | "error";

export type LogValue = string | number | boolean | null | undefined;

export type LogFields = Record<string, LogValue>;

export type LogWriter = (line: string) => void;

const RESERVED = new Set(["level", "msg", "ts"]);

let writer: LogWriter = (line) => {
  process.stdout.write(`${line}\n`);
};

/** Replaces where lines go. For tests; returns the previous writer. */
export const setLogWriter = (next: LogWriter): LogWriter => {
  const previous = writer;
  writer = next;
  return previous;
};

const write = (level: LogLevel, msg: string, fields: LogFields = {}) => {
  const line: Record<string, LogValue> = {
    level,
    msg,
    ts: new Date().toISOString(),
  };
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && !RESERVED.has(key)) {
      line[key] = value;
    }
  }
  writer(JSON.stringify(line));
};

export const log = {
  debug: (msg: string, fields?: LogFields) => write("debug", msg, fields),
  info: (msg: string, fields?: LogFields) => write("info", msg, fields),
  warn: (msg: string, fields?: LogFields) => write("warn", msg, fields),
  error: (msg: string, fields?: LogFields) => write("error", msg, fields),
};

/**
 * Safe fields for an error: its class name and, when it is one of ours, a
 * code. The message is left out because it may quote customer data.
 */
export const errorFields = (error: unknown): LogFields => {
  if (error instanceof Error) {
    const code = (error as { code?: unknown }).code;
    return {
      error: error.name,
      code:
        typeof code === "string" || typeof code === "number" ? code : undefined,
    };
  }
  return { error: typeof error };
};
