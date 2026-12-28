import type { Person } from "@repo/ops/people";
import { statusOf, statusText } from "@repo/ops/status";
import { dayOf } from "@repo/ops/when";
import Link from "next/link";
import { usd } from "@/components/ops/ui";
import { titleOf } from "@/lib/person";
import { Cell, DashboardTable, HeadCell, NameCell, Under } from "./table";

export const costOf = ({ cost }: Pick<Person, "cost">): number =>
  cost.interview + cost.preparing + cost.proposals;

export const capitalised = (text: string): string =>
  text.charAt(0).toUpperCase() + text.slice(1);

interface Group {
  readonly people: readonly Person[];
  readonly title: string;
}

/** Everyone, in groups. A click anywhere in a row opens the person. */
export const PeopleTable = ({
  groups,
  now,
}: {
  readonly groups: readonly Group[];
  readonly now: Date;
}) => {
  const shown = groups.filter((group) => group.people.length > 0);
  if (shown.length === 0) {
    return (
      <p className="mt-3.5 text-muted-foreground">Nobody has signed up yet.</p>
    );
  }
  return (
    <DashboardTable columns={[464, 440, 180, 260]}>
      <thead>
        <tr>
          <HeadCell>Business</HeadCell>
          <HeadCell>Status</HeadCell>
          <HeadCell>Last active</HeadCell>
          <HeadCell className="text-right">Cost</HeadCell>
        </tr>
      </thead>
      {shown.map((group) => (
        <tbody key={group.title}>
          <tr>
            <th
              className="border-border border-b pt-6.5 pb-2.5 font-bold text-lg tracking-[-0.015em]"
              colSpan={4}
              scope="rowgroup"
            >
              {group.title}
            </th>
          </tr>
          {group.people.map((person) => (
            <PersonRow key={person.id} now={now} person={person} />
          ))}
        </tbody>
      ))}
    </DashboardTable>
  );
};

// Its link and its hover colour are as wide as the table, plus the 24px they
// stand out on each side.
const PersonRow = ({
  now,
  person,
}: {
  readonly now: Date;
  readonly person: Person;
}) => {
  const title = titleOf(person);
  const { detail, label, problem } = statusText(person, now);
  // Under the business comes the person, and under a person their address.
  const under = [person.contactName, person.email].find(
    (name) => name && name !== title
  );
  return (
    <tr
      className="group"
      data-status={statusOf(person, now)}
      data-testid="person-row"
    >
      <NameCell className="relative before:absolute before:top-0 before:-left-6 before:-z-10 before:h-full before:w-[calc(100cqw+3rem)] group-focus-within:before:bg-card group-focus-within:before:shadow-[inset_8px_0_0_var(--input)] group-hover:before:bg-card group-hover:before:shadow-[inset_8px_0_0_var(--input)]">
        <Link
          className="block outline-none after:absolute after:top-0 after:-left-6 after:z-10 after:h-full after:w-[calc(100cqw+3rem)]"
          href={`/ops/people/${person.id}`}
        >
          <span className="block truncate">{title}</span>
        </Link>
        {under ? <Under>{under}</Under> : null}
      </NameCell>
      <Cell className="pr-6">
        <b className={problem ? "text-destructive" : undefined}>{label}</b>
        {detail ? <Under>{detail}</Under> : null}
      </Cell>
      <Cell>{capitalised(dayOf(person.lastActiveAt, now))}</Cell>
      <Cell className="text-right">{usd(costOf(person))}</Cell>
    </tr>
  );
};
