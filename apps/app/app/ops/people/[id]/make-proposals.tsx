"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { useRouter } from "next/navigation";
import { type DragEvent, type ReactNode, useRef, useState } from "react";
import { TEXT_LINK } from "@/components/auth-shell";
import { FormMessage } from "@/components/form-field";
import { callOps, TRY_AGAIN } from "@/lib/ops-fetch";

/** No answer from Claude or Codex is this big, so it is the wrong file. */
const MAX_BYTES = 1_000_000;

const problemOf = (status: number, data: unknown): string => {
  if (status === 422) {
    return (data as { message: string }).message;
  }
  return status === 409
    ? "These proposals have already been sent. Reload the page."
    : TRY_AGAIN;
};

const Step = ({
  action,
  children,
  number,
  text,
  title,
}: {
  readonly action?: ReactNode;
  readonly children?: ReactNode;
  readonly number: number;
  readonly text: string;
  readonly title: string;
}) => (
  <li className="grid grid-cols-[2rem_1fr] items-start border-border border-b pt-6.5 pb-7 sm:grid-cols-[3.25rem_1fr_auto]">
    <b aria-hidden="true" className="text-lg">
      {number}
    </b>
    <div>
      <h3 className="font-[650] text-lg tracking-[-0.015em]">{title}</h3>
      <p className="mt-1.25 max-w-140 text-pretty text-muted-foreground">
        {text}
      </p>
    </div>
    {action}
    {children}
  </li>
);

/** Download the file, work on it in Claude or Codex, upload the result. */
export const MakeProposals = ({
  interviewId,
  personId,
  replaces,
}: {
  readonly interviewId: string;
  readonly personId: string;
  /** There is a draft already, which the next upload replaces. */
  readonly replaces: boolean;
}) => {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const upload = async (file: File | undefined) => {
    if (!file || busy) {
      return;
    }
    setProblem(null);
    setCopied(false);
    if (file.size > MAX_BYTES) {
      setProblem(
        "We couldn’t use that file. It is much bigger than three proposals can be. Check that it is the one from Claude or Codex."
      );
      return;
    }
    setBusy(true);
    const { data, status } = await callOps("/api/ops/proposals", {
      interviewId,
      file: await file.text(),
    });
    if (status === 201) {
      router.push(`/ops/people/${personId}/proposals`);
      return;
    }
    setBusy(false);
    setProblem(problemOf(status, data));
  };

  const drag = (inside: boolean) => (event: DragEvent) => {
    event.preventDefault();
    setOver(inside);
  };

  return (
    <ol>
      <Step
        action={
          <Button asChild className="min-w-44 max-sm:col-start-2 max-sm:mt-4">
            <a download href={`/api/ops/people/${personId}/brief`}>
              Download
            </a>
          </Button>
        }
        number={1}
        text="It has the interview, our notes on their website, your pricing rules, the icon names and the format to answer in."
        title="Download the file"
      />
      <Step
        number={2}
        text="Ask for changes there until you’re happy with all three."
        title="Work on it in Claude or Codex"
      />
      <Step
        number={3}
        text={`You can still edit everything before you send it.${replaces ? " It replaces the draft you have now." : ""}`}
        title="Upload the result"
      >
        <div className="col-start-2 -col-end-1 mt-4.5 flex flex-col items-start gap-1 empty:hidden">
          {problem ? (
            <>
              <div className="max-w-190">
                <FormMessage tone="error">{problem}</FormMessage>
              </div>
              <button
                className={TEXT_LINK}
                onClick={async () => {
                  await navigator.clipboard.writeText(problem);
                  setCopied(true);
                }}
                type="button"
              >
                {copied ? "Copied" : "Copy this message"}
              </button>
            </>
          ) : null}
        </div>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: dropping a file is an extra to the button inside */}
        {/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: as above */}
        <div
          className={`col-start-2 -col-end-1 mt-5 flex h-37 items-center justify-center gap-6.5 border-2 border-[#b8895a] border-dashed text-[1.25rem] ${over ? "bg-card" : ""}`}
          onDragLeave={drag(false)}
          onDragOver={drag(true)}
          onDrop={(event) => {
            drag(false)(event);
            upload(event.dataTransfer.files[0]);
          }}
        >
          <span className="max-sm:hidden">Drop the file here, or</span>
          <Button
            disabled={busy}
            onClick={() => input.current?.click()}
            type="button"
            variant="outline"
          >
            {busy ? "Checking the file" : "Choose a file"}
          </Button>
          <input
            accept=".json,.md,.txt,application/json"
            aria-label="The file from Claude or Codex"
            className="hidden"
            onChange={(event) => {
              upload(event.target.files?.[0]);
              // So that choosing the same file again counts.
              event.target.value = "";
            }}
            ref={input}
            type="file"
          />
        </div>
      </Step>
    </ol>
  );
};
