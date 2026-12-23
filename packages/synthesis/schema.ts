import { toStrictJsonSchema, valueTypes } from "@repo/scope";
import { z } from "zod";

// The outputs of synthesis's model steps. Each is requested in strict mode
// (every field required, nullable where a value may be absent) and validated
// with these schemas. The final step uses @repo/scope's synthesis schema.
// None of this reaches the browser.

const text = (description: string) => z.string().min(1).describe(description);

// ------------------------------------------------- step 2: how things run today

export const mapSchema = z.object({
  workflows: z
    .array(
      z.object({
        name: text("The workflow, e.g. 'Order taking'."),
        stages: z
          .array(
            z.object({
              step: text("What happens."),
              owner: z.string().nullable().describe("Who does it, if known."),
            })
          )
          .min(1),
        where_time_and_money_pile_up: z
          .array(z.string().min(1))
          .describe("Where time and money pile up, from the record."),
        bottlenecks: z.array(z.string().min(1)),
        not_worth_effort: z
          .array(
            z.object({
              what: text("A part of the workflow."),
              why: text("Why it isn't worth effort."),
            })
          )
          .min(1)
          .describe("At least one place that isn't worth effort."),
      })
    )
    .min(1),
});
export type CurrentStateMap = z.infer<typeof mapSchema>;

// -------------------------------------------- steps 3-4: candidates, value, shape

export const candidateSchema = z.object({
  id: text("A short unique id: c1, c2, ..."),
  name: text("A short build name in the interview's language."),
  problem: text(
    "The problem it solves, in a few words. Two candidates that solve the same problem use the same words."
  ),
  workflow: z.string().nullable().describe("The workflow it belongs to."),
  helps_decide: z
    .boolean()
    .describe("True when it helps someone decide better or faster."),
  value_type: z.enum(valueTypes),
  value_number: text(
    "The number it moves, as the user described it, e.g. 'hours a week re-typing orders'."
  ),
  shape: z.object({
    lives_in: text(
      "Where the build lives, e.g. 'a web page the sales team opens'."
    ),
    trigger: text("What starts it."),
    output: text("What it produces."),
  }),
  systems: z
    .array(z.string().min(1))
    .describe(
      "External software systems or third-party APIs the build would connect to: customer systems by their exact name in the record, plus any recommended commercial APIs/services the build would introduce (e.g. Apollo.io, Exa, Resend). Not uploaded files, plain email, or built-in LLM reasoning."
    ),
  grounding: text("What the user said that this rests on."),
  data_assumptions: text("What it assumes about the data."),
});
export type Candidate = z.infer<typeof candidateSchema>;

export const candidatesSchema = z.object({
  candidates: z.array(candidateSchema).min(3),
});

// ------------------------------------------------------------- step 5: research

export const researchSchema = z.object({
  system: text("The system researched."),
  documented: z
    .boolean()
    .describe(
      "True only when the sources show a published, documented way to connect."
    ),
  method: z
    .string()
    .nullable()
    .describe(
      "The documented way to connect, e.g. 'Xero Accounting API (OAuth 2.0)'."
    ),
  plan_tier: z
    .string()
    .nullable()
    .describe("The plan or edition the connection needs, if the sources say."),
  difficulty: z.enum(["standard", "complex"]),
  sources: z
    .array(
      z.object({
        url: z.string().describe("A URL from the search results only."),
        title: text("The page title."),
        shows: text("What the page shows about connecting."),
      })
    )
    .describe("Pages from the search results that back the answer."),
  notes: z.string().describe("Anything the reviewer should check."),
});
export type Research = z.infer<typeof researchSchema>;

/** What research stores per system: the model's answer plus the queries. */
export interface SystemResearch extends Research {
  queries: string[];
}

// ----------------------------------------------------------- step 6: scoring

const score = z.object({
  score: z.literal([1, 2, 3, 4, 5]),
  reasoning: text("Written reasoning for the score."),
});

const scale = z.literal([1, 2, 3, 4, 5]);

export const candidateScoreSchema = z.object({
  id: text("The candidate's id."),
  impact: score,
  feasibility: score,
  time: score.describe("5 means a first working result within a week."),
  feasibility_parts: z.object({
    connections: text("How hard the connections are."),
    data_readiness: text("Whether the data exists and how clean it is."),
    staff_change: text("How much staff must change how they work."),
  }),
  grounding: scale.describe(
    "5: the user named this need directly; 1: Roald inferred it."
  ),
  adoption: scale.describe(
    "5: the people who'd use it would take it up easily."
  ),
  data_problem: z
    .boolean()
    .describe(
      "True only when the data the build needs doesn't exist yet, or is too messy to use without a clean-up project first."
    ),
  heavy_staff_change: z
    .boolean()
    .describe(
      "True only when many people (staff or customers) must change how they work for the build to be used. A few people changing a habit is not heavy."
    ),
  connections_count: z.int().min(0).max(20),
  reads_screens: z
    .boolean()
    .describe("It would read a website's screens instead of an API."),
  logs_in_as_staff: z.boolean().describe("It would log in as a staff member."),
  reads_mailbox: z.boolean().describe("It would read a mailbox."),
  chat_outside_official_api: z
    .boolean()
    .describe(
      "It needs WhatsApp or WeChat outside their official business APIs."
    ),
  weeks_to_first_result: z.int().min(1).max(52),
});
export type CandidateScore = z.infer<typeof candidateScoreSchema>;

export const scoresSchema = z.object({
  candidates: z.array(candidateScoreSchema).min(1),
});

export const pickReasonSchema = z.object({
  reason: text("Why Roald recommends this option, for the user."),
});

// ------------------------------------------------- rescoping rounds

export const feedbackClassSchema = z.object({
  objections: z
    .array(
      z.object({
        option: z.literal([1, 2, 3]).describe("The option's number."),
        why: text("Why the user objects to it, in a few words."),
      })
    )
    .describe("Only the options the user objects to."),
  wants: text("What the user wants instead."),
});
export type FeedbackClass = z.infer<typeof feedbackClassSchema>;

export const rescopeNoteSchema = z.object({
  note: text(
    "Why Roald couldn't find a workable build for the request, for the user."
  ),
});

export const scopeCritiqueSchema = z.object({
  reviews: z
    .array(
      z.object({
        index: z.int().min(0).max(2).describe("0-based index into SCOPES."),
        pass: z
          .boolean()
          .describe(
            "False when the scope is too thin/vibe-codeable for its price, silently dropped real AI/API capability into a manual form/CSV tracker, fails the user's stated bottleneck/feedback, or has sloppy role/data labels."
          ),
        revision_brief: z
          .string()
          .nullable()
          .describe(
            "When pass is false, concise English instructions for how to strengthen this scope; null when pass is true."
          ),
      })
    )
    .min(1),
});
export type ScopeCritique = z.infer<typeof scopeCritiqueSchema>;

export const chatSearchPlanSchema = z.object({
  needs_search: z
    .boolean()
    .describe(
      "True only when the user's message references a specific external product, AI tool, platform, vendor, pricing claim, or feature whose current capabilities should be verified on the web before answering."
    ),
  objective: z
    .string()
    .nullable()
    .describe(
      "A self-contained search goal in plain English when needs_search is true; null otherwise."
    ),
  queries: z
    .array(z.string().min(1))
    .max(3)
    .describe(
      "1 to 3 short keyword queries when needs_search is true; empty array otherwise."
    ),
});
export type ChatSearchPlan = z.infer<typeof chatSearchPlanSchema>;

type JsonSchema = Record<string, unknown>;

export const strict: Record<
  | "map"
  | "candidates"
  | "research"
  | "scores"
  | "pickReason"
  | "feedback"
  | "rescopeNote"
  | "scopeCritique"
  | "chatSearchPlan",
  JsonSchema
> = {
  map: toStrictJsonSchema(mapSchema),
  candidates: toStrictJsonSchema(candidatesSchema),
  research: toStrictJsonSchema(researchSchema),
  scores: toStrictJsonSchema(scoresSchema),
  pickReason: toStrictJsonSchema(pickReasonSchema),
  feedback: toStrictJsonSchema(feedbackClassSchema),
  rescopeNote: toStrictJsonSchema(rescopeNoteSchema),
  scopeCritique: toStrictJsonSchema(scopeCritiqueSchema),
  chatSearchPlan: toStrictJsonSchema(chatSearchPlanSchema),
};
