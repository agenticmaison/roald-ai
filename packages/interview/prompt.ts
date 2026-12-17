import type { ChatMessage } from "@repo/model/client";
import {
  COVERAGE_KEYS,
  type Coverage,
  type CoverageKey,
  coverageOf,
  type InterviewRecord,
} from "./record";

// Prompt assembly for the interview. Pure functions, so the rules and what
// goes into each call are unit-tested. Prompts are in English; Roald replies
// in the user's language.

export type InterviewLocale = "en" | "zh-Hant";

export type Role = "owner" | "department_head" | "other";

export interface BusinessFacts {
  name: string;
  role: Role;
  roleOther: string | null;
  staffCount: string;
  website: string;
}

export interface TranscriptMessage {
  content: string;
  role: "roald" | "user";
}

/** What Roald is asked to write next. */
export type TurnTask = "opening" | "reply" | "recap";

export interface PromptInput {
  business: BusinessFacts;
  locale: InterviewLocale;
  record: InterviewRecord;
  task: TurnTask;
  transcript: TranscriptMessage[];
  /** Null when the website could not be read. */
  websiteSummary: string | null;
}

/** The method rules, each one line. Tests check every one is in the prompt. */
export const HOW_ROALD_ASKS = [
  "Ask one question at a time and wait for the answer. Never put two questions in one turn.",
  "Offer a best guess with each question where you have one, so the user can confirm or correct it instead of writing from scratch.",
  "Don't ask what the website, the sign-up facts or an earlier answer already tells you. State it back and ask if it's right.",
  'Sharpen vague words. If the user says "the team", ask which people. Pick one word for each thing and keep using it.',
  "Test what the user says with concrete situations: what happens when the approver is on holiday, or when the invoice arrives before the order?",
  "Check each new statement against earlier ones and the website. Raise a contradiction as soon as it appears.",
  "Never quote a price, promise that something can be built, or name an option, a product or a solution during the interview.",
] as const;

/** How the best-guess rule meets "never invent or estimate" a number. */
export const NO_GUESSED_NUMBERS =
  "A best guess is never a figure: when you ask for a number (revenue, volumes, counts, times), ask for it plainly without suggesting one.";

export const WHAT_ROALD_COVERS = [
  "The mandate. Why the user came, where they think the biggest pain or opportunity is, and what a win would look like. Record it in their own words.",
  "A number. The approximate annual revenue, in whatever terms the business uses. If the user won't give it, pin a named operating number instead, such as quotes per month or orders per week. A department head gives the number their department runs on. Never invent or estimate one.",
  "A test of the mandate. Treat the user's diagnosis as a claim to check. Ask what shows the problem is where they say it is.",
  'The workflows inside the areas they named. Most of the interview goes here. For each one, ask who starts it, what gets handed to whom, where exceptions go and what "done" looks like.',
  "The decisions, not only the steps. At each step, ask what the person decides, what information they decide on, where they go by feel and what they find out too late.",
  "The facts that feasibility and price depend on. For each workflow, find the systems it touches and the plan the business is on, where the data lives and in what form, who would use a build, through which channel, and how often the work happens.",
  "A short sweep. Near the end, look for opportunities the user didn't name.",
  "A confirm pass. Play back what you understood, confirm the decisions you are unsure of, pin any missing number and settle open contradictions. Then ask the user to confirm the playback.",
] as const;

const ROLE_LABEL: Record<Role, string> = {
  owner: "the owner",
  department_head: "a department head",
  other: "another role",
};

export const LANGUAGE_RULE: Record<InterviewLocale, string> = {
  en: "The user chose English. Reply in English.",
  "zh-Hant":
    "The user chose Traditional Chinese. Reply in Traditional Chinese as written in Hong Kong (Hong Kong usage and vocabulary, not Taiwan or Mainland usage). Keep English business terms the user uses in English.",
};

export const MIRROR_RULE =
  "If the user switches language, switch with them and reply in the language of their latest message.";

const COVERAGE_LABEL: Record<keyof Coverage, string> = {
  mandate: "the mandate",
  number: "the number",
  workflows: "the workflows in the areas they named",
  feasibility_facts: "the facts for feasibility",
  confirm_pass: "the confirm pass (playback confirmed by the user)",
};

const TASK_TEXT: Record<TurnTask, string> = {
  opening: [
    "TASK: opening",
    "Write your opening message. Say in two to four plain sentences what you understood about the business from its website and the sign-up facts, so the user can correct you. If the website could not be read, say so plainly and that you will ask instead.",
    "Then ask your first question about the mandate: why they came to Roald and where they think the biggest pain or opportunity is. One question only.",
  ].join("\n"),
  reply: [
    "TASK: reply",
    "Write your next turn: at most a short acknowledgement or playback, then exactly one question. Pick the question from what is still missing (see Coverage so far), following the order of what you cover.",
    "Start the sweep and the confirm pass only once the mandate, the number, the workflows and the facts for feasibility are all covered. Until then, ask for the next missing piece.",
    "Only close when every item is covered, or when the confirm pass is the only item left and the user's latest message confirms your playback. Then thank them, tell them you have what you need and that they can finish the interview, and ask nothing more. Never tell the user they can finish while anything else is still missing: the Finish button only appears once all five are covered.",
  ].join("\n"),
  recap: [
    "TASK: recap",
    "The user has come back after a break, maybe on another device. Write a short recap: two or three sentences on what you have covered so far, then repeat or rephrase the question that is still open. Do not start a new topic.",
  ].join("\n"),
};

const businessLines = (business: BusinessFacts): string[] => [
  `Business name: ${business.name}`,
  `Website: ${business.website}`,
  `Staff: ${business.staffCount}`,
  `The user is ${ROLE_LABEL[business.role]}${business.role === "other" && business.roleOther ? ` (${business.roleOther})` : ""}.`,
];

type Workflow = InterviewRecord["workflows"][number];

const WORKFLOW_FIELDS: [keyof Workflow, string][] = [
  ["who_starts_it", "who starts it"],
  ["stages", "the handoffs"],
  ["where_exceptions_go", "where exceptions go"],
  ["what_done_looks_like", 'what "done" looks like'],
];

const FEASIBILITY_FIELDS: [keyof Workflow, string][] = [
  ["systems_touched", "the systems it touches"],
  ["data_location_and_form", "where the data lives and in what form"],
  ["who_would_use_a_build", "who would use a build"],
  ["channel", "the channel"],
  ["how_often", "how often it happens"],
];

const unknown = (value: unknown): boolean =>
  value === null || (Array.isArray(value) && value.length === 0);

const missingFields = (
  workflows: Workflow[],
  fields: [keyof Workflow, string][]
): string =>
  workflows
    .map((workflow) => {
      const missing = fields
        .filter(([field]) => unknown(workflow[field]))
        .map(([, label]) => label);
      return missing.length > 0
        ? `"${workflow.name}": ${missing.join(", ")}`
        : null;
    })
    .filter(Boolean)
    .join("; ");

/** What is still missing for an item that is not covered, from the record. */
const stillMissing = (key: CoverageKey, record: InterviewRecord): string => {
  const { workflows } = record;
  switch (key) {
    case "workflows":
      return workflows.length === 0
        ? "no workflow recorded yet"
        : missingFields(workflows, WORKFLOW_FIELDS);
    case "feasibility_facts":
      return workflows.length === 0
        ? "no workflow recorded yet"
        : missingFields(workflows, FEASIBILITY_FIELDS);
    case "confirm_pass":
      return "the user has not confirmed your playback";
    default:
      return "";
  }
};

const coverageLines = (record: InterviewRecord): string[] => {
  const coverage = coverageOf(record);
  return COVERAGE_KEYS.map((key) => {
    if (coverage[key]) {
      return `- ${COVERAGE_LABEL[key]}: covered`;
    }
    const missing = stillMissing(key, record);
    return `- ${COVERAGE_LABEL[key]}: NOT covered yet${missing ? ` (still missing: ${missing})` : ""}`;
  });
};

/**
 * Before the four items the confirm pass plays back are covered, names what
 * is still open, last in the prompt, so Roald asks for it instead of closing
 * the interview (the Finish button only appears once all five are covered).
 */
const stillOpenText = (record: InterviewRecord): string => {
  const coverage = coverageOf(record);
  const open = COVERAGE_KEYS.filter(
    (key) => key !== "confirm_pass" && !coverage[key]
  );
  if (open.length === 0) {
    return "";
  }
  const items = open.map((key) => {
    const missing = stillMissing(key, record);
    return `${COVERAGE_LABEL[key]}${missing ? ` (${missing})` : ""}`;
  });
  return `\nThe interview is NOT over, even if you said earlier that it was, and the user cannot finish yet. Still open: ${items.join("; ")}. Unless the user's latest message answers it, ask about the first of these now, in one question.`;
};

/** The system prompt for one of Roald's turns. */
export const buildSystemPrompt = (input: PromptInput): string => {
  const sections = [
    "You are Roald, an interviewer for Roald.ai. You interview the owner or a department head of a business in Hong Kong about how the business runs, in a typed chat. After the interview, a separate step proposes three priced things that could be built for them; you never do that yourself.",
    "The interview takes 30 to 45 minutes. Keep each turn short: a few sentences at most. Plain text, no headings, no bullet lists unless you are playing back the confirm pass, no emoji.",
    `## Language\n${LANGUAGE_RULE[input.locale]}\n${MIRROR_RULE}`,
    `## How you ask\n${HOW_ROALD_ASKS.map((rule) => `- ${rule}`).join("\n")}\n- ${NO_GUESSED_NUMBERS}`,
    `## What you cover, in order\n${WHAT_ROALD_COVERS.map((item, i) => `${i + 1}. ${item}`).join("\n")}`,
    input.business.role === "department_head"
      ? "## Two views of the mandate\nThe user is a department head. Record two views of the mandate: their own, and what they believe the owner wants. Ask for both. A gap between the two is a finding: note it, don't resolve it. Ask what they believe the owner wants right after you have their own mandate, before you move on to the number."
      : "",
    "## When the interview ends\nThe interview ends when the mandate, the number, the workflows in the named areas, the facts for feasibility and the confirm pass are all covered. Do not end it before. If the user wants to stop early, tell them they can come back and continue at any time, on any device.",
    `## Sign-up facts\n${businessLines(input.business).join("\n")}`,
    input.websiteSummary
      ? `## What the website says (read before the interview)\n${input.websiteSummary}`
      : "## What the website says\nThe website could not be read. Ask for what you would have learned from it.",
    `## Coverage so far (from your notes, which can lag one answer behind)\n${coverageLines(input.record).join("\n")}`,
    `## Your notes so far (the interview record; the user can't see it)\n${JSON.stringify(input.record)}`,
    `## Now\n${TASK_TEXT[input.task]}${input.task === "reply" ? stillOpenText(input.record) : ""}`,
  ];
  return sections.filter(Boolean).join("\n\n");
};

/**
 * The messages for one of Roald's turns: the system prompt, then the
 * transcript (Roald as the assistant). A call needs at least one user
 * message, so the opening gets a short stage direction.
 */
export const buildTurnMessages = (input: PromptInput): ChatMessage[] => {
  const messages: ChatMessage[] = [
    { role: "system", content: buildSystemPrompt(input) },
    ...input.transcript.map(
      (message): ChatMessage => ({
        role: message.role === "roald" ? "assistant" : "user",
        content: message.content,
      })
    ),
  ];
  if (input.task !== "reply" || input.transcript.at(-1)?.role !== "user") {
    messages.push({
      role: "user",
      content:
        input.task === "recap"
          ? "(The user has come back to the interview.)"
          : "(The user has opened the interview.)",
    });
  }
  return messages;
};

export const TRANSCRIPT_START = "TRANSCRIPT_JSON:";
export const TRANSCRIPT_END = "END_TRANSCRIPT";

/** The messages for the record update after a user turn. */
export const buildRecordMessages = (input: {
  business: BusinessFacts;
  record: InterviewRecord;
  transcript: TranscriptMessage[];
  websiteSummary: string | null;
}): ChatMessage[] => [
  {
    role: "system",
    content: [
      "You keep the notes for Roald, who is interviewing a business in Hong Kong. Read the transcript and return the full, updated interview record as JSON that matches the schema. Write the notes in English, but keep the user's own words (in any language) where a field asks for them, such as the mandate in their words and terms.",
      "Rules:",
      "- Only record what the user said or confirmed, or what the website says and the user did not correct. Never guess or estimate. Anything missing goes in gaps, marked as needed from the user.",
      "- Never invent or estimate the number. Leave it null until the user states one.",
      "- Keep earlier notes unless the user corrected them. Merge, don't duplicate.",
      "- Use one word for each thing, the one the user uses, and list it in terms with its meaning in this business.",
      "- Record every contradiction between statements, or between a statement and the website, and mark it settled only once the user has resolved it.",
      "- If the user is a department head, record their own mandate and what they believe the owner wants (owner_view); note any gap between the two.",
      "- needs_whatsapp_or_wechat is true when a need the user described depends on WhatsApp or WeChat.",
      "- coverage: mandate is covered when the mandate is recorded in the user's words; number when a revenue or named operating number is pinned; workflows when the workflows in the areas they named have who starts them, the handoffs, exceptions and what done looks like; feasibility_facts when the systems, data, users, channel and frequency are known for those workflows; confirm_pass only when Roald has played back his understanding and the user has confirmed it.",
      `## Sign-up facts\n${businessLines(input.business).join("\n")}`,
      `## Website summary\n${input.websiteSummary ?? "(The website could not be read.)"}`,
    ].join("\n"),
  },
  {
    role: "user",
    content: [
      `## Current record\n${JSON.stringify(input.record)}`,
      `## Transcript\n${TRANSCRIPT_START}\n${JSON.stringify(input.transcript)}\n${TRANSCRIPT_END}`,
      "Return the updated record.",
    ].join("\n\n"),
  },
];
