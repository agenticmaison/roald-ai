import type { Locale } from "@repo/internationalization";
import {
  channels,
  connectionDifficulties,
  formatHkd,
  type PricingConfig,
  priceScope,
  pricingConfig,
} from "@repo/scope";
import { z } from "zod";
import {
  BUILD_WORDS,
  type Build,
  type BuildNotes,
  type Notes,
  type Shown,
  words,
} from "./content";
import { ICON_NAMES } from "./icons";

// Reads the file that Claude or Codex wrote. Content only: words, what the
// price depends on, our pick and icon names. Anything that isn't exactly the
// format is refused, with the reason in words Sean can copy back to them.

export const UPLOAD_FORMAT = "agentic-maison-proposals-1";
/** In characters. Three builds take about 5,000. */
export const MAX_UPLOAD = 200_000;

const HTTPS = /^https$/;
const label = words(60);
const note = words(1000);

const uploadedBuildSchema = z.strictObject({
  ...BUILD_WORDS,
  // Any other name shows the plain seal.
  icon: z.enum(ICON_NAMES).nullable().catch(null),
  price: z.strictObject({
    channels: z.array(z.enum(channels)).min(1).max(channels.length),
    connections: z
      .array(
        z.strictObject({
          difficulty: z.enum(connectionDifficulties),
          system: label,
        })
      )
      .max(10),
    dataSources: z.array(label).max(10),
    userRoles: z.array(label).min(1).max(10),
  }),
  risk: note,
  sources: z
    .array(
      z.strictObject({
        title: words(120),
        url: z.url({ protocol: HTTPS }).max(500),
      })
    )
    .max(10),
  why: note,
});

const uploadSchema = z.strictObject({
  format: z.literal(UPLOAD_FORMAT),
  interview: z.string(),
  pick: z.literal([1, 2, 3]),
  builds: z.tuple([
    uploadedBuildSchema,
    uploadedBuildSchema,
    uploadedBuildSchema,
  ]),
  leftOut: z
    .array(z.strictObject({ name: words(80), reason: words(400) }))
    .max(10),
});
type UploadedBuild = z.infer<typeof uploadedBuildSchema>;

// The design adds the price up without the free months.
const PRICING: PricingConfig = { ...pricingConfig, includedMonths: 0 };

const MONTHLY_FEE: Record<Locale, (months: number, fee: string) => string> = {
  en: (months, fee) => `Free for ${months} months, then ${fee}`,
  "zh-Hant": (months, fee) => `首 ${months} 個月免費，之後每月 ${fee}`,
};

const readBuild = (
  { price, risk, sources, why, ...shown }: UploadedBuild,
  locale: Locale
): { build: Build; notes: BuildNotes } => {
  const named = (names: string[]) => names.map((name) => ({ name }));
  const { breakdown, originalPrice, outOfBounds } = priceScope(
    {
      pricingInputs: {
        ...price,
        dataSources: named(price.dataSources),
        userRoles: named(price.userRoles),
      },
    },
    PRICING
  );
  return {
    build: {
      ...shown,
      fullPrice: originalPrice,
      monthlyFee: MONTHLY_FEE[locale](
        pricingConfig.includedMonths,
        formatHkd(pricingConfig.monthlyBaseFee.standard, locale)
      ),
    },
    notes: {
      price: { full: originalPrice, items: breakdown, overLimit: outOfBounds },
      risk,
      sources,
      why,
    },
  };
};

// ------------------------------------------------------- what is wrong

const POSITIONS = ["first", "second", "third"];

/** What Sean calls each part, and whether it is more than one thing. */
const PARTS: Record<string, readonly [name: string, plural?: "plural"]> = {
  name: ["name"],
  problem: ["“Your problem”"],
  whatItDoes: ["“What it does”"],
  readyToTry: ["“Ready to try”"],
  connectsTo: ["“Connects to”"],
  why: ["“Why it’s suggested”"],
  risk: ["“What could go wrong”"],
  sources: ["sources", "plural"],
  price: ["price details", "plural"],
  channels: ["channels", "plural"],
  connections: ["connections", "plural"],
  dataSources: ["data sources", "plural"],
  userRoles: ["user roles", "plural"],
  pick: ["our pick"],
  leftOut: ["ideas left out", "plural"],
  format: ["format line"],
  interview: ["interview line"],
};

const at = (value: unknown, path: readonly PropertyKey[]): unknown =>
  path.reduce<unknown>(
    (inside, key) =>
      inside && typeof inside === "object"
        ? (inside as Record<PropertyKey, unknown>)[key]
        : undefined,
    value
  );

const isEmpty = (value: unknown) =>
  value === undefined ||
  value === null ||
  (typeof value === "string" && value.trim() === "") ||
  (Array.isArray(value) && value.length === 0);

/** "Stock check", or "The second build" when it has no usable name. */
const whose = (file: unknown, path: readonly PropertyKey[]): string => {
  if (path[0] !== "builds" || typeof path[1] !== "number") {
    return "The file";
  }
  const name = BUILD_WORDS.name.safeParse(
    at(file, ["builds", path[1], "name"])
  );
  return name.success ? name.data : `The ${POSITIONS[path[1]]} build`;
};

type Fix = "add it" | "add them" | "fix it" | "fix them" | "write it again";

const explain = (
  issue: z.core.$ZodIssue,
  file: unknown
): { fix: Fix; problem: string } => {
  const { path } = issue;
  const owner = whose(file, path);
  if (issue.code === "unrecognized_keys") {
    const extra = issue.keys.map((key) => `“${key.slice(0, 40)}”`).join(", ");
    return {
      fix: "fix it",
      problem: `${owner} has something we didn’t ask for: ${extra}.`,
    };
  }
  if (path.length === 1 && path[0] === "builds") {
    return {
      fix: "fix it",
      problem: "The file needs exactly three builds.",
    };
  }
  const key = [...path]
    .reverse()
    .find((part): part is string => typeof part === "string" && part in PARTS);
  const [part, plural] = PARTS[key ?? ""] ?? ["content", undefined];
  if (key === path.at(-1) && isEmpty(at(file, path))) {
    const priced = path.includes("price")
      ? ", so we can’t work out the price"
      : "";
    return {
      fix: plural ? "add them" : "add it",
      problem: `${owner} is missing its ${part}${priced}.`,
    };
  }
  const about = `${owner} has a problem with its ${part}`;
  if (issue.code === "custom") {
    return {
      fix: "fix it",
      problem: `${about}: there is web page code in it, and we only take plain words.`,
    };
  }
  if (issue.code === "too_big") {
    return {
      fix: "fix it",
      problem: `${about}: ${typeof at(file, path) === "string" ? `it is longer than ${issue.maximum} characters` : `there are more than ${issue.maximum}`}.`,
    };
  }
  if (path.at(-1) === "url") {
    return {
      fix: "fix it",
      problem: `${about}: every link has to start with https.`,
    };
  }
  return {
    fix: "fix it",
    problem: `${about}: it isn’t in the format we asked for.`,
  };
};

const MOST_PROBLEMS = 6;

export type UploadResult =
  | { notes: Notes; ok: true; shown: Shown }
  /** For Sean, and to copy back to Claude or Codex. */
  | { message: string; ok: false };

const refuse = (problems: string[], fix: Fix): UploadResult => ({
  ok: false,
  message: [
    "We couldn’t use that file.",
    ...problems.slice(0, MOST_PROBLEMS),
    ...(problems.length > MOST_PROBLEMS
      ? [`There are ${problems.length - MOST_PROBLEMS} more like this.`]
      : []),
    `Ask Claude or Codex to ${fix}, then upload the file again.`,
  ].join(" "),
});

/** The JSON in a file, with or without a code fence or words around it. */
const jsonIn = (text: string): unknown => {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  try {
    return start < 0 ? undefined : JSON.parse(text.slice(start, end + 1));
  } catch {
    return;
  }
};

/** Checks an uploaded file, and works out the prices. */
export const readUpload = (
  text: string,
  { interviewId, locale }: { interviewId: string; locale: Locale }
): UploadResult => {
  if (text.length > MAX_UPLOAD) {
    return refuse(["It is much longer than three proposals can be."], "fix it");
  }
  const file = jsonIn(text);
  if (file === undefined) {
    return refuse(
      ["It isn’t the JSON we asked for, or part of it is cut off."],
      "write it again"
    );
  }
  const upload = uploadSchema.safeParse(file);
  if (!upload.success) {
    const found = new Map(
      upload.error.issues.map((issue) => {
        const { fix, problem } = explain(issue, file);
        return [problem, fix];
      })
    );
    const [fix] = found.values();
    return refuse(
      [...found.keys()],
      found.size === 1 && fix ? fix : "fix them"
    );
  }
  const { builds, interview, leftOut, pick } = upload.data;
  if (interview !== interviewId) {
    return {
      ok: false,
      message:
        "We couldn’t use that file. It was made for someone else’s interview. Download the file on this page and start from that one.",
    };
  }
  const [first, second, third] = builds;
  const read = [
    readBuild(first, locale),
    readBuild(second, locale),
    readBuild(third, locale),
  ] as const;
  return {
    ok: true,
    shown: {
      builds: [read[0].build, read[1].build, read[2].build],
      pick: (pick - 1) as Shown["pick"],
    },
    notes: {
      builds: [read[0].notes, read[1].notes, read[2].notes],
      leftOut,
    },
  };
};
