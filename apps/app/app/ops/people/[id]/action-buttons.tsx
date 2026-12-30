"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FormMessage } from "@/components/form-field";
import { callOps, emailProblem, TRY_AGAIN } from "@/lib/ops-fetch";

interface Action {
  readonly body: Record<string, boolean | string>;
  readonly label: string;
  readonly path: "code" | "prepare" | "questions";
}

const PROBLEMS: Record<number, string> = {
  409: "This has changed since you opened the page. Reload it.",
  502: "The email didn’t go out. Try again.",
};

/** What Sean can do for someone. The page says what came of it. */
export const ActionButtons = ({
  actions,
}: {
  /** The first is the one the page suggests. */
  readonly actions: readonly Action[];
}) => {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const run = async ({ body, path }: Action) => {
    setBusy(true);
    setProblem(null);
    const { data, status } = await callOps(`/api/ops/people/${path}`, body);
    setBusy(false);
    if (status === 200) {
      router.refresh();
    } else {
      setProblem(emailProblem(PROBLEMS[status] ?? TRY_AGAIN, data));
    }
  };

  return (
    <div className="mt-7 flex flex-col gap-5">
      <div className="flex flex-wrap gap-4.5">
        {actions.map((action, index) => (
          <Button
            className="min-w-60"
            disabled={busy}
            key={action.label}
            onClick={() => run(action)}
            size="lg"
            type="button"
            variant={index === 0 ? "default" : "outline"}
          >
            {action.label}
          </Button>
        ))}
      </div>
      {problem ? <FormMessage tone="error">{problem}</FormMessage> : null}
    </div>
  );
};
