import { cn } from "@repo/design-system/lib/utils";
import { useTranslations } from "next-intl";

const STEPS = ["interview", "waiting", "proposals"] as const;

const PREVIEW = /^\/ops\/people\/[^/]+\/preview$/;

/** Which of the three steps a page belongs to, or -1 for none. */
export const stepOf = (pathname: string): number => {
  if (pathname === "/interview") {
    return 0;
  }
  if (pathname === "/interview/done") {
    return 1;
  }
  return pathname === "/proposals" ||
    pathname.startsWith("/proposals/") ||
    // Sean's preview looks the way the customer's page does.
    PREVIEW.test(pathname)
    ? 2
    : -1;
};

/**
 * Interview, our review, your proposals. On a phone only the current step's
 * name shows, beside the seal, with the three bars below it.
 */
export const Steps = ({ current }: { readonly current: number }) => {
  const t = useTranslations("app.progress");
  return (
    <ol
      aria-label={t("label")}
      className="absolute inset-x-5 bottom-[11px] grid grid-cols-3 gap-1 lg:static lg:ml-6 lg:max-w-150 lg:flex-1 lg:gap-1.5 xl:ml-45"
      data-slot="steps"
    >
      {STEPS.map((step, index) => (
        <li
          aria-current={index === current ? "step" : undefined}
          className="lg:flex lg:h-22 lg:flex-col lg:justify-between lg:pt-6 lg:pb-4"
          key={step}
        >
          <span
            className={
              index === current
                ? "absolute bottom-[31px] left-14 font-bold leading-6 lg:static lg:leading-8"
                : "sr-only text-muted-foreground leading-8 lg:not-sr-only"
            }
          >
            {t(step)}
          </span>
          <span className="block h-1.5 bg-track lg:h-2">
            <span
              className={cn(
                "block h-full origin-left",
                index <= current && "bg-foreground",
                index === current && "motion-safe:animate-fill-across"
              )}
              // Runs again when someone reaches the next step.
              key={current}
            />
          </span>
        </li>
      ))}
    </ol>
  );
};
