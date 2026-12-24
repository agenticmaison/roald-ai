// A fake OpenRouter for local runs and end-to-end tests. Never used in
// production (OPENROUTER_BASE_URL is refused there).
//
//   node packages/model/dev/fake-openrouter.ts          # port 4010
//   FAKE_OPENROUTER_PORT=4011 node packages/model/dev/fake-openrouter.ts
//
// Then point the app at it in apps/app/.env.local:
//   OPENROUTER_API_KEY="sk-or-dev-fake"
//   OPENROUTER_BASE_URL="http://127.0.0.1:4010/api/v1"
//   MODEL_INTERVIEW="fakemaker/roald-dev" (and the other MODEL_* purposes)
//
// POST /api/v1/chat/completions, OpenAI-compatible, with SSE streaming and a
// usage chunk. It echoes the requested model as the served model, so the
// model layer's served-model check passes. Replies are scripted and
// deterministic:
//   - Roald's turns: an opening based on the website summary in the system
//     prompt, then one question per turn, walking the interview in order:
//     mandate, number, test, workflow, decisions, systems, sweep, playback.
//     In Traditional Chinese when the latest user message is Chinese or the
//     prompt says the interview is in Traditional Chinese.
//   - Structured output (response_format json_schema): JSON generated from
//     the schema. For the interview record, coverage follows the number of
//     user answers so far (all five after eight answers).
//   - Synthesis steps (map, candidates, research, scores, scopes, shrink,
//     pick) get scripted, valid replies from fake-synthesis.ts, and the
//     rescoping follow-up gets a scripted question. In the proposals chat,
//     Roald asks that question first; the next message starts a new round.
//   - A Roald turn whose latest user message contains "#fail" gets HTTP 500
//     the first two times (the model layer retries once), so the chat shows
//     its error and retry. Structured calls are never failed.

import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { RESCOPE_FOLLOW_UP, synthesisReply } from "./fake-synthesis.ts";

const PORT = Number(process.env.FAKE_OPENROUTER_PORT ?? 4010);
const PROVIDER = "FakeRouter";
const DELAY_MS = Number(process.env.FAKE_OPENROUTER_DELAY_MS ?? 12);
// Slows synthesis calls so the waiting page's steps can be watched.
const SYNTHESIS_DELAY_MS = Number(
  process.env.FAKE_OPENROUTER_SYNTHESIS_DELAY_MS ?? 0
);

interface Message {
  content: string;
  role: string;
}

interface JsonSchema {
  anyOf?: JsonSchema[];
  enum?: unknown[];
  items?: JsonSchema;
  properties?: Record<string, JsonSchema>;
  type?: string | string[];
}

interface Body {
  messages?: Message[];
  model?: string;
  response_format?: { json_schema?: { name?: string; schema?: JsonSchema } };
  stream?: boolean;
}

const CJK = /[㐀-鿿]/;
const failures = new Map<string, number>();

const sleep = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const readBody = (request: IncomingMessage): Promise<string> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });

const between = (text: string, start: string, end: string): string | null => {
  const from = text.indexOf(start);
  if (from === -1) {
    return null;
  }
  const to = text.indexOf(end, from + start.length);
  return text.slice(from + start.length, to === -1 ? undefined : to).trim();
};

// ---------------------------------------------------------------- Roald's turns

const EN_QUESTIONS = [
  "Thanks. Let me pin a number so I can size things properly. Roughly what is the business's annual revenue? If you'd rather not say, a number you run on, such as orders per week, works too. My guess from the site is a small team, so somewhere under HK$20M?",
  "Got it. You said the pain is in how orders come in. What shows you that's where the problem is, rather than, say, in delivery? Is it complaints, lost orders or overtime?",
  "Let's walk the order workflow. Who starts it when a customer orders, and what gets handed to whom until it's done? My guess: a customer messages sales, sales writes it into a spreadsheet, and the warehouse picks from that.",
  "When sales takes an order, what do they decide at that point, and what information do they decide it on? For example, whether the stock is there, or whether the customer's credit is good.",
  "Which systems does this workflow touch, and which plan or edition are you on? Where does the order data live, and in what form: a spreadsheet, a WhatsApp chat, an accounting system? And how many orders a week come through?",
  "Before I play it back: is there anything that eats time that we haven't talked about? Quotes, chasing payment, stock counts?",
  "Here's what I understood. Orders come in by WhatsApp to sales, get typed into a shared spreadsheet, and the warehouse picks from it; the pain is orders lost between the chat and the sheet. You run about the number you gave me. Is that right, or what did I get wrong?",
];

const ZH_QUESTIONS = [
  "多謝。想先定一個數字：公司一年營業額大約幾多？如果唔方便講，講一個你哋日常睇開嘅數字都得，例如每星期幾多張單。我估係少過二千萬港元？",
  "明白。你話問題出喺接單。有咩顯示問題真係喺嗰度，而唔係喺送貨？係投訴、漏單定係加班？",
  "我哋行一次接單流程。客人落單時邊個開始處理？之後交俾邊個，做到點先算完成？我估係客人 WhatsApp 營業員，營業員抄落試算表，倉務再跟住執貨。",
  "營業員接單嗰陣要決定啲咩？佢根據咩資料去決定？例如有冇貨，或者客人信用好唔好。",
  "呢個流程用到邊啲系統？用緊邊個版本或者計劃？訂單資料放喺邊、係咩格式？每星期大約有幾多張單？",
  "總結之前：仲有冇啲好嘥時間嘅工作我哋未講到？例如報價、追數、點貨？",
  "我理解係咁：訂單經 WhatsApp 傳俾營業員，再抄入共用試算表，倉務跟住執貨；問題係訂單喺對話同試算表之間漏咗。啱唔啱？有冇搞錯？",
];

const EN_DONE =
  "Thank you, that's everything I need. You can finish the interview now, and I'll start working on your options.";
const ZH_DONE =
  "多謝你，我需要嘅資料已經齊。你而家可以完成訪談，我會開始準備方案。";

const FIRST_SENTENCE = /^(.{10,240}?[.!?。])(\s|$)/;
const CHAT_APPS = /whatsapp|wechat|微信/i;

const firstSentence = (text: string): string => {
  const line = text.split("\n").find((l) => l.trim()) ?? "";
  const match = FIRST_SENTENCE.exec(line);
  return (match?.[1] ?? line.slice(0, 200)).trim();
};

const LINES = {
  en: {
    known: (site: string) =>
      `Hello, I'm Roald. From your website, here's what I understood: ${site} Tell me if I've got that wrong. To start: what made you come to Roald, and where do you think the biggest pain or opportunity in the business is?`,
    unknown:
      "Hello, I'm Roald. I couldn't read your website, so I'll ask instead. To start: what made you come to Roald, and where do you think the biggest pain or opportunity in the business is?",
    mandate:
      "What made you come to Roald, and where is the biggest pain or opportunity?",
    recap: (question: string) =>
      `Welcome back. So far we've covered why you came and part of how the business runs. Where we left off: ${question}`,
    questions: EN_QUESTIONS,
    done: EN_DONE,
  },
  zh: {
    known: (site: string) =>
      `你好，我係 Roald。我睇過你哋網站，理解係：${site} 如果有錯請話我知。咁你今次點解會搵 Roald？你覺得公司最大嘅痛點或者機會喺邊？`,
    unknown:
      "你好，我係 Roald。我未能讀到你哋網站，所以會直接問你。你今次點解會搵 Roald？你覺得公司最大嘅痛點或者機會喺邊？",
    mandate: "你今次點解會搵 Roald？最大嘅痛點或者機會喺邊？",
    recap: (question: string) =>
      `歡迎返嚟。到目前為止，我哋講咗你嚟嘅原因同部分運作。我上次問到：${question}`,
    questions: ZH_QUESTIONS,
    done: ZH_DONE,
  },
};

/** The follow-up question first; the next message starts a new round. */
const optionsChatReply = (system: string, userTurns: Message[]): string => {
  // The first user message is the page's data (SELECTED_OPTION_ID, OPTIONS).
  const [first, ...rest] = userTurns.slice(1).map((m) => m.content);
  return rest.length > 0 && system.includes("append on the very last line")
    ? `Got it, I'm putting together updated options now.\n[[REGENERATE: ${first}]]`
    : RESCOPE_FOLLOW_UP.en;
};

const roaldReply = (messages: Message[]): string => {
  const system = messages.find((m) => m.role === "system")?.content ?? "";
  const userTurns = messages.filter(
    (m) => m.role === "user" && !m.content.startsWith("(The user has")
  );
  const lastUser = userTurns.at(-1)?.content ?? "";
  const chinese =
    CJK.test(lastUser) ||
    (userTurns.length === 0 &&
      system.includes("The user chose Traditional Chinese"));
  const lines = chinese ? LINES.zh : LINES.en;
  const website = between(
    system,
    "## What the website says (read before the interview)\n",
    "\n\n## "
  );
  const answered = userTurns.length;

  if (system.includes("TASK: rescope_follow_up")) {
    const wrong = messages.at(-1)?.content ?? "";
    const said = wrong.slice(wrong.indexOf("What the user says is wrong:"));
    return CJK.test(said) ? RESCOPE_FOLLOW_UP.zh : RESCOPE_FOLLOW_UP.en;
  }
  if (system.includes("TASK: options_chat")) {
    return optionsChatReply(system, userTurns);
  }
  if (system.includes("TASK: opening")) {
    return website ? lines.known(firstSentence(website)) : lines.unknown;
  }
  if (system.includes("TASK: recap")) {
    const open = answered === 0 ? lines.mandate : lines.questions[answered - 1];
    return lines.recap(open ?? lines.done);
  }
  return lines.questions[answered - 1] ?? lines.done;
};

// ---------------------------------------------------------- structured output

const typeOf = (schema: JsonSchema): string => {
  if (schema.anyOf) {
    const first = schema.anyOf.find((s) => typeOf(s) !== "null");
    return first ? typeOf(first) : "null";
  }
  if (Array.isArray(schema.type)) {
    return schema.type.find((t) => t !== "null") ?? "null";
  }
  return schema.type ?? (schema.enum ? "string" : "object");
};

const nonNull = (schema: JsonSchema): JsonSchema =>
  schema.anyOf?.find((s) => typeOf(s) !== "null") ?? schema;

/** A value that satisfies the schema; `fill` may supply one by path. */
const generate = (
  schema: JsonSchema,
  path: string[],
  fill: (path: string[]) => unknown
): unknown => {
  const supplied = fill(path);
  if (supplied !== undefined) {
    return supplied;
  }
  const actual = nonNull(schema);
  if (actual.enum) {
    return actual.enum[0];
  }
  switch (typeOf(actual)) {
    case "object":
      return Object.fromEntries(
        Object.entries(actual.properties ?? {}).map(([key, child]) => [
          key,
          generate(child, [...path, key], fill),
        ])
      );
    case "array":
      return [];
    case "boolean":
      return false;
    case "number":
    case "integer":
      return 0;
    case "null":
      return null;
    default:
      return `(${path.join(".")})`;
  }
};

const transcriptOf = (messages: Message[]): Message[] => {
  const text = messages.map((m) => m.content).join("\n");
  const raw = between(text, "TRANSCRIPT_JSON:\n", "\nEND_TRANSCRIPT");
  try {
    return raw ? (JSON.parse(raw) as Message[]) : [];
  } catch {
    return [];
  }
};

const recordFill = (messages: Message[]) => {
  const transcript = transcriptOf(messages);
  const answers = transcript.filter((m) => m.role === "user");
  const n = answers.length;
  const said = (i: number) => answers[i]?.content ?? null;
  const whatsapp = answers.some((m) => CHAT_APPS.test(m.content));
  const workflow = {
    name: "Order taking",
    area: "Sales",
    who_starts_it: "The customer, by message to sales",
    stages: [
      {
        step: "Copy the order into the spreadsheet",
        owner: "Sales",
        hands_to: "Warehouse",
      },
    ],
    where_exceptions_go: n >= 4 ? "To the owner, by phone" : null,
    what_done_looks_like: n >= 4 ? "Goods picked and delivered" : null,
    where_time_and_money_pile_up: null,
    systems_touched: n >= 6 ? ["Shared spreadsheet"] : [],
    data_location_and_form:
      n >= 6 ? "A shared spreadsheet, one row per order" : null,
    who_would_use_a_build: n >= 6 ? "Sales" : null,
    channel: n >= 6 ? "WhatsApp" : null,
    how_often: n >= 6 ? "Daily" : null,
  };
  const decisions = [
    {
      role: "Sales",
      decision: "Whether stock is available to fulfil an order",
      information_used: "Shared spreadsheet",
      decided_by_feel: "Estimates when the spreadsheet is behind",
      found_out_too_late: "Stockouts discovered after promising delivery",
      information_lacking: "Live stock levels",
    },
  ];
  return (path: string[]): unknown => {
    const key = path.join(".");
    switch (key) {
      case "mandate.in_their_words":
        return said(0);
      case "number.kind":
        return n >= 2 ? "operating_number" : null;
      case "number.value_as_stated":
        return said(1);
      case "number.label":
        return n >= 2 ? "as stated by the user" : null;
      case "workflows":
        return n >= 3 ? [workflow] : [];
      case "decisions":
        return n >= 4 ? decisions : [];
      case "coverage.mandate":
        return n >= 1;
      case "coverage.number":
        return n >= 2;
      case "coverage.workflows":
        return n >= 4;
      case "coverage.feasibility_facts":
        return n >= 6;
      case "coverage.confirm_pass":
        return n >= 8;
      case "needs_whatsapp_or_wechat":
        return whatsapp;
      default:
        break;
    }
    // Other mandate and number fields stay null: nothing is guessed.
    if (path.length === 2 && (path[0] === "mandate" || path[0] === "number")) {
      return null;
    }
    return undefined;
  };
};

const websiteFill = (messages: Message[]) => {
  const text = messages.map((m) => m.content).join("\n");
  const raw = between(text, "WEBSITE_PAGES:\n", "\u0000");
  let first = "";
  try {
    const pages = JSON.parse(raw ?? "[]") as {
      title: string | null;
      text: string;
    }[];
    const home = pages[0];
    first = firstSentence(home?.text ?? "") || (home?.title ?? "");
  } catch {
    first = "";
  }
  return (path: string[]): unknown => {
    switch (path.join(".")) {
      case "summary":
        return first || "The website describes the business briefly.";
      case "industry":
        return "commercial kitchen equipment";
      case "could_not_tell":
        return [
          "How many staff work on orders",
          "Which systems the business uses",
        ];
      default:
        return path.length === 1 &&
          path[0] !== "offerings" &&
          path[0] !== "channels_mentioned"
          ? null
          : undefined;
    }
  };
};

const preparationFill = (messages: Message[]) => {
  const system = messages[0]?.content ?? "";
  const text = messages.at(-1)?.content ?? "";
  const site = between(text, "## Website summary\n", "\n\nSEARCH_RESULTS:");
  const lines = system.includes("The user chose Traditional Chinese")
    ? LINES.zh
    : LINES.en;
  const results = JSON.parse(
    between(text, "SEARCH_RESULTS:\n", "\u0000") ?? "[]"
  ) as { title: string | null; url: string }[];
  return (path: string[]): unknown => {
    switch (path.join(".")) {
      case "opening":
        return site && !site.startsWith("(")
          ? lines.known(firstSentence(site))
          : lines.unknown;
      case "questions":
        return [
          {
            topic: "workflows",
            question: "Who checks stock before an order is confirmed?",
            why: "Shows where orders wait.",
          },
          {
            topic: "systems",
            question: "Where do WhatsApp orders get written down?",
            why: "Shows where orders could get lost.",
          },
        ];
      case "findings":
        return results.map(({ title, url }) => ({
          finding: title ?? url,
          url,
        }));
      default:
        return undefined;
    }
  };
};

const structuredReply = (body: Body): string => {
  const format = body.response_format?.json_schema;
  const messages = body.messages ?? [];
  const fills: Record<string, (path: string[]) => unknown> = {
    interview_record: recordFill(messages),
    website_summary: websiteFill(messages),
    ...(format?.name === "interview_preparation"
      ? { interview_preparation: preparationFill(messages) }
      : {}),
  };
  const canned = synthesisReply(format?.name ?? "", messages);
  if (canned !== undefined) {
    return JSON.stringify(canned);
  }
  const fill = fills[format?.name ?? ""] ?? (() => undefined);
  return JSON.stringify(generate(format?.schema ?? {}, [], fill));
};

// ------------------------------------------------------------------- server

const usage = (prompt: string, reply: string) => ({
  prompt_tokens: Math.ceil(prompt.length / 4),
  completion_tokens: Math.ceil(reply.length / 4),
  total_tokens: Math.ceil((prompt.length + reply.length) / 4),
  cost: 0,
});

const sendJson = (response: ServerResponse, status: number, body: unknown) => {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
};

const chunks = (text: string): string[] => text.match(/\S+\s*|\s+/g) ?? [text];

const handle = async (request: IncomingMessage, response: ServerResponse) => {
  if (request.method === "GET" && request.url === "/health") {
    sendJson(response, 200, { ok: true });
    return;
  }
  if (
    request.method !== "POST" ||
    !request.url?.endsWith("/chat/completions")
  ) {
    sendJson(response, 404, { error: { message: "Not found" } });
    return;
  }
  if (!request.headers.authorization?.startsWith("Bearer sk-or-")) {
    sendJson(response, 401, { error: { message: "No key" } });
    return;
  }
  const body = JSON.parse(await readBody(request)) as Body;
  const model = body.model ?? "fakemaker/unknown";
  const messages = body.messages ?? [];
  const prompt = messages.map((m) => m.content).join("\n");

  const lastUser =
    messages.filter((m) => m.role === "user").at(-1)?.content ?? "";
  if (!body.response_format && lastUser.includes("#fail")) {
    const count = failures.get(lastUser) ?? 0;
    if (count < 2) {
      failures.set(lastUser, count + 1);
      sendJson(response, 500, { error: { message: "Scripted failure" } });
      return;
    }
  }

  const formatName = body.response_format?.json_schema?.name ?? "";
  if (
    SYNTHESIS_DELAY_MS > 0 &&
    (formatName.startsWith("synthesis") || formatName === "scope")
  ) {
    await sleep(SYNTHESIS_DELAY_MS);
  }
  const reply = body.response_format
    ? structuredReply(body)
    : roaldReply(messages);
  const id = `gen-fake-${Date.now()}`;

  if (!body.stream) {
    sendJson(response, 200, {
      id,
      model,
      provider: PROVIDER,
      choices: [
        {
          message: { role: "assistant", content: reply },
          finish_reason: "stop",
        },
      ],
      usage: usage(prompt, reply),
    });
    return;
  }

  response.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    connection: "keep-alive",
  });
  response.write(": OPENROUTER PROCESSING\n\n");
  const event = (data: unknown) =>
    response.write(`data: ${JSON.stringify(data)}\n\n`);
  for (const part of chunks(reply)) {
    event({
      id,
      model,
      provider: PROVIDER,
      choices: [{ delta: { content: part }, finish_reason: null }],
    });
    await sleep(DELAY_MS);
  }
  event({
    id,
    model,
    provider: PROVIDER,
    choices: [{ delta: {}, finish_reason: "stop" }],
  });
  event({
    id,
    model,
    provider: PROVIDER,
    choices: [],
    usage: usage(prompt, reply),
  });
  response.write("data: [DONE]\n\n");
  response.end();
};

createServer((request, response) => {
  handle(request, response).catch((error: unknown) => {
    sendJson(response, 500, { error: { message: String(error) } });
  });
}).listen(PORT, "127.0.0.1", () => {
  process.stdout.write(
    `${JSON.stringify({ level: "info", msg: "fake_openrouter.listening", port: PORT })}\n`
  );
});
