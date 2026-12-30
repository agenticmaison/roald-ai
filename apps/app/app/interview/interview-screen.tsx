"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { cn } from "@repo/design-system/lib/utils";
import type { Coverage } from "@repo/interview/record";
import type { InterviewState } from "@repo/interview/routes";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { AnswersDialog } from "@/components/answers-dialog";
import { PAGE_WIDTH } from "@/components/page";
import { ProgressRing } from "@/components/progress-ring";
import { type GivenAnswer, givenAnswers } from "@/lib/answers";
import { ReviewStory } from "./review-story";

// The interview: one question at a time, with one box for the answer. The next
// question shows when it is whole and stored, so what is shown is always what
// is saved. Once all five topics are covered and saved, the interview ends by
// itself: the review page grows out of the ring, then becomes the page.

const HEARTBEAT_MS = 15_000;
const IDLE_AFTER_MS = 60_000;
const POLL_MS = 1500;
// The record update took up to 33 s with the real model.
const RECORD_POLLS = 30;

/**
 * `unsent`: the answer never arrived and is back in the box.
 * `noReply`: it is saved, but the next question wasn't written.
 */
type Phase = "idle" | "replying" | "unsent" | "noReply";

/** How far the end of the interview has come. */
type Ending = "no" | "saving" | "failed" | "leaving";

/** What went wrong, if anything, and what the button does about it. */
const situation = (phase: Phase, ending: Ending) => {
  if (ending === "failed") {
    return { problem: "notFinished", sendLabel: "retry" } as const;
  }
  if (phase === "noReply") {
    return { problem: "noReply", sendLabel: "retry" } as const;
  }
  if (phase === "unsent") {
    return { problem: "unsent", sendLabel: "sendAgain" } as const;
  }
  return { problem: null, sendLabel: "send" } as const;
};

interface Pending {
  clientMessageId: string;
  content: string;
}

interface TurnBody {
  clientMessageId?: string;
  content?: string;
  recap?: boolean;
}

interface InterviewScreenProperties {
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

/** Where the visible ring's centre is, as the point the review grows from. */
const ringCentre = (root: HTMLElement | null) => {
  for (const ring of root?.querySelectorAll('[data-slot="progress-ring"]') ??
    []) {
    const box = ring.getBoundingClientRect();
    if (box.width > 0) {
      return {
        "--x": `${box.x + box.width / 2}px`,
        "--y": `calc(${box.y + box.height / 2}px - var(--navbar-height))`,
      };
    }
  }
  return {};
};

/** What is written when the page opens: the opening, a missing reply, a recap, or nothing. */
const dueTurn = (state: InterviewState, recapDue: boolean): TurnBody | null => {
  const last = state.messages.at(-1);
  if (!last || last.role === "user") {
    return {};
  }
  return recapDue ? { recap: true } : null;
};

type TurnOutcome = "written" | "busy" | "refused" | "failed";

/** Posts a turn and waits until the next question is written. */
const sendTurn = async (
  interviewId: string,
  body: TurnBody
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
    if (!response.ok) {
      return "failed";
    }
    // The words stream in; the stored question is fetched when they end.
    await response.text();
    return "written";
  } catch {
    return "failed";
  }
};

export const InterviewScreen = ({
  initial,
  recapDue,
}: InterviewScreenProperties) => {
  const t = useTranslations("app.interview");
  const router = useRouter();
  const interviewId = initial.id;

  const [state, setState] = useState<InterviewState>(initial);
  const [ending, setEnding] = useState<Ending>("no");
  const [input, setInput] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  // A question that arrives while they wait slides in.
  const [moving, setMoving] = useState(false);

  const [hasKeyboard, setHasKeyboard] = useState(false);

  const pending = useRef<Pending | null>(null);
  const lastInteraction = useRef(Date.now());
  const started = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const finish = useCallback(async () => {
    setEnding("saving");
    try {
      const response = await post("/api/interview/complete", { interviewId });
      if (response.ok) {
        setEnding("leaving");
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          router.push("/interview/done");
        }
        return;
      }
    } catch {
      // Shown below.
    }
    setEnding("failed");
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
      setMoving(true);
      const outcome = await sendTurn(interviewId, body);
      if (outcome === "busy") {
        await awaitOtherReply();
      }

      // What is stored decides what happened: a question the server finished
      // after the connection dropped is shown, not written again.
      let next = await refresh();
      if (next?.replying) {
        next = await awaitOtherReply();
      }
      const sent = pending.current;
      const lost =
        sent !== null &&
        !next?.messages.some((m) => m.clientMessageId === sent.clientMessageId);
      if (lost) {
        // Give the text back. It keeps its id until it is known to be saved,
        // so sending it again can't store it twice.
        setInput((current) => current || sent.content);
      } else {
        pending.current = null;
      }
      const answered = next?.messages.at(-1)?.role === "interviewer";
      if (answered && !lost) {
        setPhase("idle");
        if (outcome !== "failed") {
          awaitRecord();
        }
        return;
      }
      // Nothing new can be sent while an earlier answer waits for its question.
      setPhase(lost && (answered || !next) ? "unsent" : "noReply");
    },
    [awaitOtherReply, awaitRecord, interviewId, refresh]
  );

  const send = useCallback(() => {
    // Keeps the keyboard and the cursor where they are after a click on Send.
    inputRef.current?.focus();
    if (phase === "noReply") {
      requestTurn({});
      return;
    }
    const content = input.trim();
    if (!content || phase === "replying" || ending !== "no") {
      return;
    }
    if (pending.current?.content !== content) {
      pending.current = { content, clientMessageId: crypto.randomUUID() };
    }
    setInput("");
    requestTurn(pending.current);
  }, [ending, input, phase, requestTurn]);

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
      // The interviewer's opening may be there before they first come in.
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

  // Ends by itself once all five topics are covered and saved.
  useEffect(() => {
    if (
      state.ready &&
      state.status === "in_progress" &&
      phase === "idle" &&
      ending === "no"
    ) {
      finish();
    }
  }, [ending, finish, phase, state.ready, state.status]);

  // Ready to type, but not on a touch screen, where it brings up the keyboard.
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) {
      setHasKeyboard(true);
      inputRef.current?.focus();
    }
  }, []);

  const question = state.messages
    .filter((m) => m.role === "interviewer")
    .at(-1);
  const questionId = question?.id;
  useEffect(() => {
    if (questionId) {
      window.scrollTo({ top: 0 });
    }
  }, [questionId]);

  const reading = state.status === "reading_website";
  const waiting = reading || phase === "replying";
  const ended = ending !== "no";
  const answers = givenAnswers(state.messages);
  const topics = Object.keys(state.coverage) as (keyof Coverage)[];
  const open = topics.findIndex((topic) => !state.coverage[topic]);
  const topic = open < 0 ? topics.length - 1 : open;

  let heading = question?.content ?? t("writing");
  if (reading) {
    heading = t("reading");
  } else if (ended) {
    heading = t("last");
  }

  const { problem, sendLabel } = situation(phase, ending);
  let placeholder: "placeholder" | "placeholderWide" | "writing" = hasKeyboard
    ? "placeholderWide"
    : "placeholder";
  if (phase === "replying") {
    placeholder = "writing";
  }

  const ring = {
    label: t("topics", { covered: state.covered, total: state.total }),
    lit: ended ? 100 : (state.covered / state.total) * 100,
    turning: waiting || ending === "saving",
  };

  return (
    <div
      className={cn(
        PAGE_WIDTH,
        "flex min-h-[calc(100dvh-var(--navbar-height))] flex-col pb-4 lg:h-[calc(100dvh-var(--navbar-height))] lg:min-h-0 lg:pt-10.5 lg:pb-12"
      )}
      ref={root}
    >
      <p className="mt-5 flex items-center gap-3 font-bold lg:hidden">
        <ProgressRing {...ring} className="size-7.5" small />
        {t("topic", {
          name: t(`topicNames.${topics[topic] ?? "mandate"}`),
          number: topic + 1,
          total: state.total,
        })}
      </p>
      <div aria-live="polite" className="shrink-0">
        <h1
          className={cn(
            "mt-3.5 max-w-310 whitespace-pre-wrap text-pretty font-[450] text-[1.375rem]/[1.34] tracking-[-0.015em] transition-opacity duration-300 lg:mt-0 lg:mb-7 lg:text-[2.25rem]/[1.3] lg:tracking-[-0.02em]",
            phase === "replying" && question && "opacity-30",
            moving &&
              "motion-safe:slide-in-from-bottom-4 motion-safe:fade-in-0 motion-safe:animate-in motion-safe:duration-600"
          )}
          data-testid="question"
          key={ended ? "last" : questionId}
        >
          {heading}
        </h1>
      </div>
      <div className="flex min-h-45 flex-1 justify-between gap-16 max-lg:mt-5.5 lg:mt-auto lg:min-h-55 lg:flex-initial lg:basis-104">
        <AnswerBox
          answers={answers}
          busy={waiting || ending === "saving" || ending === "leaving"}
          inputRef={inputRef}
          onChange={(value) => {
            setInput(value);
            if (phase === "unsent") {
              setPhase("idle");
            }
          }}
          onSend={ending === "failed" ? finish : send}
          placeholder={ended ? "" : t(placeholder)}
          problem={problem ? t(problem) : null}
          sendLabel={t(sendLabel)}
          value={input}
        />
        <ProgressRing
          {...ring}
          className="hidden size-56 max-h-full self-center lg:block xl:size-74"
        />
      </div>
      {answers.length > 0 ? (
        <AnswersDialog
          answers={answers}
          className="mt-2 self-start lg:hidden"
          label={t("seeAnswers")}
        />
      ) : null}
      {ending === "leaving" ? (
        <div
          className="swap-mode fixed inset-x-0 top-(--navbar-height) bottom-0 z-20 overflow-hidden motion-safe:animate-grow-circle"
          onAnimationEnd={() => router.push("/interview/done")}
          style={ringCentre(root.current) as CSSProperties}
        >
          <ReviewStory answers={answers} />
        </div>
      ) : null}
    </div>
  );
};

const AnswerBox = ({
  answers,
  busy,
  inputRef,
  onChange,
  onSend,
  placeholder,
  problem,
  sendLabel,
  value,
}: {
  readonly answers: readonly GivenAnswer[];
  readonly busy: boolean;
  readonly inputRef: RefObject<HTMLTextAreaElement | null>;
  readonly onChange: (value: string) => void;
  readonly onSend: () => void;
  readonly placeholder: string;
  readonly problem: string | null;
  readonly sendLabel: string;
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
      if (!busy) {
        onSend();
      }
    }
  };
  return (
    <form
      className="relative flex min-h-45 w-full max-w-246 flex-col border-2 border-input before:absolute before:-inset-y-0.5 before:-left-0.5 before:w-[7px] before:origin-bottom before:scale-y-0 before:bg-input before:transition-transform before:duration-300 has-[textarea:focus]:before:scale-y-100 lg:before:w-2.5"
      onSubmit={(formEvent) => {
        formEvent.preventDefault();
        onSend();
      }}
    >
      <label className="sr-only" htmlFor="interview-input">
        {t("inputLabel")}
      </label>
      {/* Read-only while waiting, not disabled, so it keeps the cursor. */}
      <textarea
        aria-describedby={problem ? "interview-problem" : undefined}
        className="min-h-0 w-full flex-1 resize-none bg-transparent px-4.5 pt-4 text-[1.125rem]/[1.45] caret-input outline-none placeholder:text-placeholder lg:px-7.5 lg:pt-6 lg:text-lg/normal"
        enterKeyHint="send"
        id="interview-input"
        maxLength={8000}
        onChange={(change) => onChange(change.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        readOnly={busy}
        ref={inputRef}
        value={value}
      />
      <div className="flex flex-col gap-3.5 p-3.5 lg:flex-row lg:items-center lg:gap-7 lg:py-5.5 lg:pr-5.5 lg:pl-7.5">
        {problem ? (
          <p
            className="text-destructive max-lg:px-1"
            data-testid="problem"
            id="interview-problem"
            role="alert"
          >
            {problem}
          </p>
        ) : null}
        {problem || answers.length === 0 ? null : (
          <AnswersDialog
            answers={answers}
            className="max-lg:hidden"
            label={t("seeAnswers")}
          />
        )}
        <Button
          className="lg:ml-auto lg:min-w-44"
          disabled={busy}
          size="lg"
          type="submit"
        >
          {sendLabel}
        </Button>
      </div>
    </form>
  );
};
