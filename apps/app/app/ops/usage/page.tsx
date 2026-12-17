import { logOps, requireOperator } from "@repo/ops/access";
import { opsStore } from "@repo/ops/server";
import { median } from "@repo/ops/stats";
import Link from "next/link";
import {
  int,
  None,
  OpsShell,
  opsMetadata,
  Section,
  Stat,
  StatGrid,
  Table,
  Td,
  Th,
  usd,
  when,
} from "@/components/ops/ui";

// Model and search usage: totals by purpose and by day, the cost of each
// finished interview against the plan's US$3-10 guess, and any reply served
// by a different model or provider than requested. Operator only; never
// cached.
export const dynamic = "force-dynamic";
export const metadata = opsMetadata("Usage");

/** The plan's guess at what one interview costs, model and search. */
const PLAN_GUESS = { low: 3, high: 10 };

const UsagePage = async () => {
  const operator = await requireOperator();
  logOps(operator, "view", { page: "usage" });
  const u = await opsStore().usage();
  const perInterview = u.costPerFinished.map(
    (c) => c.modelCostUsd + c.searchCostUsd
  );
  const mean =
    perInterview.length > 0
      ? perInterview.reduce((a, b) => a + b, 0) / perInterview.length
      : null;
  const mid = median(perInterview);
  const modelTotal = u.modelByPurpose.reduce((t, r) => t + r.costUsd, 0);
  const searchTotal = u.searchByPurpose.reduce((t, r) => t + r.costUsd, 0);

  return (
    <OpsShell current="/ops/usage" label="Model and search" title="Usage">
      <Section id="per-interview" title="Cost per finished interview">
        <StatGrid>
          <Stat
            label="Mean"
            note={`Plan's guess: US$${PLAN_GUESS.low}–${PLAN_GUESS.high}`}
            testId="cost-mean"
            value={mean === null ? "—" : usd(mean)}
          />
          <Stat label="Median" value={mid === null ? "—" : usd(mid)} />
          <Stat label="Finished" value={int(perInterview.length)} />
          <Stat label="All model cost" value={usd(modelTotal)} />
          <Stat label="All search cost" value={usd(searchTotal)} />
          <Stat label="Served mismatches" value={int(u.mismatches.length)} />
        </StatGrid>
        <p className="max-w-prose text-muted-foreground text-sm">
          An interview's cost is every model call and search made for it: its
          turns, record updates, website read and “Not right?” follow-ups, and
          every synthesis round. Model costs are OpenRouter's reported cost (or
          the policy's fallback prices); search costs are estimates from
          Parallel's published prices.
        </p>
        {u.costPerFinished.length === 0 ? (
          <None />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Interview</Th>
                <Th>Finished</Th>
                <Th className="text-right">Model calls</Th>
                <Th className="text-right">Model</Th>
                <Th className="text-right">Searches</Th>
                <Th className="text-right">Search</Th>
                <Th className="text-right">Total</Th>
              </tr>
            </thead>
            <tbody>
              {u.costPerFinished.map((c) => (
                <tr key={c.interviewId}>
                  <Td>
                    <Link
                      className="underline underline-offset-4"
                      href={`/ops/interviews/${c.interviewId}`}
                    >
                      {c.websiteHost}
                    </Link>
                  </Td>
                  <Td className="whitespace-nowrap">{when(c.completedAt)}</Td>
                  <Td className="text-right tabular-nums">{c.modelCalls}</Td>
                  <Td className="text-right tabular-nums">
                    {usd(c.modelCostUsd, 4)}
                  </Td>
                  <Td className="text-right tabular-nums">{c.searches}</Td>
                  <Td className="text-right tabular-nums">
                    {usd(c.searchCostUsd, 4)}
                  </Td>
                  <Td className="text-right font-semibold tabular-nums">
                    {usd(c.modelCostUsd + c.searchCostUsd, 4)}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Section>

      <div className="grid gap-8 lg:grid-cols-2">
        <Section id="model-purpose" title="Model calls by purpose">
          {u.modelByPurpose.length === 0 ? (
            <None />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Purpose</Th>
                  <Th className="text-right">Calls</Th>
                  <Th className="text-right">Failed</Th>
                  <Th className="text-right">Tokens in / out</Th>
                  <Th className="text-right">Cost</Th>
                </tr>
              </thead>
              <tbody>
                {u.modelByPurpose.map((r) => (
                  <tr key={r.purpose}>
                    <Td>{r.purpose}</Td>
                    <Td className="text-right tabular-nums">{int(r.calls)}</Td>
                    <Td className="text-right tabular-nums">{int(r.failed)}</Td>
                    <Td className="whitespace-nowrap text-right tabular-nums">
                      {int(r.promptTokens)} / {int(r.completionTokens)}
                    </Td>
                    <Td className="text-right tabular-nums">
                      {usd(r.costUsd, 4)}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Section>

        <Section id="search-purpose" title="Searches by purpose">
          {u.searchByPurpose.length === 0 ? (
            <None />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Purpose</Th>
                  <Th className="text-right">Searches</Th>
                  <Th className="text-right">Failed</Th>
                  <Th className="text-right">Results</Th>
                  <Th className="text-right">Cost</Th>
                </tr>
              </thead>
              <tbody>
                {u.searchByPurpose.map((r) => (
                  <tr key={r.purpose}>
                    <Td>{r.purpose}</Td>
                    <Td className="text-right tabular-nums">
                      {int(r.searches)}
                    </Td>
                    <Td className="text-right tabular-nums">{int(r.failed)}</Td>
                    <Td className="text-right tabular-nums">
                      {int(r.results)}
                    </Td>
                    <Td className="text-right tabular-nums">
                      {usd(r.costUsd, 4)}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Section>

        <DayTable
          id="model-day"
          rows={u.modelByDay}
          title="Model calls by day (HK time)"
          unit="Calls"
        />
        <DayTable
          id="search-day"
          rows={u.searchByDay}
          title="Searches by day (HK time)"
          unit="Searches"
        />
      </div>

      <Section id="mismatches" title="Served-model mismatches">
        {u.mismatches.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            None: every reply came from the model and provider requested.
          </p>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>When</Th>
                <Th>Purpose</Th>
                <Th>Requested</Th>
                <Th>Served</Th>
                <Th>Provider</Th>
                <Th>Outcome</Th>
              </tr>
            </thead>
            <tbody>
              {u.mismatches.map((m) => (
                <tr key={`${m.createdAt.toISOString()}-${m.purpose}`}>
                  <Td className="whitespace-nowrap">{when(m.createdAt)}</Td>
                  <Td>{m.purpose}</Td>
                  <Td className="font-mono text-xs">{m.requestedModel}</Td>
                  <Td className="font-mono text-xs">{m.servedModel ?? "—"}</Td>
                  <Td>{m.servedProvider ?? "—"}</Td>
                  <Td>{m.error}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Section>
    </OpsShell>
  );
};

const DayTable = ({
  id,
  rows,
  title,
  unit,
}: {
  readonly id: string;
  readonly rows: { calls: number; costUsd: number; day: string }[];
  readonly title: string;
  readonly unit: string;
}) => (
  <Section id={id} title={title}>
    {rows.length === 0 ? (
      <None />
    ) : (
      <Table>
        <thead>
          <tr>
            <Th>Day</Th>
            <Th className="text-right">{unit}</Th>
            <Th className="text-right">Cost</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.day}>
              <Td className="whitespace-nowrap">{r.day}</Td>
              <Td className="text-right tabular-nums">{int(r.calls)}</Td>
              <Td className="text-right tabular-nums">{usd(r.costUsd, 4)}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    )}
  </Section>
);

export default UsagePage;
