import type { InterviewRecord } from "@repo/interview/record";
import { Facts, Lines, None, Table, Td, Th } from "@/components/ops/ui";

// The structured interview record, everything in it, for the reviewer.

const Sub = ({
  title,
  children,
}: {
  readonly title: string;
  readonly children: React.ReactNode;
}) => (
  <div className="flex flex-col gap-2">
    <h3 className="label-caps">{title}</h3>
    {children}
  </div>
);

export const RecordView = ({
  record,
}: {
  readonly record: InterviewRecord | null;
}) => {
  if (!record) {
    return <p className="text-muted-foreground text-sm">No record yet.</p>;
  }
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Sub title="Mandate">
          <Facts
            items={[
              ["In their words", record.mandate.in_their_words],
              [
                "Pain or opportunity",
                record.mandate.biggest_pain_or_opportunity,
              ],
              ["A win looks like", record.mandate.what_a_win_looks_like],
              ["Evidence", record.mandate.evidence],
            ]}
          />
        </Sub>
        <Sub title="Owner view (department heads)">
          <Facts
            items={[
              ["Owner wants", record.mandate.owner_view],
              ["Gap between views", record.mandate.gap_between_views],
            ]}
          />
        </Sub>
        <Sub title="The number">
          <Facts
            items={[
              ["Kind", record.number.kind?.replace("_", " ") ?? null],
              ["As stated", record.number.value_as_stated],
              ["Counts", record.number.label],
            ]}
          />
        </Sub>
        <Sub title="Coverage and flags">
          <Facts
            items={[
              ...Object.entries(record.coverage).map(
                ([key, value]) =>
                  [key.replace("_", " "), value ? "yes" : "no"] as [
                    string,
                    string,
                  ]
              ),
              [
                "WhatsApp / WeChat need",
                record.needs_whatsapp_or_wechat ? "yes" : "no",
              ],
            ]}
          />
        </Sub>
      </div>

      <Sub title={`Workflows (${record.workflows.length})`}>
        {record.workflows.length === 0 ? <None /> : null}
        <div className="grid gap-4 lg:grid-cols-2">
          {record.workflows.map((w) => (
            <div
              className="flex flex-col gap-2 border-border border-t pt-2"
              key={w.name}
            >
              <p className="font-semibold">{w.name}</p>
              <ol className="list-decimal pl-5 text-sm">
                {w.stages.map((s, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: stages are ordered text.
                  <li key={i}>
                    {s.step}
                    {s.owner ? (
                      <span className="text-muted-foreground">
                        {" "}
                        · {s.owner}
                      </span>
                    ) : null}
                    {s.hands_to ? (
                      <span className="text-muted-foreground">
                        {" "}
                        → {s.hands_to}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ol>
              <Facts
                items={[
                  ["Area", w.area],
                  ["Who starts it", w.who_starts_it],
                  ["Exceptions go", w.where_exceptions_go],
                  ["Done looks like", w.what_done_looks_like],
                  ["Time and money", w.where_time_and_money_pile_up],
                  ["Systems", w.systems_touched.join(", ") || null],
                  ["Data", w.data_location_and_form],
                  ["Would use a build", w.who_would_use_a_build],
                  ["Channel", w.channel],
                  ["How often", w.how_often],
                ]}
              />
            </div>
          ))}
        </div>
      </Sub>

      <Sub title={`Decisions (${record.decisions.length})`}>
        {record.decisions.length === 0 ? (
          <None />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Role</Th>
                <Th>Decision</Th>
                <Th>Information used</Th>
                <Th>By feel</Th>
                <Th>Found out too late</Th>
                <Th>Lacking</Th>
              </tr>
            </thead>
            <tbody>
              {record.decisions.map((d, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: record rows have no id.
                <tr key={i}>
                  <Td>{d.role}</Td>
                  <Td>{d.decision}</Td>
                  <Td>{d.information_used ?? <None />}</Td>
                  <Td>{d.decided_by_feel ?? <None />}</Td>
                  <Td>{d.found_out_too_late ?? <None />}</Td>
                  <Td>{d.information_lacking ?? <None />}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Sub>

      <div className="grid gap-6 lg:grid-cols-2">
        <Sub title={`Terms (${record.terms.length})`}>
          <Facts items={record.terms.map((t) => [t.term, t.meaning])} />
          {record.terms.length === 0 ? <None /> : null}
        </Sub>
        <Sub title={`Systems (${record.systems.length})`}>
          <Lines
            items={record.systems.map(
              (s) =>
                `${s.name}${s.plan_or_edition ? ` (${s.plan_or_edition})` : ""}${s.used_for ? `: ${s.used_for}` : ""}`
            )}
          />
        </Sub>
        <Sub title={`Data (${record.data.length})`}>
          <Lines
            items={record.data.map((d) =>
              [d.what, d.where, d.form].filter(Boolean).join(" · ")
            )}
          />
        </Sub>
        <Sub title={`Channels (${record.channels.length})`}>
          <Lines
            items={record.channels.map(
              (c) => `${c.name}${c.used_for ? `: ${c.used_for}` : ""}`
            )}
          />
        </Sub>
        <Sub title={`Gaps (${record.gaps.length})`}>
          <Lines
            items={record.gaps.map((g) => `${g.topic}: ${g.needed_from_user}`)}
          />
        </Sub>
        <Sub title={`Contradictions (${record.contradictions.length})`}>
          <Lines
            items={record.contradictions.map(
              (c) =>
                `${c.statement} ↔ ${c.conflicts_with} (${c.settled ? "settled" : "open"})`
            )}
          />
        </Sub>
        <Sub title="Opportunities they didn't name">
          <Lines items={record.unnamed_opportunities} />
        </Sub>
      </div>
    </div>
  );
};
