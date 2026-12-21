"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const POLL_MS = 3000;
const FAILED = "That didn't work. Try again.";

export const post = (path: string, body: unknown) =>
  fetch(`/api/ops/invites/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

/** Emails the invitation; the answer is the message to show. */
export const sendInvite = async (userId: string): Promise<string> => {
  const response = await post("send", { userId });
  if (response.ok) {
    const { emailed } = (await response.json()) as { emailed: boolean };
    return emailed ? "Sent." : "The email didn't send. Try again.";
  }
  return response.status === 409 ? "They have already accepted." : FAILED;
};

/** Runs one action at a time, shows its message, then reloads the page's data. */
export const useAction = () => {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const run = async (action: () => Promise<string | null>) => {
    setBusy(true);
    setMessage(null);
    try {
      setMessage(await action());
      router.refresh();
    } catch {
      setMessage(FAILED);
    } finally {
      setBusy(false);
    }
  };
  return { busy, message, run };
};

const prepareAgain = async (userId: string): Promise<string | null> =>
  (await post("prepare", { userId })).ok ? null : FAILED;

/** After a failed preparation. One busy state, so only one of them runs. */
export const FailedActions = ({
  accepted,
  sent,
  userId,
}: {
  readonly accepted: boolean;
  readonly sent: boolean;
  readonly userId: string;
}) => {
  const { busy, message, run } = useAction();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        disabled={busy}
        onClick={() => run(() => prepareAgain(userId))}
        type="button"
      >
        Prepare again
      </Button>
      {accepted ? null : (
        <Button
          disabled={busy}
          onClick={() => run(() => sendInvite(userId))}
          type="button"
          variant="outline"
        >
          {sent ? "Send again" : "Send invite"}
        </Button>
      )}
      <p aria-live="polite" className="text-sm">
        {message}
      </p>
    </div>
  );
};

/** Actions for a prepared, unstarted invite: send/resend and prepare again. */
export const SendActions = ({
  accepted,
  expired,
  sent,
  userId,
}: {
  readonly accepted: boolean;
  readonly expired: boolean;
  readonly sent: boolean;
  readonly userId: string;
}) => {
  const { busy, message, run } = useAction();
  return (
    <div className="flex flex-wrap items-center gap-3">
      {accepted ? null : (
        <Button
          disabled={busy}
          onClick={() => run(() => sendInvite(userId))}
          type="button"
          variant={sent && !expired ? "outline" : "default"}
        >
          {sent ? "Resend invite" : "Send invite"}
        </Button>
      )}
      <Button
        disabled={busy}
        onClick={() => run(() => prepareAgain(userId))}
        type="button"
        variant="outline"
      >
        Prepare again
      </Button>
      <p aria-live="polite" className="text-sm">
        {message}
      </p>
    </div>
  );
};

/** Looks for the result every few seconds while Roald prepares. */
export const Waiting = ({
  sent,
  stuck,
  userId,
}: {
  readonly sent: boolean;
  readonly stuck: boolean;
  readonly userId: string;
}) => {
  const router = useRouter();
  const { busy, message, run } = useAction();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [router]);
  let statusText =
    "Roald is reading the website, preparing the interview, and will email the invite once ready. You can leave this page.";
  if (stuck) {
    statusText = "This is taking too long. Something went wrong.";
  } else if (sent) {
    statusText =
      "Roald is reading the website and refreshing the interview preparation. You can leave this page.";
  }
  return (
    <div className="flex flex-col items-start gap-4">
      <p aria-live="polite">{statusText}</p>
      {stuck ? (
        <Button
          disabled={busy}
          onClick={() => run(() => prepareAgain(userId))}
          type="button"
        >
          Prepare again
        </Button>
      ) : null}
      <p className="text-sm">{message}</p>
    </div>
  );
};
