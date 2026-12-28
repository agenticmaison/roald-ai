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
  ["foreground", "muted", TEXT, "text on a hovered row"],
  ["muted-foreground", "background", TEXT, "soft text on ground"],
  ["muted-foreground", "card", TEXT, "soft text on a panel"],
  ["muted-foreground", "muted", TEXT, "soft text on a hovered row"],
  ["muted-foreground", "popover", TEXT, "soft text in a dialog"],
  ["placeholder", "background", TEXT, "placeholder on ground"],
  ["placeholder", "card", TEXT, "placeholder on a panel"],
  ["destructive", "background", TEXT, "error text on ground"],
  ["destructive", "card", TEXT, "error text on a panel"],
  ["destructive-foreground", "destructive", TEXT, "text on an error fill"],
  ["accent-foreground", "accent", TEXT, "text on a dark brass fill"],
  ["primary-foreground", "primary", TEXT, "button text on brass"],
  ["secondary-foreground", "secondary", TEXT, "secondary button text"],
  ["card-foreground", "card", TEXT, "panel text"],
  ["popover-foreground", "popover", TEXT, "dialog text"],
  ["input", "background", LARGE_OR_UI, "field borders on ground"],
  ["input", "card", LARGE_OR_UI, "field borders on a panel"],
  ["ring", "background", LARGE_OR_UI, "focus ring"],
  ["accent", "background", LARGE_OR_UI, "brass marks"],
];

// The three proposals have a ground of their own, and a tinted column.
const tablePairs: typeof pairs = [
  ...pairs.filter(([, bg]) => bg === "background" || bg === "primary"),
  ["foreground", "pick", TEXT, "ink on our pick"],
  ["muted-foreground", "pick", TEXT, "soft text on our pick"],
  ["primary-foreground", "pick-line", TEXT, "the tag on our pick"],
];

const light = readTokens(css, ":root");
const dark = readTokens(css, ".dark");
const table = readTokens(css, ".on-table");

for (const [mode, tokens, checked] of [
  ["light", light, pairs],
  ["dark", dark, pairs],
  ["light proposals", { ...light, ...table }, tablePairs],
  [
    "dark proposals",
    { ...dark, ...table, ...readTokens(css, ".dark .on-table") },
    tablePairs,
  ],
] as const) {
  describe(`contrast in ${mode} mode`, () => {
    for (const [fg, bg, minimum, label] of checked) {
      it(`${label} (${fg} on ${bg}) is at least ${minimum}:1`, () => {
        expect(contrastRatio(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(
          minimum
        );
      });
    }
  });
}
