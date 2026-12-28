import { describe, expect, it } from "vitest";
import { agoOf, dayOf, dueAt, momentOf, timeOf } from "./when";

// Written with the zone's own offset, so they read as Sean's clock.
const at = (local: string) => new Date(`${local}:00+08:00`);

describe("dates on the admin pages", () => {
  it("reads the clock in Sean's zone", () => {
    expect(timeOf(at("2026-12-30T18:05"))).toBe("6:05 pm");
    expect(timeOf(at("2026-12-30T00:30"))).toBe("12:30 am");
    expect(timeOf(at("2026-12-30T12:00"))).toBe("12:00 pm");
  });

  it("changes day at midnight there, not in London", () => {
    const now = at("2026-12-30T00:10");
    expect(dayOf(at("2026-12-29T23:50"), now)).toBe("yesterday");
    expect(dayOf(at("2026-12-30T00:01"), now)).toBe("today");
    expect(dayOf(at("2026-12-22T12:00"), now)).toBe("8 days ago");
    expect(dayOf(at("2026-10-05T12:00"), now)).toBe("Monday 5 October");
  });

  it("names today and tomorrow, and otherwise the date", () => {
    const now = at("2026-12-28T10:00");
    expect(momentOf(at("2026-12-28T18:00"), now)).toBe("6:00 pm, today");
    expect(momentOf(at("2026-12-29T18:00"), now)).toBe("6:00 pm, tomorrow");
    expect(momentOf(at("2026-12-30T18:00"), now, "short")).toBe(
      "6:00 pm, Wed 30 Dec"
    );
  });

  it("counts minutes and hours, then days", () => {
    const now = at("2026-12-28T20:00");
    expect(agoOf(now, now)).toBe("just now");
    expect(agoOf(at("2026-12-28T19:59"), now)).toBe("1 minute ago");
    expect(agoOf(at("2026-12-28T17:00"), now)).toBe("3 hours ago");
    expect(agoOf(at("2026-12-27T17:00"), now)).toBe("yesterday");
  });

  it("gives us two working days", () => {
    // Monday, Friday, Saturday, and just after midnight on a Monday.
    expect(dueAt(at("2026-12-28T09:00"))).toEqual(at("2026-12-30T18:00"));
    expect(dueAt(at("2026-12-25T09:00"))).toEqual(at("2026-12-29T18:00"));
    expect(dueAt(at("2026-12-26T09:00"))).toEqual(at("2026-12-29T18:00"));
    expect(dueAt(at("2026-12-28T00:05"))).toEqual(at("2026-12-30T18:00"));
  });
});
