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
import { Table, Td, Th } from "@/components/ops/ui";

type Code = Omit<AccessCode, "createdAt"> & { readonly created: string };

const TRY_AGAIN = "That didn't work. Try again.";

const send = async (method: "PATCH" | "POST", body: unknown) => {
  try {
    const response = await fetch("/api/ops/codes", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return response.status;
  } catch {
    return 0;
  }
};

/** The shared invite codes: make one, turn it on or off, copy it. */
export const InviteCodes = ({ codes }: { readonly codes: readonly Code[] }) => {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const turn = async (code: string, active: boolean) => {
    const status = await send("PATCH", { code, active });
    setProblem(status === 200 ? null : TRY_AGAIN);
    router.refresh();
  };

  return (
    <section aria-labelledby="codes-title" className="flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-6">
        <h2 className="font-semibold text-xl" id="codes-title">
          Invite codes
        </h2>
        <button
          aria-expanded={open}
          className={TEXT_LINK}
          onClick={() => setOpen(!open)}
          type="button"
        >
          New code
        </button>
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
        <p className="text-muted-foreground">
          No codes yet. People need one to start an interview.
        </p>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th scope="col">Code</Th>
              <Th scope="col">Used</Th>
              <Th scope="col">Created</Th>
              <Th scope="col">Status</Th>
              <Th scope="col">
                <span className="sr-only">Copy</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {codes.map((code) => (
              <tr key={code.code}>
                <Td
                  className={cn(
                    "whitespace-nowrap align-middle font-bold text-lg",
                    !code.active &&
                      "font-medium text-muted-foreground line-through"
                  )}
                >
                  {code.code}
                </Td>
                <Td className="whitespace-nowrap align-middle">
                  {code.uses} of {code.maxUses} people
                </Td>
                <Td className="whitespace-nowrap align-middle">
                  {code.created}
                </Td>
                <Td className="align-middle">
                  <span className="flex min-h-11 items-center gap-3">
                    <Switch
                      aria-label={`${code.code} is on`}
                      checked={code.active}
                      onCheckedChange={(active) => turn(code.code, active)}
                    />
                    {code.active ? "On" : "Off"}
                  </span>
                </Td>
                <Td className="text-right align-middle">
                  <CopyCode code={code.code} />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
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
    const status = await send(
      "POST",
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
      className="flex flex-col gap-5 bg-card p-6 lg:flex-row lg:items-end"
      noValidate
      onSubmit={create}
    >
      <div className="flex flex-1 flex-col gap-2">
        <Label htmlFor="new-code">Code</Label>
        <Input
          autoComplete="off"
          autoFocus
          className="uppercase"
          id="new-code"
          name="code"
          spellCheck={false}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="new-code-uses">How many people can use it</Label>
        <Input
          defaultValue="20"
          id="new-code-uses"
          inputMode="numeric"
          name="maxUses"
        />
      </div>
      <Button disabled={busy} size="lg" type="submit">
        Create code
      </Button>
      <button className={TEXT_LINK} onClick={onClose} type="button">
        Cancel
      </button>
      {problem ? <FormMessage tone="error">{problem}</FormMessage> : null}
    </form>
  );
};
