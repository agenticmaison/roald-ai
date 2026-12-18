"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { useState } from "react";

/** Copies every invite request's email, one per line. */
export const CopyEmails = ({ emails }: { readonly emails: string[] }) => {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(emails.join("\n"));
      setState("copied");
    } catch {
      setState("failed");
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button disabled={emails.length === 0} onClick={copy} type="button">
        Copy all {emails.length} emails
      </Button>
      <span aria-live="polite" className="text-muted-foreground text-sm">
        {state === "copied" ? "Copied, one per line." : null}
        {state === "failed"
          ? "The browser refused. Select the list below instead."
          : null}
      </span>
    </div>
  );
};
