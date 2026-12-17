"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Action = "mark_invoiced" | "undo_invoiced" | "mark_paid" | "undo_paid";

const CONFIRM: Record<
  Action,
  { button: string; ask: string; destructive: boolean }
> = {
  mark_invoiced: {
    button: "Mark invoiced",
    ask: "Mark the deposit invoice as sent? The user can no longer change their choice.",
    destructive: false,
  },
  mark_paid: {
    button: "Mark deposit paid",
    ask: "Mark the HK$3,000 deposit as paid? It counts towards the gate.",
    destructive: false,
  },
  undo_invoiced: {
    button: "Undo invoiced",
    ask: "Undo the invoice mark? The user can change their choice again.",
    destructive: true,
  },
  undo_paid: {
    button: "Undo paid",
    ask: "Undo the paid mark? It stops counting towards the gate.",
    destructive: true,
  },
};

const availableActions = (invoiced: boolean, paid: boolean): Action[] => {
  if (paid) {
    return ["undo_paid"];
  }
  return invoiced ? ["mark_paid", "undo_invoiced"] : ["mark_invoiced"];
};

/**
 * Sean's marks on a choice, each with a confirm step. Undo is an ink
 * outline (the destructive style); the server records who and when.
 */
export const ChoiceActions = ({
  interviewId,
  invoiced,
  paid,
}: {
  readonly interviewId: string;
  readonly invoiced: boolean;
  readonly paid: boolean;
}) => {
  const router = useRouter();
  const [pending, setPending] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const available = availableActions(invoiced, paid);

  const run = async (action: Action) => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/ops/choice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interviewId, action }),
      });
      if (!response.ok) {
        setError(
          response.status === 409
            ? "That changed in the meantime. Reload the page."
            : "That didn't work. Try again."
        );
        return;
      }
      setPending(null);
      router.refresh();
    } catch {
      setError("That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (pending) {
    const confirm = CONFIRM[pending];
    return (
      <div
        className="flex flex-col gap-3 border-foreground border-l-2 pl-3"
        data-testid="confirm"
      >
        <p className="text-sm">{confirm.ask}</p>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={busy}
            onClick={() => run(pending)}
            type="button"
            variant={confirm.destructive ? "destructive" : "default"}
          >
            Confirm: {confirm.button.toLowerCase()}
          </Button>
          <Button
            disabled={busy}
            onClick={() => setPending(null)}
            type="button"
            variant="ghost"
          >
            Cancel
          </Button>
        </div>
        {error ? (
          <p className="text-sm" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      {available.map((action) => (
        <Button
          key={action}
          onClick={() => {
            setError(null);
            setPending(action);
          }}
          type="button"
          variant={CONFIRM[action].destructive ? "destructive" : "default"}
        >
          {CONFIRM[action].button}
        </Button>
      ))}
    </div>
  );
};
