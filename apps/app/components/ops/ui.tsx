import { DisplayHeading } from "@repo/design-system/components/display-heading";
import { cn } from "@repo/design-system/lib/utils";
import { PIPELINE_STATUS_LABEL, type PipelineStatus } from "@repo/ops/stats";
import { formatHkd } from "@repo/scope";
import type { Metadata } from "next";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

// The operator screens' building blocks: dense, desktop-first, in the
// Agentic Maison look. English only: only Sean uses these screens (see CLAUDE.md).

export const opsMetadata = (title: string): Metadata => ({
  title: `${title} · Ops`,
  robots: { index: false, follow: false },
});

/** The way back, above a page's title. */
export const BackLink = ({
  children,
  href,
}: {
  readonly children: ReactNode;
  readonly href: string;
}) => (
  <Link
    className="-mt-3.5 mb-2.5 inline-flex min-h-11 items-center gap-3 self-start decoration-2 underline-offset-6 hover:underline"
    href={href}
  >
    <svg aria-hidden="true" height="14" viewBox="0 0 9 14" width="9">
      <path
        d="M7.5 1.5 2 7l5.5 5.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
    </svg>
    {children}
  </Link>
);

export const OpsHeading = ({ children }: { readonly children: ReactNode }) => (
  <DisplayHeading className="break-words text-[2.5rem]/[1.05] lg:text-[4rem]/[1.05] lg:tracking-[-0.04em]">
    {children}
  </DisplayHeading>
);

export const SECTION_TITLE = "font-[650] text-xl tracking-[-0.025em]";

export const Section = ({
  children,
  title,
  id,
  className,
  aside,
}: {
  readonly aside?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
  readonly id?: string;
  readonly title: string;
}) => (
  <section
    aria-labelledby={id ? `${id}-title` : undefined}
    className={cn("flex flex-col gap-3", className)}
    data-testid={id}
    id={id}
  >
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-foreground border-b pb-1">
      <h2 className="font-semibold text-lg" id={id ? `${id}-title` : undefined}>
        {title}
      </h2>
      {aside}
    </div>
    {children}
  </section>
);

/** A table that scrolls sideways on a phone instead of squashing. */
export const Table = ({
  className,
  ...properties
}: ComponentProps<"table">) => (
  <div className="relative w-full overflow-x-auto">
    <table
      className={cn("w-full border-collapse text-left text-sm", className)}
      {...properties}
    />
  </div>
);

export const Th = ({ className, ...properties }: ComponentProps<"th">) => (
  <th
    className={cn(
      "whitespace-nowrap border-foreground border-b px-2 py-1.5 align-bottom font-medium text-muted-foreground text-sm first:pl-0",
      className
    )}
    {...properties}
  />
);

export const Td = ({ className, ...properties }: ComponentProps<"td">) => (
  <td
    className={cn(
      "border-border border-b px-2 py-1.5 align-top first:pl-0",
      className
    )}
    {...properties}
  />
);

/** Label and value pairs. */
export const Facts = ({ items }: { readonly items: [string, ReactNode][] }) => (
  <dl className="grid grid-cols-[minmax(7rem,max-content)_1fr] gap-x-4 gap-y-1 text-sm">
    {items.map(([label, value]) => (
      <div className="contents" key={label}>
        <dt className="pt-0.5 text-muted-foreground text-sm">{label}</dt>
        <dd className="whitespace-pre-wrap break-words">{value ?? <None />}</dd>
      </div>
    ))}
  </dl>
);

export const None = () => <span className="text-muted-foreground">—</span>;

export const Tag = ({
  children,
  tone = "plain",
}: {
  readonly children: ReactNode;
  readonly tone?: "plain" | "accent" | "ink";
}) => (
  <span
    className={cn(
      "inline-block whitespace-nowrap border px-1.5 text-xs",
      tone === "plain" && "border-border",
      tone === "accent" && "border-destructive text-destructive",
      tone === "ink" && "border-foreground bg-foreground text-background"
    )}
  >
    {children}
  </span>
);

/** Lists of strings, or a dash when empty. */
export const Lines = ({ items }: { readonly items: readonly string[] }) =>
  items.length === 0 ? (
    <None />
  ) : (
    <ul className="list-disc pl-5">
      {items.map((item, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static text lines.
        <li key={i}>{item}</li>
      ))}
    </ul>
  );

// ------------------------------------------------------------ formatting

const dateTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Hong_Kong",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Hong Kong time, e.g. 17/12/2026, 20:05. */
export const when = (date: Date | null | undefined): string =>
  date ? dateTime.format(date) : "—";

export const hkd = (amount: number): string => formatHkd(amount, "en");

export const usd = (amount: number, digits = 2): string =>
  `US$${amount.toFixed(digits)}`;

const STATUS_TONE: Partial<Record<PipelineStatus, "accent" | "ink">> = {
  prep_failed: "accent",
  send_failed: "accent",
  synthesis_failed: "accent",
  for_review: "accent",
  paid: "ink",
};

export const PipelineStatusTag = ({
  status,
}: {
  readonly status: PipelineStatus;
}) => (
  <Tag tone={STATUS_TONE[status] ?? "plain"}>
    {PIPELINE_STATUS_LABEL[status]}
  </Tag>
);

export const int = (value: number): string =>
  new Intl.NumberFormat("en-HK").format(value);

export const LANGUAGE: Record<string, string> = {
  en: "English",
  "zh-Hant": "繁體中文",
};

export const STAFF: Record<string, string> = {
  "1-5": "1–5",
  "6-20": "6–20",
  "21-50": "21–50",
  "51-200": "51–200",
  "200+": "200+",
};

export const roleLabel = (role: string | null, other: string | null) => {
  if (role === "owner") {
    return "Owner";
  }
  if (role === "department_head") {
    return "Department head";
  }
  if (role === "other") {
    return other ?? "Other";
  }
  return "—";
};
