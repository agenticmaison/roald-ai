import { describe, expect, it } from "vitest";
import { briefOf } from "./brief";
import { INTERVIEW } from "./fixtures";
import { ICON_NAMES } from "./icons";

const known = {
  business: {
    name: "Harbour Packaging",
    description: null,
    role: "department_head",
    staffCount: "6-20",
    website: "https://harbour.example",
  },
  findings: [{ finding: "Two branches", url: "https://example.com/a" }],
  interviewId: INTERVIEW,
  locale: "zh-Hant",
  websiteSummary: "They sell packaging.",
} as const;

describe("briefOf", () => {
  const brief = briefOf({ ...known, findings: [...known.findings] }, [
    { question: "What takes longest?", answer: "Typing orders." },
  ]);

  it("holds the interview, our notes, the prices, the icons and the format", () => {
    for (const part of [
      "**They answered:** Typing orders.",
      "They sell packaging.",
      "Two branches (https://example.com/a)",
      "Who we interviewed: department head",
      "Every build starts at HK$8,000",
      "whatsapp HK$4,000",
      `"interview": "${INTERVIEW}"`,
      "Traditional Chinese",
      ...ICON_NAMES,
    ]) {
      expect(brief).toContain(part);
    }
    expect(brief).not.toContain("What they told us they do");
  });
});
