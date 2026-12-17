import { logOps, requireOperator } from "@repo/ops/access";
import { opsStore } from "@repo/ops/server";
import { activeMinutes, isPaid, progressOf } from "@repo/ops/stats";
import type { InterviewSummary } from "@repo/ops/store";
import Link from "next/link";
import {
  None,
  OpsShell,
  opsMetadata,
  roleLabel,
  STAFF,
  Table,
  Tag,
  Td,
  Th,
  when,
} from "@/components/ops/ui";

// Every interview, newest first. Operator only; never cached.
export const dynamic = "force-dynamic";
export const metadata = opsMetadata("Interviews");

const InterviewsPage = async () => {
  const operator = await requireOperator();
  logOps(operator, "view", { page: "interviews" });
  const interviews = await opsStore().listInterviews();
  const now = new Date();

  return (
    <OpsShell
      current="/ops/interviews"
      label={`${interviews.length} interviews`}
      title="Interviews"
    >
      {interviews.length === 0 ? (
        <p className="text-muted-foreground">No interviews yet.</p>
      ) : (
        <Table data-testid="interviews">
          <thead>
            <tr>
              <Th>Business</Th>
              <Th>Role</Th>
              <Th>Staff</Th>
              <Th>Status</Th>
              <Th>Started</Th>
              <Th className="text-right">Active</Th>
              <Th className="text-right">Covered</Th>
              <Th className="text-right">Msgs</Th>
              <Th>WA / WeChat</Th>
              <Th>Synthesis</Th>
              <Th>Choice</Th>
            </tr>
          </thead>
          <tbody>
            {interviews.map((i) => (
              <Row interview={i} key={i.id} now={now} />
            ))}
          </tbody>
        </Table>
      )}
    </OpsShell>
  );
};

const Row = ({
  interview: i,
  now,
}: {
  readonly interview: InterviewSummary;
  readonly now: Date;
}) => (
  <tr data-testid="interview-row">
    <Td>
      <Link
        className="font-medium underline underline-offset-4"
        href={`/ops/interviews/${i.id}`}
      >
        {i.businessName ?? "(deleted)"}
      </Link>
      <div className="text-muted-foreground text-xs">{i.websiteHost}</div>
    </Td>
    <Td>{roleLabel(i.role, i.roleOther)}</Td>
    <Td className="whitespace-nowrap">
      {i.staffCount ? STAFF[i.staffCount] : <None />}
    </Td>
    <Td className="whitespace-nowrap">
      {progressOf(i, now).replace("_", " ")}
      {i.status === "reading_website" ? (
        <div className="text-muted-foreground text-xs">reading website</div>
      ) : null}
    </Td>
    <Td className="whitespace-nowrap">{when(i.startedAt)}</Td>
    <Td className="whitespace-nowrap text-right tabular-nums">
      {activeMinutes(i.activeSeconds)} min
    </Td>
    <Td className="text-right tabular-nums">{i.coveredCount}/5</Td>
    <Td className="text-right tabular-nums">{i.messageCount}</Td>
    <Td>{i.needsWhatsappOrWechat ? <Tag tone="accent">Yes</Tag> : "No"}</Td>
    <Td className="whitespace-nowrap">
      {i.latestSynthesis ? (
        <>
          {i.latestSynthesis.status}
          <div className="text-muted-foreground text-xs">
            {i.rounds} {i.rounds === 1 ? "round" : "rounds"}
          </div>
        </>
      ) : (
        <None />
      )}
    </Td>
    <Td>
      {i.choice ? (
        <>
          <span>{i.choice.optionName}</span>{" "}
          <Tag tone={isPaid(i.choice) ? "ink" : "plain"}>
            {isPaid(i.choice) ? "paid" : i.choice.status}
          </Tag>
        </>
      ) : (
        <None />
      )}
    </Td>
  </tr>
);

export default InterviewsPage;
