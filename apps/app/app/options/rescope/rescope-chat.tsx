"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { Textarea } from "@repo/design-system/components/ui/textarea";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

// What's wrong, Roald's one follow-up, the answer. The answer starts the
// next synthesis round and moves to the waiting page.

interface RescopeChatProperties {
  readonly initial: { whatIsWrong: string; followUp: string | null } | null;
}

const MAX_CHARS = 4000;

const post = (path: string, body: unknown) =>
  fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const Turn = ({
  label,
  roald,
  text,
}: {
  readonly label: string;
  readonly roald: boolean;
  readonly text: string;
}) => (
  <li
    className="flex flex-col gap-1 border-border border-t pt-4"
    data-role={roald ? "roald" : "user"}
  >
    <span className={roald ? "font-bold text-foreground text-sm" : "text-sm"}>
      {label}
    </span>
    <p className="whitespace-pre-wrap leading-relaxed">{text}</p>
  </li>
);

export const RescopeChat = ({ initial }: RescopeChatProperties) => {
  const t = useTranslations("app.rescope");
  const router = useRouter();
  const [wrong, setWrong] = useState(initial?.whatIsWrong ?? "");
  const [sentWrong, setSentWrong] = useState(initial?.whatIsWrong ?? null);
  const [followUp, setFollowUp] = useState(initial?.followUp ?? null);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const sendWrong = async (event: FormEvent) => {
    event.preventDefault();
    const text = wrong.trim();
    if (!text || busy) {
      return;
    }
    setBusy(true);
    setFailed(false);
    setSentWrong(text);
    try {
      const response = await post("/api/options/feedback", {
        whatIsWrong: text,
      });
      if (response.ok) {
        const body = (await response.json()) as { followUp: string };
        setFollowUp(body.followUp);
        setBusy(false);
        return;
      }
    } catch {
      // Shown below.
    }
    setBusy(false);
    setFailed(true);
  };

  const sendAnswer = async (event: FormEvent) => {
    event.preventDefault();
    const text = answer.trim();
    if (!text || busy) {
      return;
    }
    setBusy(true);
    setFailed(false);
    try {
      const response = await post("/api/options/feedback/answer", {
        answer: text,
      });
      if (response.ok) {
        router.push("/interview/done");
        return;
      }
    } catch {
      // Shown below.
    }
    setBusy(false);
    setFailed(true);
  };

  return (
    <div className="flex flex-col gap-6">
      {followUp && sentWrong ? (
        <ol className="flex flex-col gap-6" data-testid="rescope-transcript">
          <Turn label={t("you")} roald={false} text={sentWrong} />
          <Turn label={t("roald")} roald text={followUp} />
        </ol>
      ) : null}
      {followUp ? (
        <form className="flex flex-col gap-3" onSubmit={sendAnswer}>
          <label className="font-medium" htmlFor="rescope-answer">
            {t("answerLabel")}
          </label>
          <Textarea
            className="min-h-24"
            disabled={busy}
            id="rescope-answer"
            maxLength={MAX_CHARS}
            onChange={(change) => setAnswer(change.target.value)}
            value={answer}
          />
          <Button
            className="self-start"
            disabled={busy || !answer.trim()}
            type="submit"
          >
            {busy ? t("starting") : t("start")}
          </Button>
        </form>
      ) : (
        <form className="flex flex-col gap-3" onSubmit={sendWrong}>
          <label className="font-medium" htmlFor="rescope-wrong">
            {t("wrongLabel")}
          </label>
          <Textarea
            className="min-h-24"
            disabled={busy}
            id="rescope-wrong"
            maxLength={MAX_CHARS}
            onChange={(change) => setWrong(change.target.value)}
            placeholder={t("wrongPlaceholder")}
            value={wrong}
          />
          <Button
            className="self-start"
            disabled={busy || !wrong.trim()}
            type="submit"
          >
            {busy ? t("sending") : t("send")}
          </Button>
        </form>
      )}
      {failed ? (
        <p className="border-2 border-foreground p-4" role="alert">
          {t("error")}
        </p>
      ) : null}
      <Link className="self-start underline underline-offset-4" href="/options">
        {t("back")}
      </Link>
    </div>
  );
};
