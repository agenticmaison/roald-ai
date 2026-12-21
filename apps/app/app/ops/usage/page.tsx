import { logOps, requireOperator } from "@repo/ops/access";
import { opsStore } from "@repo/ops/server";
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

// Model usage: totals by purpose and by day, and the model cost of each
// finished interview. Operator only; never cached.
export const dynamic = "force-dynamic";
export const metadata = opsMetadata("Usage");

const UsagePage = async () => {
  const operator = await requireOperator();
  logOps(operator, "view", { page: "usage" });
  const u = await opsStore().usage();
  const perInterview = u.costPerFinished.map((c) => c.modelCostUsd);
  const mean =
    perInterview.length > 0
      ? perInterview.reduce((a, b) => a + b, 0) / perInterview.length
      : null;
  const modelTotal = u.modelByPurpose.reduce((t, r) => t + r.costUsd, 0);

  return (
    <OpsShell current="/ops/usage" label="Model" title="Usage">
      <Section id="per-interview" title="Cost per finished interview">
        <StatGrid>
          <Stat
            label="Mean"
            testId="cost-mean"
            value={mean === null ? "—" : usd(mean)}
          />
          <Stat label="Finished" value={int(perInterview.length)} />
          <Stat label="All model cost" value={usd(modelTotal)} />
        </StatGrid>
        <p className="max-w-prose text-muted-foreground text-sm">
          An interview's cost is every model call made for it: preparation,
          turns, record updates, website read, “Not right?” follow-ups, and
          every synthesis round. Costs are OpenRouter's reported cost (or the
          policy's fallback prices).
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
                <Th className="text-right">Cost</Th>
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
                  <Td className="text-right font-semibold tabular-nums">
                    {usd(c.modelCostUsd, 4)}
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

        <Section id="model-day" title="Model calls by day (HK time)">
          {u.modelByDay.length === 0 ? (
            <None />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Day</Th>
                  <Th className="text-right">Calls</Th>
                  <Th className="text-right">Cost</Th>
                </tr>
              </thead>
              <tbody>
                {u.modelByDay.map((r) => (
                  <tr key={r.day}>
                    <Td className="whitespace-nowrap">{r.day}</Td>
                    <Td className="text-right tabular-nums">{int(r.calls)}</Td>
                    <Td className="text-right tabular-nums">
                      {usd(r.costUsd, 4)}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Section>
      </div>
    </OpsShell>
  );
};

export default UsagePage;
