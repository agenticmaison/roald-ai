"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

const DIGITS = /^\d{1,9}$/;
const SEPARATORS = /[,\s]/g;
const CURRENCY = /^HK\$/i;

/** Sean's calibration note on one option: the real cost and why. */
export const PriceReviewForm = ({
  optionId,
  optionName,
}: {
  readonly optionId: string;
  readonly optionName: string;
}) => {
  const router = useRouter();
  const id = useId();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = amount.replace(SEPARATORS, "").replace(CURRENCY, "");
    if (!DIGITS.test(cleaned)) {
      setError("Enter the cost in whole HK dollars.");
      return;
    }
    if (!note.trim()) {
      setError("Say what drives the cost.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/ops/price-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          optionId,
          realCostHkd: Number(cleaned),
          note: note.trim(),
        }),
      });
      if (!response.ok) {
        setError("That didn't save. Try again.");
        return;
      }
      setAmount("");
      setNote("");
      router.refresh();
    } catch {
      setError("That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      aria-label={`Price review for ${optionName}`}
      className="flex flex-col gap-2"
      data-testid="price-review-form"
      onSubmit={submit}
    >
      <div className="flex flex-col gap-1">
        <label className="label-caps" htmlFor={`${id}-amount`}>
          What it would really cost you (HK$)
        </label>
        <input
          className="h-11 w-full max-w-48 border border-input bg-background px-3 font-mono tabular-nums"
          id={`${id}-amount`}
          inputMode="numeric"
          onChange={(e) => setAmount(e.target.value)}
          value={amount}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="label-caps" htmlFor={`${id}-note`}>
          Calibration note
        </label>
        <textarea
          className="min-h-20 w-full border border-input bg-background p-2 text-sm"
          id={`${id}-note`}
          maxLength={4000}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Which input the formula got wrong, and why"
          value={note}
        />
      </div>
      <div className="flex items-center gap-3">
        <Button disabled={busy} size="default" type="submit" variant="outline">
          Save price review
        </Button>
        {error ? (
          <p className="text-sm" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </form>
  );
};
