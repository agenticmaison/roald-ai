import { Button } from "@repo/design-system/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@repo/design-system/components/ui/dialog";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { FormMessage } from "@/components/form-field";
import { callOps, emailProblem, TRY_AGAIN } from "@/lib/ops-fetch";
import { PANEL, PANEL_TITLE } from "./icon-dialog";

const PROBLEMS: Record<number, string> = {
  409: "These proposals were changed or sent in another window. Reload this page to see them.",
  502: "The email didn’t go out, so nothing was sent. Try again.",
};

/** Asks before sending, because it can't be undone. */
export const SendDialog = ({
  children,
  customer,
  interviewId,
  page,
  save,
  version,
}: {
  /** The button that opens it. */
  readonly children: ReactNode;
  readonly customer: string;
  readonly interviewId: string;
  /** The person's own page, where Sean goes next. */
  readonly page: string;
  readonly save: () => Promise<boolean>;
  readonly version: () => number;
}) => {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const send = async () => {
    setBusy(true);
    setProblem(null);
    if (!(await save())) {
      setBusy(false);
      setProblem(
        "Your last changes aren’t saved, so nothing was sent. Close this and look at the bar at the bottom."
      );
      return;
    }
    const { data, status } = await callOps("/api/ops/proposals/send", {
      interviewId,
      version: version(),
    });
    if (status === 200) {
      router.push(page);
      return;
    }
    setBusy(false);
    setProblem(emailProblem(PROBLEMS[status] ?? TRY_AGAIN, data));
  };

  return (
    <Dialog onOpenChange={() => setProblem(null)}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className={PANEL}>
        <DialogTitle className={PANEL_TITLE}>Send the proposals?</DialogTitle>
        <div className="flex flex-col gap-3.5 overflow-y-auto px-12 pt-7.5 pb-11 text-[1.3125rem]/[1.5]">
          <p className="max-w-175 text-pretty">
            {customer} gets an email with a link to these three proposals. You
            can’t change them after that.
          </p>
          <p>Their 50% off starts now and ends in 24 hours.</p>
          {problem ? <FormMessage tone="error">{problem}</FormMessage> : null}
          <div className="mt-4.5 flex flex-wrap gap-4">
            <Button
              className="min-w-60"
              disabled={busy}
              onClick={send}
              size="lg"
              type="button"
            >
              Send now
            </Button>
            <DialogClose asChild>
              <Button
                className="min-w-60"
                size="lg"
                type="button"
                variant="outline"
              >
                Keep checking
              </Button>
            </DialogClose>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
