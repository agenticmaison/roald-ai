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

const themes = {
  light: readTokens(css, ":root"),
  dark: readTokens(css, ".dark"),
};

describe("the plan's three colours", () => {
  it("are kept exactly", () => {
    expect(themes.light.background).toBe("oklch(0.982 0.003 250)");
    expect(themes.light.foreground).toBe("oklch(0.19 0.01 260)");
    expect(themes.light.accent).toBe("oklch(0.575 0.2 33)");
    expect(themes.dark.accent).toBe("#fb784f");
  });

  it("keep destructive off red: it is ink", () => {
    expect(themes.light.destructive).toBe(themes.light.foreground);
    expect(themes.dark.destructive).toBe(themes.dark.foreground);
  });
});

for (const [name, tokens] of Object.entries(themes)) {
  describe(`${name} theme contrast`, () => {
    for (const [fg, bg, minimum, label] of pairs) {
      it(`${label} (${fg} on ${bg}) is at least ${minimum}:1`, () => {
        expect(contrastRatio(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(
          minimum
        );
      });
    }
  });
}
