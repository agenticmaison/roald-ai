import { DisplayHeading } from "@repo/design-system/components/display-heading";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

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

export const usd = (amount: number, digits = 2): string =>
  `US$${amount.toFixed(digits)}`;

export const LANGUAGE: Record<string, string> = {
  en: "English",
  "zh-Hant": "繁體中文",
};
