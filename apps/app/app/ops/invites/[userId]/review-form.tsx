"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { Label } from "@repo/design-system/components/ui/label";
import { Textarea } from "@repo/design-system/components/ui/textarea";
import type { FormEvent } from "react";
import { post, sendInvite, useAction } from "./actions";

interface ReviewFormProperties {
  readonly accepted: boolean;
  /** They have started, so it is too late to change anything. */
  readonly locked: boolean;
  readonly opening: string;
  readonly questionBank: string;
  readonly sent: boolean;
  readonly userId: string;
}

/** The opening message and the question bank: edit, save, send. */
export const ReviewForm = ({
  accepted,
  locked,
  opening,
  questionBank,
  sent,
  userId,
}: ReviewFormProperties) => {
  const { busy, message, run } = useAction();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const edits = Object.fromEntries(new FormData(event.currentTarget));
    const { submitter } = event.nativeEvent as SubmitEvent;
    run(async () => {
      const saved = await post("preparation", { userId, ...edits });
      if (!saved.ok) {
        return saved.status === 409
          ? "They have started, so this can't be changed any more."
          : "That didn't save. Try again.";
      }
      return submitter?.getAttribute("value") === "send"
        ? sendInvite(userId)
        : "Saved.";
    });
  };

  return (
    <form className="flex max-w-3xl flex-col gap-6" onSubmit={submit}>
      <div className="flex flex-col gap-2">
        <Label htmlFor="opening">Roald's opening message</Label>
        <p className="text-muted-foreground text-sm" id="opening-hint">
          The first thing they read, word for word.
        </p>
        <Textarea
          aria-describedby="opening-hint"
          defaultValue={opening}
          id="opening"
          maxLength={4000}
          name="opening"
          readOnly={locked || busy}
          required
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="questionBank">Question bank</Label>
        <p className="text-muted-foreground text-sm" id="questionBank-hint">
          A guide for Roald, not a script. They never see it. He asks in their
          language, follows up on answers and skips what is already covered.
        </p>
        <Textarea
          aria-describedby="questionBank-hint"
          defaultValue={questionBank}
          id="questionBank"
          maxLength={20_000}
          name="questionBank"
          readOnly={locked || busy}
          required
        />
      </div>
      {locked ? null : (
        <div className="flex flex-wrap items-center gap-3">
          {accepted ? null : (
            <Button disabled={busy} name="then" type="submit" value="send">
              {sent ? "Save and send again" : "Send invite"}
            </Button>
          )}
          <Button disabled={busy} type="submit" variant="outline">
            Save
          </Button>
          <p aria-live="polite" className="text-sm">
            {message}
          </p>
        </div>
      )}
    </form>
  );
};
