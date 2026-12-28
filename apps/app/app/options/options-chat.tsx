"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { Textarea } from "@repo/design-system/components/ui/textarea";
import { ChevronDown, PanelRightClose } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

// Layout A: docked resizable right side panel on desktop (pushes main content
// left so nothing behind it is ever blocked) and a resizable bottom sheet on
// mobile. State-aware of the selected option (or "none"), with per-option
// history and open/minimized state retained by OptionsView.

export interface ChatTurn {
  content: string;
  id: string;
  role: "roald" | "user";
}

const MAX_CHARS = 4000;
const MAX_HISTORY_TURNS = 30;
const DEFAULT_DESKTOP_WIDTH = 420;
const MIN_DESKTOP_WIDTH = 320;
const MAX_DESKTOP_WIDTH = 680;
const DEFAULT_MOBILE_HEIGHT = 360;
const MIN_MOBILE_HEIGHT = 220;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const post = (path: string, body: unknown) =>
  fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const ChatPanelBody = ({
  busy,
  disabled,
  hasError,
  input,
  inputId,
  inputRef,
  isNone,
  mobile,
  onChange,
  onClose,
  onSend,
  placeholder,
  scrollRef,
  selectedName,
  showFinalRoundNotice,
  turns,
}: {
  readonly busy: boolean;
  readonly disabled: boolean;
  readonly hasError: boolean;
  readonly input: string;
  readonly inputId: string;
  readonly inputRef?: RefObject<HTMLTextAreaElement | null>;
  readonly isNone: boolean;
  readonly mobile: boolean;
  readonly onChange: (value: string) => void;
  readonly onClose: () => void;
  readonly onSend: () => void;
  readonly placeholder: string;
  readonly scrollRef: RefObject<HTMLDivElement | null>;
  readonly selectedName: string;
  readonly showFinalRoundNotice: boolean;
  readonly turns: ChatTurn[];
}) => {
  const t = useTranslations("app.options");
  const tInterview = useTranslations("app.interview");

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
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-3 border-border border-b px-4 py-3">
        <span className="truncate font-bold text-foreground text-sm">
          {isNone
            ? t("noneOption")
            : t("chattingAbout", { name: selectedName })}
        </span>
        <Button
          aria-label={t("chatMinimize")}
          className="h-7 w-7 shrink-0"
          onClick={onClose}
          size="icon"
          title={t("chatMinimize")}
          type="button"
          variant="ghost"
        >
          {mobile ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <PanelRightClose className="h-4 w-4" />
          )}
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4" ref={scrollRef}>
        {turns.length === 0 && !busy ? (
          <p className="text-muted-foreground text-sm leading-relaxed">
            {isNone ? t("noneBody") : t("chatSubtitle", { name: selectedName })}
          </p>
        ) : (
          <ol
            aria-live="polite"
            className="flex flex-col gap-4"
            data-testid="options-chat-transcript"
          >
            {turns.map((turn) => (
              <li
                className={
                  turn.role === "roald"
                    ? "flex flex-col gap-1"
                    : "flex flex-col gap-1 border-foreground/25 border-l-2 bg-muted/60 px-3.5 py-2"
                }
                data-role={turn.role}
                key={turn.id}
              >
                <span
                  className={
                    turn.role === "roald"
                      ? "font-bold text-foreground text-sm"
                      : "text-muted-foreground text-sm"
                  }
                >
                  {turn.role === "roald"
                    ? tInterview("roald")
                    : tInterview("you")}
                </span>
                <p className="whitespace-pre-wrap text-foreground text-sm leading-relaxed">
                  {turn.content}
                </p>
              </li>
            ))}
            {busy ? (
              <li className="flex flex-col gap-1" data-role="roald-draft">
                <span className="font-bold text-foreground text-sm">
                  {tInterview("roald")}
                </span>
                <p className="text-muted-foreground text-sm">
                  {t("chatThinking")}
                </p>
              </li>
            ) : null}
          </ol>
        )}
      </div>

      <form
        className="flex shrink-0 flex-col gap-2 border-border border-t bg-background p-4"
        onSubmit={(event) => {
          event.preventDefault();
          onSend();
        }}
      >
        <label className="sr-only" htmlFor={inputId}>
          {t("chatTitle")}
        </label>
        {showFinalRoundNotice ? (
          <p
            className="text-muted-foreground text-xs"
            data-testid="chat-final-round-notice"
          >
            {t("finalRoundNotice")}
          </p>
        ) : null}
        <div className="flex items-end gap-2">
          <Textarea
            className="max-h-32 min-h-11 flex-1 resize-none"
            disabled={disabled}
            id={inputId}
            maxLength={MAX_CHARS}
            onChange={(change) => onChange(change.target.value)}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            ref={inputRef}
            value={input}
          />
          <Button
            className="h-11 shrink-0 px-4 text-sm"
            disabled={disabled || !input.trim()}
            type="submit"
          >
            {t("chatSend")}
          </Button>
        </div>
        {hasError ? (
          <p className="text-sm" role="alert">
            {t("chatError")}
          </p>
        ) : null}
      </form>
    </div>
  );
};

export const OptionsChatPanel = ({
  canRegenerate,
  onAddTurn,
  onClose,
  onRegenerating,
  onRemoveTurn,
  open,
  regenerating,
  roundsLeft,
  selectedId,
  selectedName,
  turns,
}: {
  readonly canRegenerate: boolean;
  readonly onAddTurn: (key: string, turn: ChatTurn) => void;
  readonly onClose: () => void;
  readonly onRegenerating: (info: {
    synthesisId: string;
    targetOptionId: string;
  }) => void;
  readonly onRemoveTurn: (key: string, turnId: string) => void;
  readonly open: boolean;
  readonly regenerating: boolean;
  readonly roundsLeft: number;
  readonly selectedId: string;
  readonly selectedName: string;
  readonly turns: ChatTurn[];
}) => {
  const t = useTranslations("app.options");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [desktopWidth, setDesktopWidth] = useState(DEFAULT_DESKTOP_WIDTH);
  const [mobileHeight, setMobileHeight] = useState(DEFAULT_MOBILE_HEIGHT);
  const desktopScrollRef = useRef<HTMLDivElement>(null);
  const mobileScrollRef = useRef<HTMLDivElement>(null);
  const desktopInputRef = useRef<HTMLTextAreaElement>(null);

  const input = drafts[selectedId] ?? "";
  const busy = busyKey === selectedId;
  const hasError = errorKey === selectedId;
  const isNone = selectedId === "none";

  const setInput = useCallback(
    (value: string) => {
      setDrafts((current) => ({ ...current, [selectedId]: value }));
    },
    [selectedId]
  );

  useEffect(() => {
    if (open && !busy && !regenerating) {
      desktopInputRef.current?.focus();
    }
  }, [open, busy, regenerating]);

  const turnCount = turns.length;
  useEffect(() => {
    if (turnCount > 0 || busy) {
      if (desktopScrollRef.current) {
        desktopScrollRef.current.scrollTop =
          desktopScrollRef.current.scrollHeight;
      }
      if (mobileScrollRef.current) {
        mobileScrollRef.current.scrollTop =
          mobileScrollRef.current.scrollHeight;
      }
    }
  }, [turnCount, busy]);

  const startDesktopResize = (event: PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = desktopWidth;
    const maxWidth = Math.min(
      MAX_DESKTOP_WIDTH,
      Math.max(MIN_DESKTOP_WIDTH, window.innerWidth - 460)
    );
    const onMove = (moveEvent: globalThis.PointerEvent) => {
      const next = startWidth + (startX - moveEvent.clientX);
      setDesktopWidth(clamp(next, MIN_DESKTOP_WIDTH, maxWidth));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startMobileResize = (event: PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = mobileHeight;
    const maxHeight = Math.round(window.innerHeight * 0.8);
    const onMove = (moveEvent: globalThis.PointerEvent) => {
      const next = startHeight + (startY - moveEvent.clientY);
      setMobileHeight(clamp(next, MIN_MOBILE_HEIGHT, maxHeight));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const send = useCallback(async () => {
    const content = input.trim();
    if (!content || busyKey !== null || regenerating) {
      return;
    }
    const targetKey = selectedId;
    const userTurn: ChatTurn = {
      id: crypto.randomUUID(),
      role: "user",
      content,
    };
    const history = turns
      .slice(-MAX_HISTORY_TURNS)
      .map(({ role, content: text }) => ({
        role,
        content: text.slice(0, MAX_CHARS),
      }));
    onAddTurn(targetKey, userTurn);
    setDrafts((current) => ({ ...current, [targetKey]: "" }));
    setBusyKey(targetKey);
    setErrorKey(null);
    try {
      const response = await post("/api/options/chat", {
        selectedOptionId: targetKey,
        message: content,
        history,
      });
      if (response.ok) {
        const body = (await response.json()) as {
          regenerating?: boolean;
          reply: string;
          synthesisId?: string | null;
        };
        onAddTurn(targetKey, {
          id: crypto.randomUUID(),
          role: "roald",
          content: body.reply,
        });
        setBusyKey(null);
        if (body.regenerating && body.synthesisId) {
          onRegenerating({
            synthesisId: body.synthesisId,
            targetOptionId: targetKey,
          });
        }
        return;
      }
    } catch {
      // Restored below.
    }
    onRemoveTurn(targetKey, userTurn.id);
    setDrafts((current) => ({ ...current, [targetKey]: content }));
    setBusyKey(null);
    setErrorKey(targetKey);
  }, [
    busyKey,
    input,
    onAddTurn,
    onRegenerating,
    onRemoveTurn,
    regenerating,
    selectedId,
    turns,
  ]);

  if (!open) {
    return null;
  }

  let placeholder = t("chatPlaceholder", { name: selectedName });
  if (regenerating) {
    placeholder = t("regenerating");
  } else if (isNone) {
    placeholder = t("chatNonePlaceholder");
  }

  const disabled = busyKey !== null || regenerating;
  const showFinalRoundNotice =
    canRegenerate && !regenerating && roundsLeft === 1;

  return (
    <>
      <aside
        aria-label={t("chatTitle")}
        className="sticky top-(--navbar-height) hidden h-[calc(100dvh-var(--navbar-height))] shrink-0 border-border border-l bg-background md:flex"
        data-testid="options-chat"
        style={{ width: desktopWidth }}
      >
        <button
          aria-label={t("chatResize")}
          className="group relative flex w-2 shrink-0 cursor-col-resize items-center justify-center bg-transparent transition-colors hover:bg-accent/25 active:bg-accent/40"
          onKeyDown={(keyEvent) => {
            if (keyEvent.key === "ArrowLeft") {
              setDesktopWidth((w) =>
                clamp(w + 24, MIN_DESKTOP_WIDTH, MAX_DESKTOP_WIDTH)
              );
            } else if (keyEvent.key === "ArrowRight") {
              setDesktopWidth((w) =>
                clamp(w - 24, MIN_DESKTOP_WIDTH, MAX_DESKTOP_WIDTH)
              );
            }
          }}
          onPointerDown={startDesktopResize}
          title={t("chatResize")}
          type="button"
        >
          <span className="h-10 w-0.5 rounded-full bg-border transition-colors group-hover:bg-accent" />
        </button>
        <ChatPanelBody
          busy={busy}
          disabled={disabled}
          hasError={hasError}
          input={input}
          inputId="options-chat-input"
          inputRef={desktopInputRef}
          isNone={isNone}
          mobile={false}
          onChange={setInput}
          onClose={onClose}
          onSend={send}
          placeholder={placeholder}
          scrollRef={desktopScrollRef}
          selectedName={selectedName}
          showFinalRoundNotice={showFinalRoundNotice}
          turns={turns}
        />
      </aside>

      <aside
        aria-label={t("chatTitle")}
        className="fixed inset-x-0 bottom-0 z-40 flex flex-col border-foreground border-t-2 bg-background md:hidden"
        data-testid="options-chat-mobile"
        style={{ height: mobileHeight }}
      >
        <button
          aria-label={t("chatResize")}
          className="flex h-4 w-full shrink-0 cursor-row-resize items-center justify-center bg-transparent"
          onPointerDown={startMobileResize}
          title={t("chatResize")}
          type="button"
        >
          <span className="h-1 w-10 rounded-full bg-border" />
        </button>
        <ChatPanelBody
          busy={busy}
          disabled={disabled}
          hasError={hasError}
          input={input}
          inputId="options-chat-input-mobile"
          isNone={isNone}
          mobile
          onChange={setInput}
          onClose={onClose}
          onSend={send}
          placeholder={placeholder}
          scrollRef={mobileScrollRef}
          selectedName={selectedName}
          showFinalRoundNotice={showFinalRoundNotice}
          turns={turns}
        />
      </aside>
    </>
  );
};
