import type { ReactNode } from "react";
import { SECTION_TITLE } from "@/components/ops/ui";

/** A part of someone's page, with its action beside the title. */
export const PersonSection = ({
  action,
  children,
  title,
}: {
  readonly action?: ReactNode;
  readonly children?: ReactNode;
  readonly title: string;
}) => (
  <section aria-label={title} className="mt-13">
    <div className="flex min-h-13 items-center justify-between gap-6 border-foreground border-b-2 pb-3.5">
      <h2 className={SECTION_TITLE}>{title}</h2>
      {action}
    </div>
    {children}
  </section>
);
