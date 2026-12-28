import { COVERAGE_KEYS, type CoverageKey } from "@repo/interview/record";
import type { PersonDetail } from "@repo/ops/people";
import { dateOf, dayMonthOf } from "@repo/ops/when";
import type { ReactNode } from "react";
import { LANGUAGE, SECTION_TITLE, usd } from "@/components/ops/ui";
import { ProgressRing } from "@/components/progress-ring";
import { contactOf, siteOf } from "@/lib/person";

const TOPICS: Record<CoverageKey, string> = {
  mandate: "What you need",
  number: "Your numbers",
  workflows: "How the work runs",
  feasibility_facts: "Your systems",
  confirm_pass: "Final check",
};

const TEAM: Record<string, string> = {
  "1-5": "1 to 5",
  "6-20": "6 to 20",
  "21-50": "21 to 50",
  "51-200": "51 to 200",
  "200+": "More than 200",
};

const Rows = ({
  columns,
  rows,
}: {
  readonly columns: string;
  readonly rows: readonly (readonly [string, ReactNode])[];
}) => (
  <dl className="mt-3.5">
    {rows.map(([label, value]) =>
      value ? (
        <div
          className={`grid gap-3 border-border border-b py-[0.6875rem] last:data-total:border-b-0 last:data-total:font-bold ${columns}`}
          data-total={label === "Total" ? "" : undefined}
          key={label}
        >
          <dt className="in-data-total:text-foreground text-muted-foreground">
            {label}
          </dt>
          <dd className="min-w-0 [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ) : null
    )}
  </dl>
);

const Topics = ({ person }: { readonly person: PersonDetail }) => (
  <section aria-label="Topics" className="mb-11.5">
    <div className="flex items-center gap-6">
      <ProgressRing
        className="size-30"
        label={`${person.coveredCount} of ${COVERAGE_KEYS.length} topics done`}
        lit={(person.coveredCount / COVERAGE_KEYS.length) * 100}
      />
      <p aria-hidden="true" className="text-lg/[1.3]">
        <b>
          {person.coveredCount} of {COVERAGE_KEYS.length}
        </b>
        <br />
        topics done
      </p>
    </div>
    <ul className="mt-6 border-border border-t">
      {COVERAGE_KEYS.map((key) => {
        const done = person.coverage?.[key] === true;
        return (
          <li
            className={`flex justify-between border-border border-b py-2.5 ${done ? "" : "text-muted-foreground"}`}
            key={key}
          >
            <span>{TOPICS[key]}</span>
            <span>{done ? "Done" : "Not yet"}</span>
          </li>
        );
      })}
    </ul>
  </section>
);

const joined = (person: PersonDetail, now: Date) =>
  dayMonthOf(person.joinedAt, now) === "today"
    ? "Today"
    : dateOf(person.joinedAt);

/** The panel beside a person: their topics, details and cost. */
export const Details = ({
  now,
  person,
  topics,
}: {
  readonly now: Date;
  readonly person: PersonDetail;
  /** While they are being interviewed. */
  readonly topics: boolean;
}) => {
  const { interview, preparing, proposals } = person.cost;
  const total = interview + preparing + proposals;
  return (
    <>
      {topics ? <Topics person={person} /> : null}
      <h2 className={SECTION_TITLE}>Details</h2>
      <Rows
        columns="grid-cols-[7.25rem_1fr]"
        rows={[
          ["Contact", contactOf(person)],
          ["Email", person.email],
          ["Phone", person.phone],
          ["Website", person.website && siteOf(person.website)],
          ["Business", person.description],
          ["Team size", person.staffCount && TEAM[person.staffCount]],
          ["Language", LANGUAGE[person.locale]],
          ["Code used", person.codeUsed],
          ["Joined", joined(person, now)],
        ]}
      />
      <h2 className={`${SECTION_TITLE} mt-11.5`}>Cost</h2>
      <Rows
        columns="grid-cols-[1fr_auto]"
        rows={[
          ["Nothing yet", total === 0 && usd(0)],
          ["Preparing questions", preparing > 0 && usd(preparing)],
          ["Interview", interview > 0 && usd(interview)],
          ["Proposals", proposals > 0 && usd(proposals)],
          ["Total", usd(total)],
        ]}
      />
    </>
  );
};
