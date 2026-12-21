import { DisplayHeading } from "@repo/design-system/components/display-heading";
import { cn } from "@repo/design-system/lib/utils";
import { PIPELINE_STATUS_LABEL, type PipelineStatus } from "@repo/ops/stats";
import { formatHkd } from "@repo/scope";
import type { Metadata } from "next";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Page } from "@/components/page";

// The operator screens' building blocks: dense, desktop-first, in the
// marquee style (ink on paper, square, Geist Mono labels). English only:
// only Sean uses these screens (see CLAUDE.md).

export const opsMetadata = (title: string): Metadata => ({
  title: `${title} · Ops`,
  robots: { index: false, follow: false },
});

const NAV = [
  { href: "/ops", label: "Pipeline" },
  { href: "/ops/usage", label: "Usage" },
] as const;

interface ShellProperties {
  readonly children: ReactNode;
  readonly current: (typeof NAV)[number]["href"];
  readonly label?: string;
  readonly title: string;
}

/** Every operator page: the ops nav, the title, then the content. */
export const OpsShell = ({
  children,
  current,
  label,
  title,
}: ShellProperties) => (
  <Page className="gap-8 pt-2 pb-16">
    <nav aria-label="Operator" className="border-foreground border-y-2">
      <ul className="flex flex-wrap gap-x-6 gap-y-1 py-2">
        <li className="label-caps text-accent">Ops</li>
        {NAV.map((item) => (
          <li key={item.href}>
            <Link
              aria-current={item.href === current ? "page" : undefined}
              className="label-caps underline-offset-4 hover:underline aria-[current=page]:underline aria-[current=page]:decoration-2"
              href={item.href}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
    <div className="flex flex-col gap-2">
      {label ? <span className="label-caps">{label}</span> : null}
      <DisplayHeading className="break-words" size="section">
        {title}
      </DisplayHeading>
    </div>
    {children}
  </Page>
);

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

export const Stat = ({
  label,
  value,
  note,
  testId,
}: {
  readonly label: string;
  readonly note?: ReactNode;
  readonly testId?: string;
  readonly value: ReactNode;
}) => (
  <div
    className="flex flex-col gap-1 border-border border-t pt-2"
    data-testid={testId}
  >
    <dt className="label-caps text-muted-foreground">{label}</dt>
    <dd className="font-mono text-2xl tabular-nums">{value}</dd>
    {note ? <dd className="text-muted-foreground text-sm">{note}</dd> : null}
  </div>
);

export const StatGrid = ({ children }: { readonly children: ReactNode }) => (
  <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
    {children}
  </dl>
);

/** A table that scrolls sideways on a phone instead of squashing. */
export const Table = ({
  className,
  ...properties
}: ComponentProps<"table">) => (
  <div className="w-full overflow-x-auto">
    <table
      className={cn("w-full border-collapse text-left text-sm", className)}
      {...properties}
    />
  </div>
);

export const Th = ({ className, ...properties }: ComponentProps<"th">) => (
  <th
    className={cn(
      "label-caps whitespace-nowrap border-foreground border-b px-2 py-1.5 align-bottom font-medium text-muted-foreground first:pl-0",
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
        <dt className="label-caps pt-0.5 text-muted-foreground">{label}</dt>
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
      "label-caps inline-block whitespace-nowrap border px-1.5 py-0 text-xs",
      tone === "plain" && "border-border",
      tone === "accent" && "border-accent text-accent",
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
