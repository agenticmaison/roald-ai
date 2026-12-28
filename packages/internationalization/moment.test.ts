import { describe, expect, it } from "vitest";
import { dayAndTime, deadlineText, readTimeZone } from "./moment";

const date = new Date("2026-12-29T10:00:00Z");

describe("deadlineText", () => {
  it("reads as the design writes it, where the customer is", () => {
    expect(deadlineText(date, { locale: "en", timeZone: "Asia/Taipei" })).toBe(
      "6:00 pm, Tuesday 29 December"
    );
    expect(
      deadlineText(date, { locale: "en", timeZone: "America/New_York" })
    ).toBe("5:00 am, Tuesday 29 December");
    expect(
      deadlineText(date, { locale: "zh-Hant", timeZone: "Asia/Taipei" })
    ).toBe("12月29日星期二 下午6:00");
  });

  it("writes noon and midnight as 12", () => {
    const at = (hour: string) =>
      deadlineText(new Date(`2026-12-29T${hour}:05:00Z`), {
        locale: "en",
        timeZone: "UTC",
      });
    expect(at("00")).toBe("12:05 am, Tuesday 29 December");
    expect(at("12")).toBe("12:05 pm, Tuesday 29 December");
  });

  it("names the time zone in an email, and UTC when we don't know it", () => {
    expect(
      deadlineText(date, {
        locale: "en",
        nameZone: true,
        timeZone: "America/New_York",
      })
    ).toBe("5:00 am, Tuesday 29 December (Eastern Time)");
    expect(
      deadlineText(date, { locale: "en", nameZone: true, timeZone: null })
    ).toBe("10:00 am, Tuesday 29 December (UTC)");
  });
});

describe("dayAndTime", () => {
  it("gives the two apart, where the customer is", () => {
    expect(dayAndTime(date, { locale: "en", timeZone: "Asia/Taipei" })).toEqual(
      { day: "Tuesday 29 December", time: "6:00 pm" }
    );
    expect(
      dayAndTime(date, { locale: "zh-Hant", timeZone: "Asia/Taipei" })
    ).toEqual({ day: "12月29日星期二", time: "下午6:00" });
  });
});

describe("readTimeZone", () => {
  it("keeps only real time zones", () => {
    expect(readTimeZone("Asia/Taipei")).toBe("Asia/Taipei");
    expect(readTimeZone("Mars/Base")).toBeNull();
    expect(readTimeZone("")).toBeNull();
    expect(readTimeZone(null)).toBeNull();
    expect(readTimeZone("x".repeat(100))).toBeNull();
  });
});
