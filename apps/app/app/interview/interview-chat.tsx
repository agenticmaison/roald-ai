"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { Progress } from "@repo/design-system/components/ui/progress";
import { Textarea } from "@repo/design-system/components/ui/textarea";
import type { ClientMessage, InterviewState } from "@repo/interview/routes";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  type KeyboardEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

// The interview chat: a plain transcript (no bubbles), Roald's turns marked
// with a small vermilion ROALD label, the user's in ink. Roald's reply
// streams in as plain text; the saved transcript is fetched again when it
// ends, so what is shown is always what is stored.

const HEARTBEAT_MS = 15_000;
const IDLE_AFTER_MS = 60_000;
const POLL_MS = 1500;
// The record update took up to 33 s with the real model.
const RECORD_POLLS = 30;

type Phase = "idle" | "replying" | "error";

interface Pending {
  clientMessageId: string;
  content: string;
}

interface TurnBody {
  clientMessageId?: string;
  content?: string;
  recap?: boolean;
}

interface InterviewChatProperties {
  readonly initial: InterviewState;
  readonly recapDue: boolean;
}

const sleep = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const post = (path: string, body: unknown) =>
  fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

/** What Roald writes when the page opens: the opening, a missing reply, a recap, or nothing. */
const dueTurn = (state: InterviewState, recapDue: boolean): TurnBody | null => {
  const last = state.messages.at(-1);
  if (!last || last.role === "user") {
    return {};
  }
  return recapDue ? { recap: true } : null;
};

type TurnOutcome = "streamed" | "busy" | "refused" | "failed";

/** Posts a turn and streams Roald's words into `onText`. */
const sendTurn = async (
  interviewId: string,
  body: TurnBody,
  onText: (text: string) => void
): Promise<TurnOutcome> => {
  try {
    const response = await post("/api/interview/turn", {
      interviewId,
      ...body,
    });
    if (response.status === 409) {
      const reason = ((await response.json()) as { error?: string }).error;
      return reason === "busy" ? "busy" : "refused";
    }
    if (!(response.ok && response.body)) {
      return "failed";
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let text = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        return "streamed";
      }
      text += decoder.decode(value, { stream: true });
      onText(text);
    }
  } catch {
    return "failed";
  }
};

const Turn = ({
  label,
  message,
  roald,
}: {
  readonly label: string;
  readonly message: Pick<ClientMessage, "content">;
  readonly roald: boolean;
}) => (
  <li
    className="flex flex-col gap-1 border-border border-t pt-4"
    data-role={roald ? "roald" : "user"}
  >
    <span className={roald ? "label-caps text-accent" : "label-caps"}>
      {label}
    </span>
    <p className="whitespace-pre-wrap text-foreground leading-relaxed">
      {message.content}
    </p>
  </li>
);

export const InterviewChat = ({
  initial,
  recapDue,
}: InterviewChatProperties) => {
  const t = useTranslations("app.interview");
  const interviewId = initial.id;

  const [state, setState] = useState<InterviewState>(initial);
  const [draft, setDraft] = useState<string | null>(null);
  const [optimistic, setOptimistic] = useState<Pending | null>(null);
  const [input, setInput] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");

  const pending = useRef<Pending | null>(null);
  const lastInteraction = useRef(Date.now());
  const started = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const refresh = useCallback(async (): Promise<InterviewState | null> => {
    try {
      const response = await fetch(`/api/interview/state?id=${interviewId}`, {
        cache: "no-store",
      });
      if (!response.ok) {
        return null;
      }
      const next = (await response.json()) as InterviewState;
      setState(next);
      return next;
    } catch {
      return null;
    }
  }, [interviewId]);

  /** After a reply, wait for the record update so progress moves. */
  const awaitRecord = useCallback(async () => {
    for (let i = 0; i < RECORD_POLLS; i++) {
      const next = await refresh();
      if (!next || next.recordCurrent) {
        return;
      }
      await sleep(POLL_MS);
    }
  }, [refresh]);

  /** Waits while a reply is being written elsewhere (another tab or device). */
  const awaitOtherReply = useCallback(async () => {
    for (let i = 0; i < 80; i++) {
      const next = await refresh();
      if (!next?.replying) {
        return next;
      }
      await sleep(POLL_MS);
    }
    return null;
  }, [refresh]);

  const requestTurn = useCallback(
    async (body: TurnBody) => {
      setPhase("replying");
      setDraft("");
      const outcome = await sendTurn(interviewId, body, setDraft);
      if (outcome === "busy") {
        await awaitOtherReply();
      }
      const failed = outcome === "failed";

      // What is stored decides what happened: a reply the server finished
      // after the connection dropped is shown, not written again.
      let next = await refresh();
      if (next?.replying) {
        next = await awaitOtherReply();
      }
      const last = next?.messages.at(-1);
      const sent = pending.current;
      setDraft(null);
      const lost =
        sent !== null &&
        next !== null &&
        !next.messages.some((m) => m.clientMessageId === sent.clientMessageId);
      if (lost) {
        // The message never reached the server: give the text back.
        setOptimistic(null);
        setInput((current) => current || sent.content);
      }
      if (lost && outcome === "busy") {
        // Another tab's reply was being written. It is shown now, and the
        // user can send theirs again.
        pending.current = null;
        setPhase("idle");
        awaitRecord();
        return;
      }
      if (next && last?.role === "roald" && !lost) {
        pending.current = null;
        setOptimistic(null);
        setPhase("idle");
        if (!failed) {
          awaitRecord();
        }
        return;
      }
      setPhase("error");
    },
    [awaitOtherReply, awaitRecord, interviewId, refresh]
  );

  const send = useCallback(() => {
    const content = input.trim();
    if (!content || phase !== "idle") {
      return;
    }
    const message = { content, clientMessageId: crypto.randomUUID() };
    pending.current = message;
    setOptimistic(message);
    setInput("");
    requestTurn(message);
  }, [input, phase, requestTurn]);

  const retry = useCallback(() => {
    const message = pending.current;
    if (
      message &&
      !state.messages.some(
        (m) => m.role === "user" && m.content === message.content
      )
    ) {
      setOptimistic(message);
      setInput("");
      requestTurn(message);
      return;
    }
    requestTurn(message ?? {});
  }, [requestTurn, state.messages]);

  const event = useCallback(
    (kind: "opened" | "left" | "resumed", beacon = false) => {
      const body = JSON.stringify({ interviewId, kind });
      if (beacon && typeof navigator.sendBeacon === "function") {
        navigator.sendBeacon("/api/interview/event", body);
        return;
      }
      post("/api/interview/event", { interviewId, kind }).catch(
        () => undefined
      );
    },
    [interviewId]
  );

  // Start: wait for the website read, then the opening, a pending reply or a
  // recap, whichever is due.
  useEffect(() => {
    if (started.current) {
      return;
    }
    started.current = true;
    const run = async () => {
      let current: InterviewState | null = initial;
      while (current?.status === "reading_website") {
        await sleep(POLL_MS);
        current = (await refresh()) ?? current;
      }
      if (current?.status !== "in_progress") {
        return;
      }
      // Roald's opening may be there before they first come in.
      event(
        current.messages.some((m) => m.role === "user") ? "resumed" : "opened"
      );
      if (current.replying) {
        await awaitOtherReply();
        await awaitRecord();
        return;
      }
      const due = dueTurn(current, recapDue);
      if (due) {
        await requestTurn(due);
      } else if (!current.recordCurrent) {
        // The page retries a missed record update; show it once it's saved.
        await awaitRecord();
      }
    };
    run();
  }, [
    awaitOtherReply,
    awaitRecord,
    event,
    initial,
    recapDue,
    refresh,
    requestTurn,
  ]);

  // Active time: a heartbeat while the tab is visible and the user has
  // interacted in the last minute. The server caps each one.
  useEffect(() => {
    const mark = () => {
      lastInteraction.current = Date.now();
    };
    const kinds = [
      "keydown",
      "pointerdown",
      "pointermove",
      "scroll",
      "touchstart",
    ];
    for (const kind of kinds) {
      window.addEventListener(kind, mark, { passive: true });
    }
    const timer = window.setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastInteraction.current < IDLE_AFTER_MS
      ) {
        post("/api/interview/activity", {
          interviewId,
          seconds: HEARTBEAT_MS / 1000,
        }).catch(() => undefined);
      }
    }, HEARTBEAT_MS);
    const visibility = () => {
      if (document.visibilityState === "hidden") {
        event("left", true);
      } else {
        mark();
        event("resumed");
      }
    };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      for (const kind of kinds) {
        window.removeEventListener(kind, mark);
      }
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [event, interviewId]);

  // Keep the newest turn in view, and the cursor in the box after a reply.
  const messageCount = state.messages.length;
  const ready = state.ready;
  useEffect(() => {
    if (messageCount > 0 || draft || phase === "error" || ready) {
      endRef.current?.scrollIntoView({ block: "end" });
    }
  }, [messageCount, draft, phase, ready]);
  useEffect(() => {
    if (phase === "idle") {
      inputRef.current?.focus();
    }
  }, [phase]);

  if (state.status === "reading_website") {
    return (
      <section
        aria-live="polite"
        className="flex flex-col gap-3 border-border border-t pt-6"
      >
        <span className="label-caps text-accent">{t("roald")}</span>
        <p className="text-lg">{t("readingTitle")}</p>
        <p className="text-muted-foreground">{t("readingBody")}</p>
      </section>
    );
  }

  const showOptimistic =
    optimistic !== null &&
    !state.messages.some(
      (m) => m.role === "user" && m.content === optimistic.content
    );

  return (
    <div className="flex flex-col gap-8">
      <ProgressMarker covered={state.covered} total={state.total} />
      <Transcript
        draft={draft}
        messages={state.messages}
        optimistic={showOptimistic ? optimistic : null}
      />
      {phase === "error" ? <TurnError onRetry={retry} /> : null}
      {state.ready && state.status === "in_progress" && phase !== "replying" ? (
        <FinishPanel interviewId={interviewId} />
      ) : null}
      <Composer
        disabled={phase !== "idle"}
        inputRef={inputRef}
        onChange={setInput}
        onSend={send}
        replying={phase === "replying"}
        value={input}
      />
      <div ref={endRef} />
    </div>
  );
};

const ProgressMarker = ({
  covered,
  total,
}: {
  readonly covered: number;
  readonly total: number;
}) => {
  const t = useTranslations("app.interview");
  return (
    <section aria-label={t("progressLabel")} className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-4">
        <span className="label-caps">{t("progressLabel")}</span>
        <span className="label-caps" data-testid="progress-count">
          {t("progress", { covered, total })}
        </span>
      </div>
      <Progress
        aria-label={t("progressLabel")}
        value={(covered / total) * 100}
      />
    </section>
  );
};

const Transcript = ({
  draft,
  messages,
  optimistic,
}: {
  readonly draft: string | null;
  readonly messages: ClientMessage[];
  readonly optimistic: Pending | null;
}) => {
  const t = useTranslations("app.interview");
  return (
    <ol
      aria-live="polite"
      className="flex flex-col gap-6"
      data-testid="transcript"
    >
      {messages.map((message) => (
        <Turn
          key={message.id}
          label={message.role === "roald" ? t("roald") : t("you")}
          message={message}
          roald={message.role === "roald"}
        />
      ))}
      {optimistic ? (
        <Turn label={t("you")} message={optimistic} roald={false} />
      ) : null}
      {draft === null ? null : (
        <li
          className="flex flex-col gap-1 border-border border-t pt-4"
          data-role="roald-draft"
        >
          <span className="label-caps text-accent">{t("roald")}</span>
          <p className="whitespace-pre-wrap leading-relaxed">
            {draft || (
              <span className="text-muted-foreground">{t("thinking")}</span>
            )}
          </p>
        </li>
      )}
    </ol>
  );
};

const TurnError = ({ onRetry }: { readonly onRetry: () => void }) => {
  const t = useTranslations("app.interview");
  return (
    <div
      className="flex flex-col gap-3 border-2 border-foreground p-4"
      data-testid="turn-error"
      role="alert"
    >
      <p className="font-medium">{t("errorTitle")}</p>
      <p className="text-muted-foreground">{t("errorBody")}</p>
      <Button
        className="self-start"
        onClick={onRetry}
        type="button"
        variant="outline"
      >
        {t("retry")}
      </Button>
    </div>
  );
};

// What waits on the user: the accent marks it.
const FinishPanel = ({ interviewId }: { readonly interviewId: string }) => {
  const t = useTranslations("app.interview");
  const router = useRouter();
  const [finishing, setFinishing] = useState(false);
  const [failed, setFailed] = useState(false);

  const finish = async () => {
    setFinishing(true);
    setFailed(false);
    try {
      const response = await post("/api/interview/complete", { interviewId });
      if (response.ok) {
        router.push("/interview/done");
        return;
      }
    } catch {
      // Shown below.
    }
    setFinishing(false);
    setFailed(true);
  };

  return (
    <section
      className="flex flex-col gap-3 border-accent border-l-4 pl-4"
      data-testid="finish"
    >
      <p className="font-medium">{t("finishTitle")}</p>
      <p className="text-muted-foreground">{t("finishBody")}</p>
      <Button
        className="self-start"
        disabled={finishing}
        onClick={finish}
        type="button"
      >
        {finishing ? t("finishing") : t("finish")}
      </Button>
      {failed ? <p role="alert">{t("finishError")}</p> : null}
    </section>
  );
};

const Composer = ({
  disabled,
  inputRef,
  onChange,
  onSend,
  replying,
  value,
}: {
  readonly disabled: boolean;
  readonly inputRef: RefObject<HTMLTextAreaElement | null>;
  readonly onChange: (value: string) => void;
  readonly onSend: () => void;
  readonly replying: boolean;
  readonly value: string;
}) => {
  const t = useTranslations("app.interview");
  // Enter sends; Shift+Enter (and Enter while composing Chinese) does not.
  const onKeyDown = (keyEvent: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      keyEvent.key === "Enter" &&
      !keyEvent.shiftKey &&
      !keyEvent.nativeEvent.isComposing
    ) {
      keyEvent.preventDefault();
      onSend();
    }
  };
  return (
    <form
      className="sticky bottom-0 flex flex-col gap-2 border-border border-t bg-background pt-4 pb-4"
      onSubmit={(formEvent) => {
        formEvent.preventDefault();
        onSend();
      }}
    >
      <label className="sr-only" htmlFor="interview-input">
        {t("inputLabel")}
      </label>
      <Textarea
        className="max-h-60 min-h-24"
        disabled={disabled}
        id="interview-input"
        maxLength={8000}
        onChange={(change) => onChange(change.target.value)}
        onKeyDown={onKeyDown}
        placeholder={replying ? t("waiting") : t("placeholder")}
        ref={inputRef}
        value={value}
      />
      <div className="flex items-center justify-end gap-4 sm:justify-between">
        <span className="hidden text-muted-foreground text-sm sm:inline">
          {t("hint")}
        </span>
        <Button disabled={disabled || !value.trim()} type="submit">
          {t("send")}
        </Button>
      </div>
    </form>
  );
};
