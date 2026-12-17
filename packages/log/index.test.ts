import { afterEach, describe, expect, it } from "vitest";
import { errorFields, log, setLogWriter } from "./index";

describe("log", () => {
  const lines: string[] = [];
  const previous = setLogWriter((line) => lines.push(line));
  afterEach(() => {
    lines.length = 0;
  });

  it("writes one JSON line with level, msg and ts", () => {
    log.info("model.call", {
      purpose: "interview",
      tokens: 12,
      skip: undefined,
    });
    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0] as string);
    expect(parsed).toMatchObject({
      level: "info",
      msg: "model.call",
      purpose: "interview",
      tokens: 12,
    });
    expect(Number.isNaN(Date.parse(parsed.ts))).toBe(false);
    expect("skip" in parsed).toBe(false);
  });

  it("does not let fields overwrite level, msg or ts", () => {
    log.warn("x", { level: "debug", msg: "y" });
    expect(JSON.parse(lines[0] as string)).toMatchObject({
      level: "warn",
      msg: "x",
    });
  });

  it("keeps error messages out", () => {
    const error = Object.assign(new TypeError("secret text"), { code: "E1" });
    expect(errorFields(error)).toEqual({ error: "TypeError", code: "E1" });
  });

  it("restores the writer", () => {
    expect(typeof setLogWriter(previous)).toBe("function");
  });
});
