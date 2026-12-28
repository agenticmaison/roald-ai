import { logOps, operatorEmails, requireOperator } from "@repo/ops/access";
import type { Person } from "@repo/ops/people";
import { opsStore } from "@repo/ops/server";
import { needsSean, PERSON_STATUSES, statusOf } from "@repo/ops/status";
import { dayMonthOf } from "@repo/ops/when";
import {
  OpsHeading,
  opsMetadata,
  SECTION_TITLE,
  usd,
} from "@/components/ops/ui";
import { Page } from "@/components/page";
import { InviteCodes } from "./invite-codes";
import { capitalised, costOf, PeopleTable } from "./people-table";

// Invite codes, and everyone we deal with: who waits for Sean, then the rest.
// Operator only; never cached.
export const dynamic = "force-dynamic";
export const metadata = opsMetadata("Dashboard");

const callOrder = ({ callStartsAt }: Person, now: Date): number => {
  const away = (callStartsAt?.getTime() ?? 0) - now.getTime();
  return away > 0 ? away : Number.MAX_SAFE_INTEGER / 2 - away;
};

const Dashboard = async () => {
  const operator = await requireOperator();
  logOps(operator, "view", { page: "dashboard" });
  const store = opsStore();
  const [people, codes] = await Promise.all([
    store.listPeople(operatorEmails()),
    store.listCodes(),
  ]);
  const now = new Date();
  const rank = (person: Person) =>
    PERSON_STATUSES.indexOf(statusOf(person, now));
  const waits = (person: Person) => needsSean(statusOf(person, now));
  const total = people.reduce((sum, person) => sum + costOf(person), 0);

  return (
    <Page className="pt-10.5 pb-14">
      <OpsHeading>Dashboard</OpsHeading>
      <InviteCodes
        codes={codes.map(({ createdAt, ...code }) => ({
          ...code,
          created: capitalised(dayMonthOf(createdAt, now)),
        }))}
      />
      <section aria-labelledby="people-title" className="mt-13">
        <div className="flex min-h-13 items-center justify-between gap-6">
          <h2 className={SECTION_TITLE} id="people-title">
            People
          </h2>
          <p className="text-[1.25rem] text-muted-foreground">
            Total cost <b className="text-foreground">{usd(total)}</b>
          </p>
        </div>
        <PeopleTable
          groups={[
            {
              // Whoever has waited longest comes first.
              people: people
                .filter(waits)
                .reverse()
                .sort((a, b) => rank(a) - rank(b)),
              title: "Needs you",
            },
            {
              people: people
                .filter((person) => !(waits(person) || person.callStartsAt))
                .sort((a, b) => rank(a) - rank(b)),
              title: "In progress",
            },
            {
              // The next call comes first, then the latest that has been.
              people: people
                .filter((person) => person.callStartsAt)
                .sort((a, b) => callOrder(a, now) - callOrder(b, now)),
              title: "Call booked",
            },
          ]}
          now={now}
        />
      </section>
    </Page>
  );
};

export default Dashboard;
