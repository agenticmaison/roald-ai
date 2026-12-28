import { describe, expect, it } from "vitest";
import { offerPrice, shownSchema } from "./content";
import { INTERVIEW, upload } from "./fixtures";
import { MAX_UPLOAD, readUpload } from "./upload";

const FOR = { interviewId: INTERVIEW, locale: "en" } as const;

const read = (change?: (file: ReturnType<typeof upload>) => void) => {
  const file = upload();
  change?.(file);
  return readUpload(JSON.stringify(file), FOR);
};

/** Changes one field of the second build, Stock check. */
const withField = (field: string, value: unknown) =>
  read((file) => {
    file.builds[1] = { ...file.builds[1], [field]: value };
  });

const PRICE = {
  connections: [],
  dataSources: [],
  userRoles: ["Sales"],
  channels: ["web"],
};

describe("a good file", () => {
  it("becomes the draft, with prices worked out in code", () => {
    const result = read();
    expect(result).toMatchObject({
      ok: true,
      shown: {
        pick: 1,
        builds: [
          {
            name: "Order inbox",
            fullPrice: 20_000,
            icon: "messages",
            monthlyFee: "Free for 2 months, then HK$900",
          },
          { name: "Stock check" },
          { name: "Payment chaser" },
        ],
      },
      notes: {
        builds: [
          {
            // 8,000 + 2,000 + 3 × 1,500 + 1,000 + 4,000, rounded up by 500.
            price: { full: 20_000, overLimit: false },
            why: "PRIVATE why",
          },
          {},
          {},
        ],
        leftOut: [{ name: "PRIVATE idea" }],
      },
    });
    expect(offerPrice(20_000)).toBe(10_000);
  });

  it("keeps everything only Sean may see out of what the customer sees", () => {
    const result = read();
    const shown = result.ok ? result.shown : null;
    expect(shownSchema.safeParse(shown).success).toBe(true);
    expect(JSON.stringify(shown)).not.toContain("PRIVATE");
    expect(JSON.stringify(shown)).not.toContain("Warehouse");
  });

  it("may come in a code fence, with words around it", () => {
    const text = `\uFEFFHere it is:\n\`\`\`json\n${JSON.stringify(upload(), null, 2)}\n\`\`\`\nAnything else?`;
    expect(readUpload(text, FOR).ok).toBe(true);
  });

  it("shows the plain seal for an icon we don't have", () => {
    for (const icon of ["rocket", null, undefined, "constructor", 4]) {
      expect(withField("icon", icon)).toMatchObject({
        ok: true,
        shown: { builds: [{}, { icon: null }, {}] },
      });
    }
  });

  it("writes the monthly fee in the customer's language", () => {
    expect(
      readUpload(JSON.stringify(upload()), { ...FOR, locale: "zh-Hant" })
    ).toMatchObject({
      shown: {
        builds: [{ monthlyFee: "首 2 個月免費，之後每月 HK$900" }, {}, {}],
      },
    });
  });

  it("says when a price is over our limit", () => {
    expect(
      withField("price", {
        ...PRICE,
        connections: ["A", "B", "C", "D", "E", "F"].map((system) => ({
          system,
          difficulty: "complex",
        })),
      })
    ).toMatchObject({
      ok: true,
      notes: { builds: [{}, { price: { full: 71_000, overLimit: true } }, {}] },
    });
  });
});

const message = (result: ReturnType<typeof readUpload>) =>
  result.ok ? "" : result.message;

describe("a file we can't use", () => {
  it("says what is missing, in the design's words", () => {
    expect(
      message(withField("price", { ...PRICE, userRoles: undefined }))
    ).toBe(
      "We couldn’t use that file. Stock check is missing its user roles, so we can’t work out the price. Ask Claude or Codex to add them, then upload the file again."
    );
    expect(message(withField("price", { ...PRICE, userRoles: [] }))).toContain(
      "Stock check is missing its user roles"
    );
    expect(message(withField("problem", " "))).toContain(
      "Stock check is missing its “Your problem”. Ask Claude or Codex to add it,"
    );
    expect(message(withField("name", undefined))).toContain(
      "The second build is missing its name."
    );
  });

  it("lists every problem once, and no more than six", () => {
    const text = message(
      read((file) => {
        file.builds = [{}, {}, {}];
      })
    );
    expect(text).toContain("The first build is missing its name.");
    expect(text).toContain("more like this. Ask Claude or Codex to fix them");
  });

  it("refuses HTML anywhere", () => {
    for (const field of ["name", "problem", "whatItDoes", "why", "risk"]) {
      for (const html of [
        "<script>alert(1)</script>",
        "Hi <img src=x onerror=alert(1)>",
        "<!DOCTYPE html>",
        "</p>",
      ]) {
        expect(message(withField(field, html))).toContain("web page code");
      }
    }
    expect(withField("problem", "Stock < 5 and orders > 10").ok).toBe(true);
  });

  it("refuses links that aren't https", () => {
    for (const url of [
      "http://example.com",
      "javascript:alert(1)",
      "data:text/html,hi",
      "example.com",
    ]) {
      expect(message(withField("sources", [{ title: "Docs", url }]))).toContain(
        "every link has to start with https"
      );
    }
  });

  it("refuses what is too long, unknown or not three builds", () => {
    expect(message(withField("name", "x".repeat(41)))).toContain(
      "The second build has a problem with its name: it is longer than 40 characters."
    );
    expect(message(withField("fullPrice", 1))).toContain(
      "Stock check has something we didn’t ask for: “fullPrice”."
    );
    expect(message(read((file) => file.builds.pop()))).toContain(
      "three builds"
    );
    expect(
      message(read((file) => file.builds.push(file.builds[0] ?? {})))
    ).toContain("three builds");
    expect(
      message(withField("price", { ...PRICE, channels: ["fax"] }))
    ).toContain("Stock check has a problem with its channels");
  });

  it("refuses another customer's file", () => {
    expect(
      message(
        read((file) => {
          file.interview = "22222222-2222-4222-8222-222222222222";
        })
      )
    ).toContain("someone else’s interview");
  });

  it("refuses text, half a file and a file that is far too big", () => {
    const whole = JSON.stringify(upload());
    for (const text of ["", "Sorry, I can't.", whole.slice(0, 900), "[]"]) {
      expect(message(readUpload(text, FOR))).toContain("isn’t the JSON");
    }
    expect(message(readUpload("x".repeat(MAX_UPLOAD + 1), FOR))).toContain(
      "much longer"
    );
  });
});
