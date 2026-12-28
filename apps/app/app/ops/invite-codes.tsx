"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { Input } from "@repo/design-system/components/ui/input";
import { Label } from "@repo/design-system/components/ui/label";
import { Switch } from "@repo/design-system/components/ui/switch";
import { cn } from "@repo/design-system/lib/utils";
import type { AccessCode } from "@repo/ops/store";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { TEXT_LINK } from "@/components/auth-shell";
import { FormMessage } from "@/components/form-field";
import { SECTION_TITLE } from "@/components/ops/ui";
import { sendOps, TRY_AGAIN } from "@/lib/ops-fetch";
import { Cell, DashboardTable, HeadCell, NameCell } from "./table";

type Code = Omit<AccessCode, "createdAt"> & { readonly created: string };

/** The shared invite codes: make one, turn it on or off, copy it. */
export const InviteCodes = ({ codes }: { readonly codes: readonly Code[] }) => {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const turn = async (code: string, active: boolean) => {
    const status = await sendOps("/api/ops/codes", { code, active }, "PATCH");
    setProblem(status === 200 ? null : TRY_AGAIN);
    router.refresh();
  };

  return (
    <section aria-labelledby="codes-title" className="mt-9">
      <div className="flex min-h-13 items-center justify-between gap-6">
        <h2 className={SECTION_TITLE} id="codes-title">
          Invite codes
        </h2>
        <Button
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          type="button"
          variant="outline"
        >
          New code
        </Button>
      </div>
      {open ? (
        <NewCode
          onClose={() => setOpen(false)}
          onCreated={() => {
            setOpen(false);
            router.refresh();
          }}
        />
      ) : null}
      {problem ? <FormMessage tone="error">{problem}</FormMessage> : null}
      {codes.length === 0 ? (
        <p className="mt-3.5 text-muted-foreground">
          No codes yet. People need one to start an interview.
        </p>
      ) : (
        <DashboardTable columns={[464, 440, 180, 160, 100]}>
          <thead>
            <tr>
              <HeadCell>Code</HeadCell>
              <HeadCell>Used</HeadCell>
              <HeadCell>Created</HeadCell>
              <HeadCell>Status</HeadCell>
              <HeadCell>
                <span className="sr-only">Copy</span>
              </HeadCell>
            </tr>
          </thead>
          <tbody>
            {codes.map((code) => (
              <tr key={code.code}>
                <NameCell
                  className={cn(
                    "break-words font-bold text-[1.5rem] tracking-[0.01em]",
                    !code.active &&
                      "font-medium text-muted-foreground line-through decoration-2"
                  )}
                >
                  {code.code}
                </NameCell>
                <Cell>
                  {code.uses} of {code.maxUses} people
                </Cell>
                <Cell>{code.created}</Cell>
                <Cell>
                  <span className="flex min-h-11 items-center gap-3.5">
                    <Switch
                      aria-label={`${code.code} is on`}
                      checked={code.active}
                      onCheckedChange={(active) => turn(code.code, active)}
                    />
                    {code.active ? "On" : "Off"}
                  </span>
                </Cell>
                <Cell className="text-right">
                  <CopyCode code={code.code} />
                </Cell>
              </tr>
            ))}
          </tbody>
        </DashboardTable>
      )}
    </section>
  );
};

const CopyCode = ({ code }: { readonly code: string }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return (
    <button
      aria-label={`Copy ${code}`}
      className={TEXT_LINK}
      onClick={copy}
      type="button"
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
};

const NewCode = ({
  onClose,
  onCreated,
}: {
  readonly onClose: () => void;
  readonly onCreated: () => void;
}) => {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    const status = await sendOps(
      "/api/ops/codes",
      Object.fromEntries(new FormData(event.currentTarget))
    );
    setBusy(false);
    if (status === 201) {
      onCreated();
    } else if (status === 409) {
      setProblem("That code exists already.");
    } else if (status === 400) {
      setProblem("Use 4 to 40 letters and numbers, for 1 to 10,000 people.");
    } else {
      setProblem(TRY_AGAIN);
    }
  };

  return (
    <form
      className="mt-3.5 mb-8.5 grid items-end gap-5 bg-card p-6 lg:grid-cols-[30rem_18.75rem_auto_auto_1fr]"
      noValidate
      onSubmit={create}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="new-code">Code</Label>
        <Input
          autoComplete="off"
          autoFocus
          className="h-14 px-4 text-[1.25rem] uppercase"
          id="new-code"
          name="code"
          spellCheck={false}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="new-code-uses">How many people can use it</Label>
        <Input
          className="h-14 px-4 text-[1.25rem]"
          defaultValue="20"
          id="new-code-uses"
          inputMode="numeric"
          name="maxUses"
        />
      </div>
      <Button className="h-14 px-7" disabled={busy} type="submit">
        Create code
      </Button>
      <button
        className={cn(TEXT_LINK, "h-14 px-2")}
        onClick={onClose}
        type="button"
      >
        Cancel
      </button>
      {problem ? (
        <div className="lg:col-span-full">
          <FormMessage tone="error">{problem}</FormMessage>
        </div>
      ) : null}
    </form>
  );
};
