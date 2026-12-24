import { isPaid } from "@repo/ops/stats";
import type { InterviewDetail } from "@repo/ops/store";
import { invoiceNumberOf } from "@repo/synthesis/view";
import {
  Facts,
  hkd,
  int,
  Section,
  Table,
  Tag,
  Td,
  Th,
  usd,
  when,
} from "@/components/ops/ui";
import { ChoiceActions } from "./choice-actions";

const MARK_LABEL: Record<string, string> = {
  mark_invoiced: "marked invoiced",
  undo_invoiced: "undid invoiced",
  mark_paid: "marked deposit paid",
  undo_paid: "undid paid",
};

const ChoiceDetailsBody = ({
  choice,
  chosen,
  chosenRound,
  interviewId,
}: {
  readonly choice: NonNullable<InterviewDetail["choice"]>;
  readonly chosen: InterviewDetail["rounds"][number]["options"][number];
  readonly chosenRound: number | undefined;
  readonly interviewId: string;
}) => {
  const paid = isPaid(choice);
  return (
    <div className="flex flex-col gap-4">
      <p>
        <span className="font-semibold">{chosen.scope.name}</span>{" "}
        <span className="text-muted-foreground">
          (round {chosenRound}, option {chosen.position}) · chosen{" "}
          {when(choice.chosenAt)} · launch price {hkd(chosen.launchPrice)} ·
          original {hkd(chosen.originalPrice)}
        </span>
      </p>
      <div
        className="flex flex-wrap items-center gap-2"
        data-testid="choice-status"
      >
        <Tag tone={choice.status === "invoiced" ? "ink" : "plain"}>
          {choice.status === "invoiced" ? "invoiced" : "not invoiced"}
        </Tag>
        <Tag tone={paid ? "ink" : "plain"}>
          {paid ? "deposit paid" : "deposit not paid"}
        </Tag>
        {choice.depositReportedAt && !paid ? (
          <Tag tone="accent">transfer reported by user</Tag>
        ) : null}
      </div>
      <Facts
        items={[
          ["Invoice ref", invoiceNumberOf(choice.id)],
          [
            "Transfer reported",
            choice.depositReportedAt ? when(choice.depositReportedAt) : null,
          ],
          ["Payer phone", choice.depositPayerPhone],
          ["Transfer note", choice.depositReferenceNote],
          [
            "Invoiced",
            choice.invoicedAt
              ? `${when(choice.invoicedAt)} by ${choice.invoicedBy}`
              : null,
          ],
          [
            "Paid",
            choice.paidAt ? `${when(choice.paidAt)} by ${choice.paidBy}` : null,
          ],
        ]}
      />
      <ChoiceActions
        interviewId={interviewId}
        invoiced={choice.status === "invoiced"}
        paid={paid}
      />
      {choice.marks.length > 0 ? (
        <details className="text-sm">
          <summary className="label-caps cursor-pointer">
            History ({choice.marks.length})
          </summary>
          <ul className="mt-1">
            {choice.marks.map((m) => (
              <li key={`${m.action}-${m.createdAt.toISOString()}`}>
                {when(m.createdAt)} · {m.operatorEmail} {MARK_LABEL[m.action]}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
};

/** The user's choice, with Sean's invoice and payment marks. */
export const ChoiceSection = ({
  detail,
}: {
  readonly detail: InterviewDetail;
}) => {
  const { choice, rounds, interview } = detail;
  const chosen = choice
    ? rounds.flatMap((r) => r.options).find((o) => o.id === choice.optionId)
    : undefined;
  const chosenRound = chosen
    ? rounds.find((r) => r.options.includes(chosen))?.synthesis.round
    : undefined;
  return (
    <Section id="choice" title="Choice">
      {choice && chosen ? (
        <ChoiceDetailsBody
          choice={choice}
          chosen={chosen}
          chosenRound={chosenRound}
          interviewId={interview.id}
        />
      ) : (
        <p className="text-muted-foreground">No choice yet.</p>
      )}
    </Section>
  );
};

/** Model calls and searches made for this interview. */
export const UsageSection = ({
  detail,
}: {
  readonly detail: InterviewDetail;
}) => {
  const modelTotals = detail.modelUsage.reduce(
    (t, u) => ({
      calls: t.calls + u.calls,
      prompt: t.prompt + u.promptTokens,
      completion: t.completion + u.completionTokens,
      cost: t.cost + u.costUsd,
    }),
    { calls: 0, prompt: 0, completion: 0, cost: 0 }
  );
  const searchTotals = detail.searchUsage.reduce(
    (t, s) => ({ searches: t.searches + s.searches, cost: t.cost + s.costUsd }),
    { searches: 0, cost: 0 }
  );
  return (
    <Section id="usage" title="Usage">
      <p className="text-sm">
        {int(modelTotals.calls)} model calls · {int(modelTotals.prompt)} prompt
        + {int(modelTotals.completion)} completion tokens ·{" "}
        {usd(modelTotals.cost, 4)} · {int(searchTotals.searches)} searches ·{" "}
        {usd(searchTotals.cost, 4)} ·{" "}
        <strong>total {usd(modelTotals.cost + searchTotals.cost, 4)}</strong>
      </p>
      <Table>
        <thead>
          <tr>
            <Th>Model purpose</Th>
            <Th className="text-right">Calls</Th>
            <Th className="text-right">Failed</Th>
            <Th className="text-right">Prompt</Th>
            <Th className="text-right">Completion</Th>
            <Th className="text-right">Cost</Th>
          </tr>
        </thead>
        <tbody>
          {detail.modelUsage.map((u) => (
            <tr key={u.purpose}>
              <Td>{u.purpose}</Td>
              <Td className="text-right tabular-nums">{u.calls}</Td>
              <Td className="text-right tabular-nums">{u.failed}</Td>
              <Td className="text-right tabular-nums">{int(u.promptTokens)}</Td>
              <Td className="text-right tabular-nums">
                {int(u.completionTokens)}
              </Td>
              <Td className="text-right tabular-nums">{usd(u.costUsd, 4)}</Td>
            </tr>
          ))}
          {detail.searchUsage.map((s) => (
            <tr key={`search-${s.purpose}`}>
              <Td>search: {s.purpose}</Td>
              <Td className="text-right tabular-nums">{s.searches}</Td>
              <Td className="text-right tabular-nums">{s.failed}</Td>
              <Td className="text-right tabular-nums" colSpan={2}>
                {s.results} results
              </Td>
              <Td className="text-right tabular-nums">{usd(s.costUsd, 4)}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Section>
  );
};
