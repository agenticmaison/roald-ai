import { type Shown, shownSchema } from "@repo/proposals/content";
import { useCallback, useEffect, useRef, useState } from "react";
import { callOps } from "@/lib/ops-fetch";

const PAUSE_MS = 700;

/**
 * - `unfinished`: a box is empty or too long, so it can't be saved yet.
 * - `failed`: the last save didn't arrive. The next one tries again.
 * - `changed`: the draft was changed or sent somewhere else. Edits here can't
 *   be saved any more.
 */
export type SaveState =
  | "changed"
  | "failed"
  | "saved"
  | "saving"
  | "unedited"
  | "unfinished";

/** Which boxes can't be saved, as "0.name". */
const boxesIn = (draft: Shown): Set<string> => {
  const read = shownSchema.safeParse(draft);
  return new Set(
    read.success
      ? []
      : read.error.issues.map(({ path }) => path.slice(1).join("."))
  );
};

/**
 * The draft Sean is editing. It saves itself a moment after he stops typing,
 * one save at a time, and only over the version he has.
 */
export const useDraft = (
  interviewId: string,
  first: { shown: Shown; version: number }
) => {
  const [draft, setDraft] = useState(first.shown);
  const [state, setState] = useState<SaveState>("unedited");
  // What the next save sends, and the version it replaces.
  const latest = useRef(first.shown);
  const version = useRef(first.version);
  const saved = useRef(first.shown);
  const running = useRef<Promise<boolean> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const run = useCallback(async (): Promise<boolean> => {
    while (saved.current !== latest.current) {
      const shown = latest.current;
      if (boxesIn(shown).size > 0) {
        setState("unfinished");
        return false;
      }
      setState("saving");
      // biome-ignore lint/performance/noAwaitInLoops: one save at a time, in order.
      const { data, status } = await callOps(
        "/api/ops/proposals",
        { interviewId, shown, version: version.current },
        "PATCH"
      );
      if (status !== 200) {
        setState(status === 409 ? "changed" : "failed");
        return false;
      }
      version.current = (data as { version: number }).version;
      saved.current = shown;
      setState("saved");
    }
    return true;
  }, [interviewId]);

  /** Saves now what isn't saved yet. False when it couldn't. */
  const save = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    running.current ??= run().finally(() => {
      running.current = null;
    });
    return running.current;
  }, [run]);

  const edit = (change: (draft: Shown) => Shown) => {
    latest.current = change(latest.current);
    setDraft(latest.current);
    if (state === "changed") {
      return;
    }
    setState(boxesIn(latest.current).size > 0 ? "unfinished" : "saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(save, PAUSE_MS);
  };

  // Closing the page before a save has arrived would lose it.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (saved.current !== latest.current) {
        event.preventDefault();
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  return {
    draft,
    edit,
    save,
    state,
    unusable: boxesIn(draft),
    version: () => version.current,
  };
};
