"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { cn } from "@repo/design-system/lib/utils";
import { type Build, offerPrice, type Shown } from "@repo/proposals/content";
import { formatHkd } from "@repo/scope";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { TEXT_LINK } from "@/components/auth-shell";
import { BackLink } from "@/components/ops/ui";
import { PAGE_WIDTH } from "@/components/page";
import { BuildIcon } from "@/components/proposals/build-icon";
import { Columns } from "./columns";
import { IconDialog } from "./icon-dialog";
import { SendDialog } from "./send-dialog";
import { type SaveState, useDraft } from "./use-draft";

// The customer's page, with every word, price and icon open to change.

type Field = Exclude<keyof Build, "fullPrice" | "icon">;

const BEFORE_PRICE: readonly [Field, string, number][] = [
  ["name", "Name", 1],
  ["problem", "Your problem", 2],
  ["whatItDoes", "What it does", 3],
];
const AFTER_PRICE: readonly [Field, string, number][] = [
  ["readyToTry", "Ready to try", 1],
  ["connectsTo", "Connects to", 1],
  ["monthlyFee", "Monthly fee", 1],
];

const LINES = /\s*\n\s*/g;
const NOT_DIGITS = /\D/g;

const BOX =
  "block w-full px-3 py-2.25 leading-[1.44] shadow-[inset_0_0_0_1px_var(--box)] hover:shadow-[inset_0_0_0_1px_var(--muted-foreground)] focus-within:shadow-[inset_0_0_0_2px_var(--pick-line)]!";

const STATUS: Record<SaveState, string> = {
  changed: "Your last changes aren’t saved",
  failed: "Your last changes aren’t saved",
  saved: "All changes saved",
  saving: "Saving…",
  unedited: "Draft saved",
  unfinished: "Your last changes aren’t saved",
};

const PROBLEM: Partial<Record<SaveState, string>> = {
  changed:
    "These proposals were changed or sent in another window. Reload this page to see them.",
  failed: "We couldn’t reach the app. Check your connection, then try again.",
  unfinished: "A box is empty or too long. Fix it, and everything saves.",
};

export const Editor = ({
  business,
  children,
  customer,
  due,
  interviewId,
  late,
  personId,
  shown,
  version: firstVersion,
}: {
  readonly business: string;
  /** What only Sean sees, under the table. */
  readonly children: ReactNode;
  /** Who gets the email. */
  readonly customer: string;
  readonly due: string;
  readonly interviewId: string;
  readonly late: boolean;
  readonly personId: string;
  readonly shown: Shown;
  readonly version: number;
}) => {
  const { draft, edit, save, state, unusable, version } = useDraft(
    interviewId,
    { shown, version: firstVersion }
  );
  const [choosing, setChoosing] = useState<number | null>(null);
  const page = `/ops/people/${personId}`;

  const change = (index: number, part: Partial<Build>) =>
    edit((before) => {
      const builds: Shown["builds"] = [...before.builds];
      builds[index] = { ...(builds[index] as Build), ...part };
      return { ...before, builds };
    });

  const cell = (index: number, last = false) =>
    cn(
      "px-3.75 py-2.25 align-top [--box:var(--border)]",
      index === draft.pick &&
        "bg-pick shadow-[inset_3px_0_0_var(--pick-line),inset_-3px_0_0_var(--pick-line)] [--box:color-mix(in_srgb,var(--pick-line)_55%,var(--pick))]",
      index === draft.pick && last && "border-pick-line border-b-3"
    );

  const words = ([field, label, rows]: (typeof BEFORE_PRICE)[number]) => (
    <Row
      first={field === "name" || field === "problem"}
      key={field}
      label={label}
    >
      {draft.builds.map((build, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: always three, in this order.
        <td className={cell(index, field === "monthlyFee")} key={index}>
          <textarea
            aria-invalid={unusable.has(`${index}.${field}`)}
            aria-label={`${label}, build ${index + 1}`}
            className={cn(
              BOX,
              "resize-none outline-none [field-sizing:content] aria-invalid:[--box:var(--destructive)]",
              field === "name" &&
                "font-bold text-[1.875rem]/[1.2] tracking-[-0.03em]"
            )}
            onChange={(event) =>
              change(index, {
                [field]: event.target.value.replace(LINES, " "),
              })
            }
            rows={rows}
            // As tall as its neighbours, and taller when there is more to say.
            style={{ minHeight: `calc(${rows}lh + 1.125rem)` }}
            value={build[field]}
          />
        </td>
      ))}
    </Row>
  );

  return (
    <>
      <main className="on-table relative flex-1">
        <div
          aria-hidden="true"
          className="on-dark absolute inset-x-0 top-0 h-74"
        />
        <div className={cn(PAGE_WIDTH, "relative")}>
          <table className="w-full min-w-240 table-fixed border-separate border-spacing-0 text-left">
            <Columns />
            <thead>
              <tr className="on-dark h-74 align-top">
                <td className="whitespace-nowrap pt-11">
                  <BackLink href={page}>{business}</BackLink>
                  <h1 className="mt-2 w-52.5 whitespace-normal font-bold text-[2.375rem]/[1.08] tracking-[-0.03em]">
                    Check the three builds
                  </h1>
                </td>
                {draft.builds.map((build, index) => (
                  <td
                    className="relative pt-9.5 pl-6.75"
                    data-am-icon-trigger=""
                    // biome-ignore lint/suspicious/noArrayIndexKey: always three, in this order.
                    key={index}
                  >
                    <BuildIcon
                      key={build.icon}
                      name={build.icon}
                      order={index}
                      size={148}
                    />
                    <button
                      aria-label={`Change icon, build ${index + 1}`}
                      className={cn(TEXT_LINK, "absolute top-22 right-5")}
                      onClick={() => setChoosing(index)}
                      type="button"
                    >
                      Change icon
                    </button>
                    <button
                      aria-pressed={index === draft.pick}
                      className="absolute inset-x-0 bottom-0 h-11 px-6.75 text-left text-[1.25rem] tracking-[-0.01em] underline decoration-1 underline-offset-6 hover:decoration-2 aria-pressed:bg-pick-line aria-pressed:font-bold aria-pressed:text-primary-foreground aria-pressed:no-underline"
                      onClick={() =>
                        edit((before) => ({
                          ...before,
                          pick: index as Shown["pick"],
                        }))
                      }
                      type="button"
                    >
                      {index === draft.pick ? "Our pick" : "Make this our pick"}
                    </button>
                  </td>
                ))}
              </tr>
            </thead>
            <tbody>
              {BEFORE_PRICE.map(words)}
              <Row label="Price">
                {draft.builds.map(({ fullPrice }, index) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: always three, in this order.
                  <td className={cell(index)} key={index}>
                    <label
                      className={cn(
                        BOX,
                        "flex",
                        unusable.has(`${index}.fullPrice`) &&
                          "[--box:var(--destructive)]"
                      )}
                    >
                      HK$
                      <input
                        aria-invalid={unusable.has(`${index}.fullPrice`)}
                        aria-label={`Full price, build ${index + 1}`}
                        className="flex-1 bg-transparent font-[650] outline-none"
                        inputMode="numeric"
                        onChange={(event) =>
                          change(index, {
                            fullPrice: Number(
                              event.target.value
                                .replace(NOT_DIGITS, "")
                                .slice(0, 9)
                            ),
                          })
                        }
                        value={
                          fullPrice === 0
                            ? ""
                            : fullPrice.toLocaleString("en-HK")
                        }
                      />
                    </label>
                    <p className="mt-1.75 px-3 text-muted-foreground">
                      {formatHkd(offerPrice(fullPrice), "en")} with 50% off
                    </p>
                  </td>
                ))}
              </Row>
              {AFTER_PRICE.map(words)}
            </tbody>
          </table>
          {children}
        </div>
      </main>

      <section
        aria-label="Send the proposals"
        className="on-table sticky bottom-0 z-20 border-border border-t"
      >
        <div
          className={cn(
            PAGE_WIDTH,
            "flex min-h-31.75 flex-wrap items-center gap-x-8 gap-y-3 py-4"
          )}
        >
          <div className="min-w-80 flex-1">
            <h2
              aria-live="polite"
              className={cn(
                "font-bold text-[1.3125rem]/[1.3] tracking-[-0.02em]",
                PROBLEM[state] && "text-destructive"
              )}
            >
              {STATUS[state]}
            </h2>
            <p className="mt-1.25 text-pretty text-muted-foreground">
              {PROBLEM[state] ?? (
                <>
                  Not sent yet. {late ? "Was due" : "Due"}{" "}
                  <b className={late ? "text-destructive" : "text-foreground"}>
                    {due}
                  </b>
                </>
              )}
            </p>
          </div>
          {state === "failed" ? (
            <button className={TEXT_LINK} onClick={save} type="button">
              Try again
            </button>
          ) : null}
          {state === "changed" ? (
            <button
              className={TEXT_LINK}
              onClick={() => window.location.reload()}
              type="button"
            >
              Reload
            </button>
          ) : null}
          <Link className={TEXT_LINK} href={`${page}?upload=1`}>
            Upload another file
          </Link>
          <a
            className={TEXT_LINK}
            href={`${page}/preview`}
            rel="noreferrer"
            target="_blank"
          >
            See their page
          </a>
          <SendDialog
            customer={customer}
            interviewId={interviewId}
            page={page}
            save={save}
            version={version}
          >
            <Button className="h-18 w-82 max-w-full text-lg" type="button">
              Send proposals
            </Button>
          </SendDialog>
        </div>
      </section>

      <IconDialog
        chosen={
          choosing === null ? null : (draft.builds[choosing]?.icon ?? null)
        }
        onChoose={(icon) => {
          if (choosing !== null) {
            change(choosing, { icon });
          }
          setChoosing(null);
        }}
        onClose={() => setChoosing(null)}
        open={choosing !== null}
      />
    </>
  );
};

const Row = ({
  children,
  first = false,
  label,
}: {
  readonly children: ReactNode;
  /** No rule above it. */
  readonly first?: boolean;
  readonly label: string;
}) => (
  <tr className={first ? undefined : "[&>*]:border-t [&>*]:border-t-border"}>
    <th
      className="pt-4.75 align-top font-medium text-muted-foreground"
      scope="row"
    >
      {label}
    </th>
    {children}
  </tr>
);
