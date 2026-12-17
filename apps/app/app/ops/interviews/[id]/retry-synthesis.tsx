"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * "Retry synthesis" on a failed round, with a confirm step. The round goes
 * back in the queue and resumes from its saved steps; the server records
 * who and when.
 */
export const RetrySynthesis = ({
  round,
  synthesisId,
}: {
  readonly round: number;
  readonly synthesisId: string;
}) => {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const retry = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/ops/synthesis/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ synthesisId }),
      });
      if (!response.ok) {
        setError(
          response.status === 409
            ? "That round isn't failed any more. Reload the page."
            : "That didn't work. Try again."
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
        Retry synthesis
      </Button>
    );
  }
  return (
    <div
      className="flex flex-col gap-3 border-foreground border-l-2 pl-3"
      data-testid="confirm-retry"
    >
      <p className="text-sm">
        Retry round {round}? It goes back in the queue and resumes from its
        saved steps: finished steps aren't run (or paid for) again. The user's
        waiting page shows it working.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={retry} type="button">
          Confirm: retry synthesis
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
