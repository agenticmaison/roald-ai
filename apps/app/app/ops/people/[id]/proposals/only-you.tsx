import { cn } from "@repo/design-system/lib/utils";
import type { BuildNotes, Notes } from "@repo/proposals/content";
import { formatHkd, pricingConfig } from "@repo/scope";
import type { ReactNode } from "react";
import { TEXT_LINK } from "@/components/auth-shell";
import { SECTION_TITLE } from "@/components/ops/ui";
import { priceLines } from "@/lib/price-lines";
import { Columns } from "./columns";

// The notes under the draft. The customer never gets any of this.

const number = new Intl.NumberFormat("en-HK");

const Price = ({ price }: { readonly price: BuildNotes["price"] }) => (
  <>
    <dl className="grid gap-1.25">
      {priceLines(price).map(({ amount, label }) => (
        <div
          className={`flex justify-between gap-3 ${label === "Rounding" ? "text-muted-foreground" : ""}`}
          key={label}
        >
          <dt className="[overflow-wrap:anywhere]">{label}</dt>
          <dd>{number.format(amount)}</dd>
        </div>
      ))}
      <div className="mt-0.75 flex justify-between gap-3 border-border border-t pt-1.75 font-bold">
        <dt>Full price</dt>
        <dd>{number.format(price.full)}</dd>
      </div>
    </dl>
    {price.overLimit ? (
      <p className="mt-2 text-destructive">
        This is over your limit of {formatHkd(pricingConfig.cap, "en")}. A
        smaller first build would be safer.
      </p>
    ) : null}
  </>
);

const Sources = ({ sources }: { readonly sources: BuildNotes["sources"] }) =>
  sources.length > 0 ? (
    <ul>
      {sources.map(({ title, url }) => (
        <li key={`${title} ${url}`}>
          <a
            className={cn(TEXT_LINK, "min-h-9 [overflow-wrap:anywhere]")}
            href={url}
            rel="noreferrer"
            target="_blank"
          >
            {title}
          </a>
        </li>
      ))}
    </ul>
  ) : (
    "No outside systems"
  );

const ROWS: readonly [string, (notes: BuildNotes) => ReactNode][] = [
  ["How the price adds up", ({ price }) => <Price price={price} />],
  ["Why it’s suggested", ({ why }) => why],
  ["What could go wrong", ({ risk }) => risk],
  ["Sources", ({ sources }) => <Sources sources={sources} />],
];

export const OnlyYou = ({ notes }: { readonly notes: Notes }) => (
  <section aria-labelledby="only-you" className="pb-14">
    <h2 className={`${SECTION_TITLE} pt-14 pb-5`} id="only-you">
      Only you see this
    </h2>
    <table className="w-full table-fixed text-left">
      <Columns />
      <tbody>
        {ROWS.map(([label, read]) => (
          <tr className="border-border border-t align-top" key={label}>
            <th
              className="py-4.5 font-medium text-muted-foreground"
              scope="row"
            >
              {label}
            </th>
            {notes.builds.map((build, index) => (
              <td
                className="text-pretty px-6.75 py-4.5 [overflow-wrap:anywhere]"
                // biome-ignore lint/suspicious/noArrayIndexKey: always three, in this order.
                key={index}
              >
                {read(build)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
    {notes.leftOut.length > 0 ? (
      <details className="border-border border-t pt-3">
        <summary className="flex min-h-12 cursor-pointer list-none items-center self-start font-semibold underline decoration-1 underline-offset-6 hover:decoration-2">
          Ideas left out ({notes.leftOut.length})
        </summary>
        <ul>
          {notes.leftOut.map(({ name, reason }) => (
            <li className="py-2" key={name}>
              <b>{name}.</b>{" "}
              <span className="text-muted-foreground">{reason}</span>
            </li>
          ))}
        </ul>
      </details>
    ) : null}
  </section>
);
