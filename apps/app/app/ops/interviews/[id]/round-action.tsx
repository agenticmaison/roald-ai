"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";

/**
 * A button on one synthesis round with a confirm step: "Retry synthesis" on
 * a failed round, "Send proposals" on a finished one. The server records who
 * and when.
 */
export const RoundAction = ({
  children,
  conflict,
  label,
  path,
  synthesisId,
}: {
  /** What confirming does. */
  readonly children: ReactNode;
  /** Shown when the round has moved on since the page loaded. */
  readonly conflict: string;
  readonly label: string;
  readonly path: string;
  readonly synthesisId: string;
}) => {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ synthesisId }),
      });
      if (!response.ok) {
        setError(
          response.status === 409 ? conflict : "That didn't work. Try again."
        );
        return;
      }
      setConfirming(false);
      router.refresh();
    } catch {
      setError("That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (!confirming) {
    return (
      <Button
        className="self-start"
        onClick={() => {
          setError(null);
          setConfirming(true);
        }}
        type="button"
      >
        {label}
      </Button>
    );
  }
  return (
    <div
      className="flex flex-col gap-3 border-foreground border-l-2 pl-3"
      data-testid="confirm-round-action"
    >
      <p className="text-sm">{children}</p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={run} type="button">
          Confirm: {label.toLowerCase()}
        </Button>
        <Button
          disabled={busy}
          onClick={() => setConfirming(false)}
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
};
