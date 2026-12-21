import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrastRatio, readTokens } from "./contrast";

const css = readFileSync(
  new URL("../styles/globals.css", import.meta.url),
  "utf8"
);

const TEXT = 4.5; // WCAG AA, body text
const LARGE_OR_UI = 3; // WCAG AA, large display text and UI boundaries

// [foreground token, background token, minimum ratio, what it is]
const pairs: [string, string, number, string][] = [
  ["foreground", "background", TEXT, "ink on ground"],
  ["muted-foreground", "background", TEXT, "muted text on ground"],
  ["muted-foreground", "muted", TEXT, "muted text on a muted surface"],
  ["muted-foreground", "popover", TEXT, "muted text in a popover"],
  ["accent", "background", TEXT, "accent text on ground"],
  ["accent-foreground", "accent", TEXT, "text on an accent fill"],
  ["primary-foreground", "primary", TEXT, "button text on ink"],
  ["secondary-foreground", "secondary", TEXT, "secondary button text"],
  ["foreground", "muted", TEXT, "text on a hovered row"],
  ["card-foreground", "card", TEXT, "card text"],
  ["popover-foreground", "popover", TEXT, "popover text"],
  ["destructive-foreground", "destructive", TEXT, "destructive (ink) fill"],
  ["foreground", "background", LARGE_OR_UI, "display type"],
  ["input", "background", LARGE_OR_UI, "control borders"],
  ["ring", "background", LARGE_OR_UI, "focus ring"],
  ["accent", "background", LARGE_OR_UI, "accent marks"],
];

const tokens = readTokens(css, ":root");
const dark = readTokens(css, ".dark");
const bar = readTokens(css, ".brand-bar");

describe("the three given colours", () => {
  it("are kept exactly", () => {
    expect(tokens.background).toBe("oklch(0.982 0.003 250)");
    expect(tokens.foreground).toBe("oklch(0.19 0.01 260)");
    expect(tokens.brand).toBe("#ff7a1a");
    expect(bar.background).toBe(tokens.brand);
  });

  it("keep destructive off red: it is ink", () => {
    expect(tokens.destructive).toBe(tokens.foreground);
  });
});

describe("contrast on the ground", () => {
  for (const [fg, bg, minimum, label] of pairs) {
    it(`${label} (${fg} on ${bg}) is at least ${minimum}:1`, () => {
      expect(contrastRatio(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(
        minimum
      );
    });
  }
});

describe("contrast in dark mode", () => {
  it("keeps destructive off red: it matches foreground", () => {
    expect(dark.destructive).toBe(dark.foreground);
  });

  for (const [fg, bg, minimum, label] of pairs) {
    it(`${label} (${fg} on ${bg}) is at least ${minimum}:1`, () => {
      expect(contrastRatio(dark[fg], dark[bg])).toBeGreaterThanOrEqual(minimum);
    });
  }
});

describe("the orange navbar's contrast", () => {
  for (const [fg, bg, minimum] of [
    ["foreground", "background", TEXT],
    ["foreground", "muted", TEXT],
    ["muted-foreground", "background", TEXT],
    ["primary-foreground", "primary", TEXT],
    ["ring", "background", LARGE_OR_UI],
  ] as const) {
    it(`${fg} on ${bg} is at least ${minimum}:1`, () => {
      expect(contrastRatio(bar[fg], bar[bg])).toBeGreaterThanOrEqual(minimum);
    });
  }
});
