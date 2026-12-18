"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** Emails a fresh link. */
export const ResendInvite = ({ userId }: { readonly userId: string }) => {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const send = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/ops/invites/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      if (response.ok) {
        const { emailed } = (await response.json()) as { emailed: boolean };
        setMessage(emailed ? "Sent." : "The email didn't send. Try again.");
      } else {
        setMessage(
          response.status === 409
            ? "They have already accepted."
            : "That didn't work. Try again."
        );
      }
      router.refresh();
    } catch {
      setMessage("That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <Button
        className="self-start"
        disabled={busy}
        onClick={send}
        type="button"
        variant="outline"
      >
        Send again
      </Button>
      <p aria-live="polite" className="text-sm">
        {message}
      </p>
    </div>
  );
};
