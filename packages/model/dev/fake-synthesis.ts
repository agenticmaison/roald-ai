// Scripted synthesis replies for the fake OpenRouter (fake-openrouter.ts).
// Deterministic and valid against the synthesis step schemas, so the whole
// flow runs locally: round 1 proposes an order inbox, a stock check and a
// payment chaser (one candidate is dropped for reading screens, one for an
// undocumented system, one for solving the same problem). A rescoping round
// (after "Not right? Tell Roald") objects to the options the feedback names
// (all of them when it names none) and proposes a different set in round 2;
// in round 3 nothing it proposes passes the gate, so the round keeps the
// options not objected to and says why.

interface Message {
  content: string;
  role: string;
}

interface FakeCandidate {
  adoption: number;
  chat_outside_official_api?: boolean;
  feasibility: number;
  grounding: number;
  helps_decide: boolean;
  id: string;
  impact: number;
  name: string;
  problem: string;
  reads_screens?: boolean;
  systems: string[];
  time: number;
  value_number: string;
  value_type: string;
}

const ROUND_ONE: FakeCandidate[] = [
  {
    id: "c1",
    name: "Order inbox",
    problem: "orders lost between chat and sheet",
    systems: ["WhatsApp Business Platform"],
    helps_decide: false,
    value_type: "revenue",
    value_number: "orders lost each week",
    impact: 5,
    feasibility: 3,
    time: 3,
    grounding: 5,
    adoption: 3,
  },
  {
    id: "c2",
    name: "Stock check",
    problem: "selling stock that isn't there",
    systems: ["Microsoft 365 Excel"],
    helps_decide: true,
    value_type: "better_decisions",
    value_number: "orders promised without stock",
    impact: 4,
    feasibility: 4,
    time: 4,
    grounding: 4,
    adoption: 4,
  },
  {
    id: "c3",
    name: "Payment chaser",
    problem: "late payments",
    systems: [],
    helps_decide: false,
    value_type: "time_saved",
    value_number: "hours a week chasing payment",
    impact: 3,
    feasibility: 5,
    time: 5,
    grounding: 4,
    adoption: 5,
  },
  {
    id: "c4",
    name: "Courier status reader",
    problem: "not knowing where deliveries are",
    systems: [],
    helps_decide: false,
    value_type: "time_saved",
    value_number: "calls to the courier a week",
    impact: 3,
    feasibility: 3,
    time: 4,
    grounding: 2,
    adoption: 3,
    reads_screens: true,
  },
  {
    id: "c5",
    name: "Daily order summary",
    problem: "orders lost between chat and sheet",
    systems: [],
    helps_decide: true,
    value_type: "better_decisions",
    value_number: "orders lost each week",
    impact: 3,
    feasibility: 5,
    time: 5,
    grounding: 3,
    adoption: 4,
  },
  {
    id: "c6",
    name: "Supplier portal sync",
    problem: "supplier prices out of date",
    systems: ["KitchenPro supplier portal"],
    helps_decide: false,
    value_type: "cost_reduced",
    value_number: "margin lost to old prices",
    impact: 4,
    feasibility: 3,
    time: 3,
    grounding: 2,
    adoption: 3,
  },
];

const LATER_ROUND: FakeCandidate[] = [
  {
    id: "c1",
    name: "Quote drafter",
    problem: "slow quotes",
    systems: ["Microsoft 365 Excel"],
    helps_decide: false,
    value_type: "revenue",
    value_number: "quotes sent a week",
    impact: 4,
    feasibility: 4,
    time: 4,
    grounding: 4,
    adoption: 4,
  },
  {
    id: "c2",
    name: "Reorder alert",
    problem: "running out of stock",
    systems: [],
    helps_decide: true,
    value_type: "risk_avoided",
    value_number: "stock-outs a month",
    impact: 4,
    feasibility: 5,
    time: 5,
    grounding: 4,
    adoption: 5,
  },
  {
    id: "c3",
    name: "Weekly sales digest",
    problem: "no view of weekly sales",
    systems: [],
    helps_decide: true,
    value_type: "better_decisions",
    value_number: "decisions made on last month's figures",
    impact: 3,
    feasibility: 5,
    time: 5,
    grounding: 3,
    adoption: 4,
  },
  {
    id: "c4",
    name: "Chat order logger",
    problem: "re-typing chat orders",
    systems: [],
    helps_decide: false,
    value_type: "time_saved",
    value_number: "hours a week re-typing",
    impact: 4,
    feasibility: 3,
    time: 4,
    grounding: 4,
    adoption: 4,
    chat_outside_official_api: true,
  },
];

// Round 3: every candidate breaks a gate rule.
const ROUND_THREE: FakeCandidate[] = [
  {
    id: "c1",
    name: "Courier portal watcher",
    problem: "not knowing where deliveries are",
    systems: [],
    helps_decide: false,
    value_type: "time_saved",
    value_number: "calls to the courier a week",
    impact: 3,
    feasibility: 3,
    time: 4,
    grounding: 4,
    adoption: 3,
    reads_screens: true,
  },
  {
    id: "c2",
    name: "Supplier price sync",
    problem: "supplier prices out of date",
    systems: ["KitchenPro supplier portal"],
    helps_decide: false,
    value_type: "cost_reduced",
    value_number: "margin lost to old prices",
    impact: 4,
    feasibility: 3,
    time: 3,
    grounding: 4,
    adoption: 3,
  },
  {
    id: "c3",
    name: "Personal chat reader",
    problem: "orders in sales staff's own chats",
    systems: [],
    helps_decide: false,
    value_type: "time_saved",
    value_number: "orders missed a week",
    impact: 4,
    feasibility: 3,
    time: 4,
    grounding: 4,
    adoption: 3,
    chat_outside_official_api: true,
  },
];

const ROUND = /^ROUND: (\d+)$/m;

const between = (text: string, start: string, end: string): string | null => {
  const from = text.indexOf(start);
  if (from === -1) {
    return null;
  }
  const to = text.indexOf(end, from + start.length);
  return text.slice(from + start.length, to === -1 ? undefined : to).trim();
};

const jsonBlock = <T>(messages: Message[], label: string): T | null => {
  const text = messages.map((m) => m.content).join("\n");
  const raw = between(text, `${label}_JSON:\n`, `\nEND_${label}`);
  try {
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};

const allText = (messages: Message[]) =>
  messages.map((m) => m.content).join("\n");

const roundOf = (messages: Message[]): number =>
  Number(ROUND.exec(allText(messages))?.[1] ?? 1);

const candidatesFor = (messages: Message[]): FakeCandidate[] => {
  if (!jsonBlock<string[]>(messages, "PREVIOUS_OPTIONS")) {
    return ROUND_ONE;
  }
  return roundOf(messages) >= 3 ? ROUND_THREE : LATER_ROUND;
};

const map = () => ({
  workflows: [
    {
      name: "Order taking",
      stages: [
        { step: "Customer sends the order by WhatsApp", owner: "Customer" },
        { step: "Sales copies it into the spreadsheet", owner: "Sales" },
        { step: "Warehouse picks from the spreadsheet", owner: "Warehouse" },
      ],
      where_time_and_money_pile_up: [
        "Copying orders by hand from chats into the spreadsheet",
      ],
      bottlenecks: ["Sales is the only path from chat to warehouse"],
      not_worth_effort: [
        {
          what: "Formatting the spreadsheet",
          why: "It takes minutes a week and nobody complained about it",
        },
      ],
    },
  ],
});

const candidates = (messages: Message[]) => ({
  candidates: candidatesFor(messages).map((c) => ({
    id: c.id,
    name: c.name,
    problem: c.problem,
    workflow: "Order taking",
    helps_decide: c.helps_decide,
    value_type: c.value_type,
    value_number: c.value_number,
    shape: {
      lives_in: "A web page the sales team opens",
      trigger: "A new order or a daily schedule",
      output: "A list the team works from",
    },
    systems: c.systems,
    grounding: "The user said orders get lost between the chat and the sheet.",
    data_assumptions: "Orders have a customer, items and quantities.",
  })),
});

interface SearchResult {
  excerpts: string[];
  title: string | null;
  url: string;
}

const research = (messages: Message[]) => {
  const system = jsonBlock<string>(messages, "SYSTEM") ?? "Unknown";
  const results = jsonBlock<SearchResult[]>(messages, "SEARCH_RESULTS") ?? [];
  const documented = results.length > 0;
  return {
    system,
    documented,
    method: documented ? `${system} official API` : null,
    plan_tier: documented ? "Business plans" : null,
    difficulty: "standard",
    sources: results.slice(0, 2).map((r) => ({
      url: r.url,
      title: r.title ?? r.url,
      shows: r.excerpts[0] ?? "Documentation for connecting.",
    })),
    notes: documented
      ? "Check the customer's plan includes API access."
      : "No vendor documentation found.",
  };
};

const BY_NAME = new Map(
  [...ROUND_ONE, ...LATER_ROUND, ...ROUND_THREE].map((c) => [c.name, c])
);

const scoreOf = (n: number, what: string) => ({
  score: n,
  reasoning: `Scored ${n} on ${what} from the interview record.`,
});

const scores = (messages: Message[]) => {
  const listed =
    jsonBlock<{ id: string; name: string }[]>(messages, "CANDIDATES") ?? [];
  return {
    candidates: listed.map((item) => {
      const fc = (BY_NAME.get(item.name) ?? ROUND_ONE[2]) as FakeCandidate;
      return {
        id: item.id,
        impact: scoreOf(fc.impact, "impact"),
        feasibility: scoreOf(fc.feasibility, "feasibility"),
        time: scoreOf(fc.time, "time"),
        feasibility_parts: {
          connections: fc.systems.length > 0 ? "One documented API" : "None",
          data_readiness: "Orders are in one spreadsheet",
          staff_change: "Sales changes one habit",
        },
        grounding: fc.grounding,
        adoption: fc.adoption,
        data_problem: false,
        heavy_staff_change: false,
        connections_count: fc.systems.length,
        reads_screens: fc.reads_screens ?? false,
        logs_in_as_staff: false,
        reads_mailbox: false,
        chat_outside_official_api: fc.chat_outside_official_api ?? false,
        weeks_to_first_result: 6 - fc.time,
      };
    }),
  };
};

interface Chosen {
  name: string;
  scores?: {
    feasibility: unknown;
    impact: unknown;
    time: unknown;
  };
  systems: string[];
  value_number: string;
  value_type: string;
}

interface ResearchItem {
  documented: boolean;
  method: string | null;
  plan_tier: string | null;
  sources: { url: string }[];
  system: string;
}

const checks = (name: string) =>
  [
    "A new order appears in the list within 5 minutes of the message.",
    "Each order shows the customer, items and quantities.",
    "Sales can mark an order as sent to the warehouse.",
    "The warehouse sees only orders marked as sent.",
    "A daily summary counts orders taken and orders still open.",
  ].map((description) => ({
    description: `${name}: ${description}`,
    assumption: "Each order names a customer and at least one item.",
  }));

const scope = (chosen: Chosen, researchItems: ResearchItem[], date: string) => {
  const connections = chosen.systems.flatMap((system) => {
    const found = researchItems.find(
      (r) => r.system.toLowerCase() === system.toLowerCase()
    );
    return found?.documented
      ? [
          {
            system: found.system,
            purpose: "Read and write the orders.",
            method: found.method ?? "Official API",
            planTier: found.plan_tier ?? "Business plans",
            sourceUrls: found.sources.map((s) => s.url),
            difficulty: "standard",
          },
        ]
      : [];
  });
  return {
    name: chosen.name,
    whatItDoes: `${chosen.name} keeps the order flow in one place for the sales team.`,
    whatItChanges: "Sales stops copying orders by hand.",
    pricingInputs: {
      connections,
      dataSources: [
        {
          name: "Order spreadsheet",
          description: "The shared spreadsheet sales keeps today.",
        },
      ],
      userRoles: [{ name: "Sales", description: "Works through the orders." }],
      channels: ["web"],
    },
    sampleFiles: [
      {
        name: "Last month's order spreadsheet",
        description: "An export as it is, to check the columns.",
      },
    ],
    checks: checks(chosen.name),
    trial: { days: 7, reason: "Orders come in every day." },
    deliveryDate: date,
    wontDo: ["Take payment.", "Reply to customers on its own."],
    review: {
      scores: chosen.scores ?? {
        impact: scoreOf(3, "impact"),
        feasibility: scoreOf(4, "feasibility"),
        time: scoreOf(4, "time"),
      },
      valueType: chosen.value_type,
      metric: {
        measure: chosen.value_number,
        baseline: "As the user described it",
        expected: "Lower after the trial",
      },
    },
  };
};

const DELIVERY_DATE = /Set deliveryDate to (\d{4}-\d{2}-\d{2})/;
const PICK = /Roald's pick is option (\d)/;

const dateOf = (messages: Message[]) =>
  DELIVERY_DATE.exec(allText(messages))?.[1] ?? "2027-01-14";

const synthesis = (messages: Message[]) => {
  const chosen = jsonBlock<Chosen[]>(messages, "CHOSEN") ?? [];
  const researchItems = jsonBlock<ResearchItem[]>(messages, "RESEARCH") ?? [];
  const pick = Number(PICK.exec(allText(messages))?.[1] ?? 1);
  const date = dateOf(messages);
  return {
    options: chosen.map((c) => scope(c, researchItems, date)),
    pick: {
      option: pick,
      reason:
        "It has a clear number to move, needs few connections and the team can start using it in the first week.",
    },
    rejectedCandidates: [],
  };
};

const singleScope = (messages: Message[]) => {
  const researchItems = jsonBlock<ResearchItem[]>(messages, "RESEARCH") ?? [];
  const date = dateOf(messages);
  const existing = jsonBlock<{
    pricingInputs: { connections: unknown[] };
    wontDo: string[];
  }>(messages, "SCOPE");
  if (existing) {
    // Shrinking: the same build without its connections.
    return {
      ...existing,
      pricingInputs: { ...existing.pricingInputs, connections: [] },
      wontDo: [...existing.wontDo, "Connect to other systems in this build."],
    };
  }
  const chosen = jsonBlock<Chosen[]>(messages, "CHOSEN")?.[0];
  if (chosen) {
    return scope(chosen, researchItems, date);
  }
  return undefined;
};

const critique = (messages: Message[]) => {
  const scopes = jsonBlock<{ index: number }[]>(messages, "SCOPES") ?? [];
  return {
    reviews: scopes.map((s) => ({
      index: s.index,
      pass: true,
      revision_brief: null,
    })),
  };
};

const CHAT_SEARCH_TRIGGER = /meta muse|xero/i;

const chatSearchPlan = (messages: Message[]) => {
  const userMessage = jsonBlock<string>(messages, "USER_MESSAGE") ?? "";
  if (CHAT_SEARCH_TRIGGER.test(userMessage)) {
    return {
      needs_search: true,
      objective: "Verify current capabilities of the external tool mentioned.",
      queries: [userMessage.slice(0, 60)],
    };
  }
  return { needs_search: false, objective: null, queries: [] };
};

/**
 * The feedback step: objects to each option the user's words name (all of
 * them when they name none).
 */
const feedback = (messages: Message[]) => {
  const options =
    jsonBlock<{ option: number; name: string }[]>(messages, "OPTIONS") ?? [];
  const said = JSON.stringify(
    jsonBlock<unknown>(messages, "LAST_FEEDBACK") ?? ""
  ).toLowerCase();
  const named = options.filter((o) => said.includes(o.name.toLowerCase()));
  return {
    objections: (named.length > 0 ? named : options).map((o) => ({
      option: o.option,
      why: "The user said it isn't what they need.",
    })),
    wants: "Something for the part of the business the user described.",
  };
};

export const RESCOPE_NOTE =
  "Every build that would do this needs a system with no published way to connect, reads a website's screens, or works through personal chat accounts, so Roald can't promise it would work. The other options still stand.";

/** The canned reply for a synthesis structured-output call, or undefined. */
export const synthesisReply = (
  name: string,
  messages: Message[]
): unknown | undefined => {
  switch (name) {
    case "synthesis_map":
      return map();
    case "synthesis_candidates":
      return candidates(messages);
    case "synthesis_research":
      return research(messages);
    case "synthesis_score":
      return scores(messages);
    case "synthesis":
      return synthesis(messages);
    case "scope":
      return singleScope(messages);
    case "synthesis_feedback":
      return feedback(messages);
    case "synthesis_rescope_note":
      return { note: RESCOPE_NOTE };
    case "synthesis_pick":
      return {
        reason: "It is the quickest to prove and the team will use it daily.",
      };
    case "synthesis_critique":
      return critique(messages);
    case "options_chat_search":
      return chatSearchPlan(messages);
    default:
      return;
  }
};

export const RESCOPE_FOLLOW_UP = {
  en: "Thanks, that helps. Which part of the business would you most like the first build to change: quotes, stock or reporting?",
  zh: "多謝，咁樣好有用。你最想第一個項目改善邊方面：報價、存貨定係報表？",
};
