"use client";

import { Button } from "@repo/design-system/components/ui/button";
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

// The interview chat: a plain editorial transcript, Roald's turns marked
// with a small accent ROALD label, the user's set in a subtle bordered band.
// Roald's reply streams in as plain text; the saved transcript is fetched
// again when it ends, so what is shown is always what is stored. Once all
// five end conditions are covered and saved, synthesis starts automatically
// and moves to the dedicated /interview/done -> /options pages.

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
    className={
      roald
        ? "flex flex-col gap-1.5"
        : "flex flex-col gap-1.5 border-foreground/25 border-l-2 bg-muted/60 px-4 py-3"
    }
    data-role={roald ? "roald" : "user"}
  >
    <span
      className={
        roald
          ? "font-bold text-foreground text-sm"
          : "text-muted-foreground text-sm"
      }
    >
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
  const router = useRouter();
  const interviewId = initial.id;

  const [state, setState] = useState<InterviewState>(initial);
  const [startingSynthesis, setStartingSynthesis] = useState(false);
  const [synthesisStartError, setSynthesisStartError] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [optimistic, setOptimistic] = useState<Pending | null>(null);
  const [input, setInput] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");

  const pending = useRef<Pending | null>(null);
  const lastInteraction = useRef(Date.now());
  const started = useRef(false);
  const autoCompleted = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const beginSynthesis = useCallback(async () => {
    setStartingSynthesis(true);
    setSynthesisStartError(false);
    try {
      const response = await post("/api/interview/complete", { interviewId });
      if (response.ok) {
        router.push("/interview/done");
        return;
      }
    } catch {
      // Shown below.
    }
    setStartingSynthesis(false);
    setSynthesisStartError(true);
  }, [interviewId, router]);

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

  /** After a reply, wait for the record update so readiness updates. */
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
    if (!content || phase !== "idle" || startingSynthesis) {
      return;
    }
    const message = { content, clientMessageId: crypto.randomUUID() };
    stickToBottom.current = true;
    pending.current = message;
    setOptimistic(message);
    setInput("");
    requestTurn(message);
  }, [input, phase, requestTurn, startingSynthesis]);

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

  // Automatically complete the interview and advance to the dedicated
  // synthesis / options flow once all five items are covered and saved.
  useEffect(() => {
    if (
      state.ready &&
      state.status === "in_progress" &&
      phase === "idle" &&
      !autoCompleted.current
    ) {
      autoCompleted.current = true;
      stickToBottom.current = true;
      beginSynthesis();
    }
  }, [beginSynthesis, phase, state.ready, state.status]);

  const handleScroll = useCallback(() => {
    lastInteraction.current = Date.now();
    const el = scrollRef.current;
    if (!el) {
      return;
    }
    stickToBottom.current =
      el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }, []);

  // Keep the newest turn in view without hijacking manual scroll, and return
  // focus to the input box after a reply.
  const messageCount = state.messages.length;
  const ready = state.ready;
  useEffect(() => {
    if (
      stickToBottom.current &&
      scrollRef.current &&
      (messageCount > 0 ||
        draft !== null ||
        phase === "error" ||
        ready ||
        startingSynthesis)
    ) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messageCount, draft, phase, ready, startingSynthesis]);
  useEffect(() => {
    if (phase === "idle" && !startingSynthesis) {
      inputRef.current?.focus();
    }
  }, [phase, startingSynthesis]);

  if (state.status === "reading_website") {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-5 py-8 sm:px-8">
        <section aria-live="polite" className="flex flex-col gap-3">
          <span className="font-bold text-foreground text-sm">
            {t("roald")}
          </span>
          <p className="text-lg">{t("readingTitle")}</p>
          <p className="text-muted-foreground">{t("readingBody")}</p>
        </section>
      </div>
    );
  }

  const showOptimistic =
    optimistic !== null &&
    !state.messages.some(
      (m) => m.role === "user" && m.content === optimistic.content
    );

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col px-5 sm:px-8">
      <div
        className="min-h-0 flex-1 overflow-y-auto pt-6 pb-10"
        onScroll={handleScroll}
        ref={scrollRef}
      >
        <Transcript
          draft={draft}
          messages={state.messages}
          optimistic={showOptimistic ? optimistic : null}
        />
        {phase === "error" ? (
          <div className="mt-6">
            <TurnError onRetry={retry} />
          </div>
        ) : null}
        {startingSynthesis ? (
          <div
            aria-live="polite"
            className="mt-6 flex flex-col gap-1.5"
            data-testid="starting-synthesis"
          >
            <span className="font-bold text-foreground text-sm">
              {t("roald")}
            </span>
            <p className="text-muted-foreground">{t("startingSynthesis")}</p>
          </div>
        ) : null}
        {synthesisStartError ? (
          <div
            className="mt-6 flex flex-col gap-3 border-2 border-foreground p-4"
            role="alert"
          >
            <p>{t("synthesisError")}</p>
            <Button
              className="self-start"
              onClick={beginSynthesis}
              type="button"
            >
              {t("retrySynthesis")}
            </Button>
          </div>
        ) : null}
      </div>
      <Composer
        disabled={phase !== "idle" || startingSynthesis}
        inputRef={inputRef}
        onChange={setInput}
        onSend={send}
        replying={phase === "replying" || startingSynthesis}
        value={input}
      />
    </div>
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
        <li className="flex flex-col gap-1.5" data-role="roald-draft">
          <span className="font-bold text-foreground text-sm">
            {t("roald")}
          </span>
          <p className="whitespace-pre-wrap text-foreground leading-relaxed">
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
      className="flex shrink-0 flex-col gap-2 border-border border-t bg-background pt-3 pb-4"
      onSubmit={(formEvent) => {
        formEvent.preventDefault();
        onSend();
      }}
    >
      <label className="sr-only" htmlFor="interview-input">
        {t("inputLabel")}
      </label>
      <Textarea
        className="max-h-40 min-h-12 resize-none"
        disabled={disabled}
        id="interview-input"
        maxLength={8000}
        onChange={(change) => onChange(change.target.value)}
        onKeyDown={onKeyDown}
        placeholder={replying ? t("waiting") : t("placeholder")}
        ref={inputRef}
        value={value}
      />
      <div className="flex items-center justify-between gap-4">
        <span className="hidden text-muted-foreground text-xs sm:inline">
          {t("hint")}
        </span>
        <span className="text-muted-foreground text-xs sm:hidden">
          {t("savedNote")}
        </span>
        <Button
          className="h-10 px-4 text-sm"
          disabled={disabled || !value.trim()}
          type="submit"
        >
          {t("send")}
        </Button>
      </div>
    </form>
  );
};
