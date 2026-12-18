"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** "Approve" (lets the user in and emails them), or "Undo approval". */
export const ApprovalAction = ({
  approved,
  userId,
}: {
  readonly approved: boolean;
  readonly userId: string;
}) => {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const send = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/ops/approval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, action: approved ? "undo" : "approve" }),
      });
      if (!response.ok) {
        setMessage(
          response.status === 409
            ? "This sign-up has changed. Reload the page."
            : "That didn't work. Try again."
        );
        return;
      }
      const result = (await response.json()) as { emailed?: boolean };
      if (result.emailed === false) {
        setMessage("Approved, but the email didn't send. Tell them yourself.");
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
        size="default"
        type="button"
        variant={approved ? "outline" : "default"}
      >
        {approved ? "Undo approval" : "Approve"}
      </Button>
      {message ? (
        <p className="text-sm" role="alert">
          {message}
        </p>
      ) : null}
    </div>
  );
};
