import { logOps, parseOperatorEmails, requireOperator } from "@repo/ops/access";
import { keys } from "@repo/ops/keys";
import { opsStore } from "@repo/ops/server";
import {
  ABANDONED_AFTER_DAYS,
  activeMinutes,
  progressOf,
  stopPointOf,
  summarize,
} from "@repo/ops/stats";
import Link from "next/link";
import {
  int,
  minutes,
  None,
  OpsShell,
  opsMetadata,
  Section,
  Stat,
  StatGrid,
  Table,
  Td,
  Th,
} from "@/components/ops/ui";

// The Stage 1 gate at a glance: the funnel from invite request to paid
// deposit, time spent, where users stop. Operator only; never cached.
export const dynamic = "force-dynamic";
export const metadata = opsMetadata("Gate");

const COVERAGE = [
  "None",
  "Mandate",
  "Number",
  "Workflows",
  "Feasibility",
  "Confirmed",
];

const OpsDashboard = async () => {
  const operator = await requireOperator();
  logOps(operator, "view", { page: "dashboard" });
  const input = await opsStore().dashboardInput([
    ...parseOperatorEmails(keys().OPERATOR_EMAILS),
  ]);
  const now = new Date();
  const d = summarize(input, now);
  const unfinished = input.interviews.filter(
    (i) => progressOf(i, now) !== "finished"
  );

  return (
    <OpsShell current="/ops" label="Stage 1" title="The gate">
      <div
        className="flex flex-col gap-2 border-2 border-foreground p-4 sm:flex-row sm:items-end sm:justify-between"
        data-testid="gate"
      >
        <div className="flex flex-col gap-1">
          <span className="label-caps">Paid deposits (invoiced and paid)</span>
          <p className="font-display text-6xl uppercase tabular-nums leading-none sm:text-7xl">
            <span data-testid="gate-paid">{d.gate.paid}</span> of{" "}
            {d.gate.invited} paid
          </p>
        </div>
        <p className="max-w-sm text-sm">
          Target: {d.gate.target} of {d.gate.invited} invited users pay the
          HK$3,000 deposit.{" "}
          <strong className={d.gate.met ? "text-accent" : undefined}>
            {d.gate.met
              ? "Gate met."
              : `${Math.max(0, d.gate.target - d.gate.paid)} to go.`}
          </strong>
        </p>
      </div>

      <Section id="funnel" title="Funnel">
        <StatGrid>
          <Stat
            label="Sign up / Log in clicks"
            note={`From ${int(d.signUpClickBrowsers)} browsers (roughly, people)`}
            value={int(d.signUpClicks)}
          />
          <Stat label="Invite requests" value={int(d.inviteRequests)} />
          <Stat
            label="Sign-ups"
            note="Operators left out"
            value={int(d.signUps)}
          />
          <Stat label="Verified" value={int(d.verified)} />
          <Stat
            label="Waiting for approval"
            note={
              <Link className="underline" href="/ops/sign-ups">
                Review sign-ups
              </Link>
            }
            value={int(d.waitingForApproval)}
          />
          <Stat label="Interviews started" value={int(d.started)} />
          <Stat label="Finished" value={int(d.finished)} />
          <Stat
            label="Abandoned"
            note={`Not finished, no activity for ${ABANDONED_AFTER_DAYS} days`}
            value={int(d.abandoned)}
          />
          <Stat label="In progress" value={int(d.inProgress)} />
          <Stat
            label="Options shown"
            note={`${int(d.optionRoundsShown)} rounds in all`}
            value={int(d.optionsShown)}
          />
          <Stat label="Choices made" value={int(d.choicesMade)} />
          <Stat label="Choices invoiced" value={int(d.choicesInvoiced)} />
          <Stat label="Deposits paid" value={int(d.gate.paid)} />
          <Stat
            label="WhatsApp / WeChat"
            note="Interviews with a need that depends on either"
            value={int(d.whatsappOrWechat)}
          />
        </StatGrid>
      </Section>

      <Section id="time" title="Time spent">
        <StatGrid>
          <Stat
            label="Median, finished"
            note="Active minutes: tab visible and in use"
            value={minutes(d.medianActiveMinutesFinished)}
          />
          <Stat
            label="Median, all started"
            value={minutes(d.medianActiveMinutesStarted)}
          />
        </StatGrid>
        <Table>
          <thead>
            <tr>
              <Th>Interview</Th>
              <Th>Status</Th>
              <Th className="text-right">Active</Th>
              <Th className="text-right">Messages</Th>
              <Th className="text-right">Covered</Th>
            </tr>
          </thead>
          <tbody>
            {input.interviews.map((i) => (
              <tr key={i.id}>
                <Td>
                  <Link
                    className="underline underline-offset-4"
                    href={`/ops/interviews/${i.id}`}
                  >
                    {i.businessName ?? i.websiteHost}
                  </Link>
                </Td>
                <Td>{progressOf(i, now).replace("_", " ")}</Td>
                <Td className="text-right tabular-nums">
                  {activeMinutes(i.activeSeconds)} min
                </Td>
                <Td className="text-right tabular-nums">{i.messageCount}</Td>
                <Td className="text-right tabular-nums">
                  {i.coveredCount} / 5
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Section>

      <Section id="stops" title="Where users stop">
        <p className="max-w-prose text-muted-foreground text-sm">
          Abandoned interviews by the last of the five end conditions reached,
          and the message count, at their last “left” event (or their current
          state if they never left). Below: every unfinished interview.
        </p>
        <Table>
          <thead>
            <tr>
              {COVERAGE.map((label, n) => (
                <Th className="text-right" key={label}>
                  {n} · {label}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              {d.stopsByCoverage.map((count, n) => (
                <Td
                  className="text-right font-mono tabular-nums"
                  key={COVERAGE[n]}
                >
                  {count}
                </Td>
              ))}
            </tr>
          </tbody>
        </Table>
        {unfinished.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No unfinished interviews.
          </p>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Interview</Th>
                <Th>Status</Th>
                <Th>Last active</Th>
                <Th className="text-right">Covered at stop</Th>
                <Th className="text-right">Messages at stop</Th>
                <Th>From</Th>
              </tr>
            </thead>
            <tbody>
              {unfinished.map((i) => {
                const stop = stopPointOf(i);
                return (
                  <tr key={i.id}>
                    <Td>
                      <Link
                        className="underline underline-offset-4"
                        href={`/ops/interviews/${i.id}`}
                      >
                        {i.businessName ?? i.websiteHost}
                      </Link>
                    </Td>
                    <Td>{progressOf(i, now).replace("_", " ")}</Td>
                    <Td className="whitespace-nowrap">
                      {i.lastActiveAt.toISOString().slice(0, 10)}
                    </Td>
                    <Td className="text-right tabular-nums">
                      {stop.coveredCount} · {COVERAGE[stop.coveredCount]}
                    </Td>
                    <Td className="text-right tabular-nums">
                      {stop.messageCount}
                    </Td>
                    <Td>{i.lastLeft ? "last “left” event" : <None />}</Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Section>
    </OpsShell>
  );
};

export default OpsDashboard;
