import { reviewRound } from "@repo/ops/review";
import type { Round } from "@repo/ops/store";
import type { LineItem } from "@repo/scope";
import {
  Facts,
  hkd,
  Lines,
  None,
  Section,
  Table,
  Tag,
  Td,
  when,
} from "@/components/ops/ui";
import { PriceReviewForm } from "./price-review-form";
import { RoundAction } from "./round-action";

// One synthesis round as the reviewer reads it: the record check, the
// current-state map, every candidate with its scores and reasoning and the
// gate's verdict, the rejected list, the research sources, and the three
// options with full scopes (reviewer-only fields included), the price line
// by line and Sean's price reviews.

const Sub = ({
  title,
  children,
}: {
  readonly title: string;
  readonly children: React.ReactNode;
}) => (
  <div className="flex flex-col gap-2">
    <h4 className="label-caps">{title}</h4>
    {children}
  </div>
);

const Score = ({
  label,
  score,
}: {
  readonly label: string;
  readonly score: { score: number; reasoning: string };
}) => (
  <p className="text-sm">
    <span className="label-caps">{label}</span>{" "}
    <span className="font-mono">{score.score}/5</span> · {score.reasoning}
  </p>
);

const lineLabel = (item: LineItem): string => {
  switch (item.kind) {
    case "base":
      return "Base";
    case "includedMonths":
      return "First 2 months hosting included";
    case "connection":
      return `Connection: ${item.name} (${item.difficulty})`;
    case "dataSource":
      return `Data source: ${item.name}`;
    case "userRole":
      return `User role: ${item.name}`;
    case "channel":
      return `Channel: ${item.name}`;
    default:
      return "Item";
  }
};

const ext = { rel: "noopener noreferrer nofollow", target: "_blank" } as const;

const pct = (value: number) => `${Math.round(value * 1000) / 10}%`;

const signedHkd = (value: number) =>
  value > 0 ? `+${hkd(value)}` : hkd(value);

export const RoundView = ({
  round,
  chosenOptionId,
}: {
  readonly chosenOptionId: string | null;
  readonly round: Round;
}) => {
  const { synthesis, options, retries } = round;
  const review = reviewRound(synthesis);
  const flagged = review.candidates.filter((c) => c.flag);
  const rescope = synthesis.rescope;
  const id = `round-${synthesis.round}`;

  return (
    <Section
      aside={
        <span className="label-caps text-muted-foreground">
          {synthesis.status} · step {synthesis.currentStep} ·{" "}
          {synthesis.attempts}{" "}
          {synthesis.attempts === 1 ? "attempt" : "attempts"}
          {synthesis.error ? ` · error ${synthesis.error}` : ""}
        </span>
      }
      id={id}
      title={`Synthesis round ${synthesis.round}`}
    >
      <p className="text-muted-foreground text-sm">
        Created {when(synthesis.createdAt)} · completed{" "}
        {when(synthesis.completedAt)}
        {synthesis.notifiedAt ? ` · sent ${when(synthesis.notifiedAt)}` : ""}
      </p>

      {synthesis.status === "failed" ? (
        <div className="flex flex-col gap-2" data-testid="retry">
          <RoundAction
            conflict="That round isn't failed any more. Reload the page."
            label="Retry synthesis"
            path="/api/ops/synthesis/retry"
            synthesisId={synthesis.id}
          >
            Retry round {synthesis.round}? It goes back in the queue and resumes
            from its saved steps: finished steps aren't run (or paid for) again.
          </RoundAction>
        </div>
      ) : null}
      {synthesis.status === "complete" && !synthesis.notifiedAt ? (
        <div className="flex flex-col gap-2" data-testid="send">
          <p className="text-sm">
            The customer hasn't seen these proposals. Nothing reaches them until
            you send.
          </p>
          <RoundAction
            conflict="These proposals were already sent. Reload the page."
            label="Send proposals"
            path="/api/ops/synthesis/send"
            synthesisId={synthesis.id}
          >
            Send round {synthesis.round}? The customer gets an email with a link
            to the proposals. You can't take it back.
          </RoundAction>
        </div>
      ) : null}
      {retries.length > 0 ? (
        <Sub title={`Retries (${retries.length})`}>
          <Lines
            items={retries.map(
              (r) =>
                `${when(r.createdAt)} by ${r.operatorEmail}${r.previousError ? ` (was ${r.previousError})` : ""}`
            )}
          />
        </Sub>
      ) : null}

      {flagged.length > 0 ? (
        <div
          className="flex flex-col gap-1 border-accent border-l-4 pl-3 text-sm"
          data-testid="score-flags"
        >
          <p className="label-caps">Check these scores</p>
          <Lines items={flagged.map((c) => `${c.candidate.name}: ${c.flag}`)} />
        </div>
      ) : null}

      {rescope ? (
        <Sub title={`Rescoped from round ${rescope.fromRound}`}>
          <div data-testid="rescope">
            <Facts
              items={[
                [
                  "Objected to",
                  <Lines
                    items={rescope.objected.map(
                      (o) => `Option ${o.position}, ${o.name}: ${o.why}`
                    )}
                    key="o"
                  />,
                ],
                ["Wants instead", rescope.wants],
                [
                  "Kept unchanged",
                  <Lines
                    items={rescope.kept.map(
                      (k) =>
                        `${k.name} (option ${k.fromPosition} → ${k.position})`
                    )}
                    key="k"
                  />,
                ],
                ["Replaced", String(rescope.replaced)],
                ["Couldn't replace", String(rescope.unfilled)],
                ["Note to the user", rescope.note],
              ]}
            />
          </div>
        </Sub>
      ) : null}

      {review.check ? (
        <Sub title="Record check">
          <Facts
            items={[
              ["Mandate", review.check.mandate ? "yes" : "missing"],
              ["Number", review.check.number ? "yes" : "missing"],
              ["Systems", review.check.systems.join(", ") || null],
            ]}
          />
          <Lines items={review.check.gaps} />
        </Sub>
      ) : null}

      <Sub title="How things run today">
        {review.map ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {review.map.workflows.map((w) => (
              <div
                className="flex flex-col gap-2 border-border border-t pt-2 text-sm"
                key={w.name}
              >
                <p className="font-semibold">{w.name}</p>
                <ol className="list-decimal pl-5">
                  {w.stages.map((s, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: ordered stages.
                    <li key={i}>
                      {s.step}
                      {s.owner ? (
                        <span className="text-muted-foreground">
                          {" "}
                          · {s.owner}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ol>
                <Facts
                  items={[
                    [
                      "Time and money",
                      <Lines items={w.where_time_and_money_pile_up} key="t" />,
                    ],
                    ["Bottlenecks", <Lines items={w.bottlenecks} key="b" />],
                    [
                      "Not worth effort",
                      <Lines
                        items={w.not_worth_effort.map(
                          (n) => `${n.what}: ${n.why}`
                        )}
                        key="n"
                      />,
                    ],
                  ]}
                />
              </div>
            ))}
          </div>
        ) : (
          <None />
        )}
      </Sub>

      <Sub title={`Candidates (${review.candidates.length})`}>
        <div className="flex flex-col gap-3" data-testid="candidates">
          {review.candidates.map(
            ({ candidate, score, gate, rejection, flag }) => (
              <details
                className="border-border border-t pt-2"
                data-testid="candidate"
                key={candidate.id}
              >
                <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-mono text-muted-foreground text-xs">
                    {candidate.id}
                  </span>
                  <span className="font-semibold">{candidate.name}</span>
                  <Tag>{candidate.value_type.replace("_", " ")}</Tag>
                  {score ? (
                    <span className="font-mono text-xs">
                      I{score.impact.score} F{score.feasibility.score} T
                      {score.time.score} · G{score.grounding} A{score.adoption}
                    </span>
                  ) : null}
                  {gate ? (
                    <Tag tone="accent">gate: failed</Tag>
                  ) : (
                    <Tag>gate: passed</Tag>
                  )}
                  {rejection ? null : <Tag tone="ink">proposed</Tag>}
                  {flag ? <Tag tone="accent">check score</Tag> : null}
                </summary>
                <div className="flex flex-col gap-2 py-2 text-sm">
                  <Facts
                    items={[
                      ["Problem", candidate.problem],
                      ["Workflow", candidate.workflow],
                      ["Value number", candidate.value_number],
                      ["Helps decide", candidate.helps_decide ? "yes" : "no"],
                      ["Lives in", candidate.shape.lives_in],
                      ["Trigger", candidate.shape.trigger],
                      ["Output", candidate.shape.output],
                      ["Systems", candidate.systems.join(", ") || null],
                      ["Grounding", candidate.grounding],
                      ["Data assumptions", candidate.data_assumptions],
                      ["Gate", gate ?? "passed"],
                      ["Score check", flag],
                      ["Not proposed", rejection],
                    ]}
                  />
                  {score ? (
                    <div className="flex flex-col gap-1">
                      <Score label="Impact" score={score.impact} />
                      <Score label="Feasibility" score={score.feasibility} />
                      <Score label="Time" score={score.time} />
                      <Facts
                        items={[
                          ["Connections", score.feasibility_parts.connections],
                          [
                            "Data readiness",
                            score.feasibility_parts.data_readiness,
                          ],
                          [
                            "Staff change",
                            score.feasibility_parts.staff_change,
                          ],
                          ["Grounding", `${score.grounding}/5`],
                          ["Adoption", `${score.adoption}/5`],
                          ["Connections #", String(score.connections_count)],
                          [
                            "Weeks to result",
                            String(score.weeks_to_first_result),
                          ],
                          [
                            "Flags",
                            [
                              score.reads_screens && "reads screens",
                              score.logs_in_as_staff && "logs in as staff",
                              score.reads_mailbox && "reads a mailbox",
                              score.chat_outside_official_api &&
                                "chat outside official API",
                            ]
                              .filter(Boolean)
                              .join(", ") || "none",
                          ],
                        ]}
                      />
                    </div>
                  ) : (
                    <p className="text-muted-foreground">Not scored yet.</p>
                  )}
                </div>
              </details>
            )
          )}
          {review.candidates.length === 0 ? <None /> : null}
        </div>
      </Sub>

      <Sub title={`Rejected (${synthesis.rejectedCandidates.length})`}>
        <Lines
          items={synthesis.rejectedCandidates.map(
            (r) => `${r.name}: ${r.reason}`
          )}
        />
      </Sub>

      <Sub title={`Research sources (${review.research.length} systems)`}>
        <div className="flex flex-col gap-3" data-testid="research">
          {review.research.map((r) => (
            <div
              className="flex flex-col gap-1 border-border border-t pt-2 text-sm"
              key={r.system}
            >
              <p>
                <span className="font-semibold">{r.system}</span>{" "}
                {r.documented ? (
                  <Tag>documented</Tag>
                ) : (
                  <Tag tone="accent">not documented</Tag>
                )}{" "}
                <Tag>{r.difficulty}</Tag>
              </p>
              <Facts
                items={[
                  ["Method", r.method],
                  ["Plan tier", r.plan_tier],
                  ["Notes", r.notes || null],
                  ["Queries", <Lines items={r.queries} key="q" />],
                ]}
              />
              <ul className="flex flex-col gap-1">
                {r.sources.map((s) => (
                  <li key={s.url}>
                    <a
                      className="break-all underline underline-offset-4"
                      data-testid="source-link"
                      href={s.url}
                      {...ext}
                    >
                      {s.title}
                    </a>
                    <span className="text-muted-foreground"> · {s.url}</span>
                    <div className="text-muted-foreground">{s.shows}</div>
                  </li>
                ))}
                {r.sources.length === 0 ? <None /> : null}
              </ul>
            </div>
          ))}
          {review.research.length === 0 ? <None /> : null}
        </div>
      </Sub>

      <Sub title="Options">
        {options.length === 0 ? <None /> : null}
        <div className="flex flex-col gap-8">
          {options.map((option) => {
            const s = option.scope;
            const latest = option.reviews[0];
            return (
              <article
                className="flex flex-col gap-4 border-foreground border-t-2 pt-3"
                data-option-id={option.id}
                data-testid="ops-option"
                key={option.id}
              >
                <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="label-caps">Option {option.position}</span>
                  <h5 className="font-semibold text-xl">{s.name}</h5>
                  {option.isPick ? <Tag tone="accent">Roald's pick</Tag> : null}
                  {option.carriedFrom ? (
                    <Tag>kept unchanged, stored price</Tag>
                  ) : null}
                  {chosenOptionId === option.id ? (
                    <Tag tone="ink">chosen</Tag>
                  ) : null}
                </header>
                {option.pickReason ? (
                  <p className="text-sm">
                    <span className="label-caps">Why the pick</span>{" "}
                    {option.pickReason}
                  </p>
                ) : null}
                <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
                  <div className="flex flex-col gap-3 text-sm">
                    <Facts
                      items={[
                        ["What it does", s.whatItDoes],
                        ["What it changes", s.whatItChanges],
                        ["Delivery", s.deliveryDate],
                        ["Trial", `${s.trial.days} days · ${s.trial.reason}`],
                        ["Channels", s.pricingInputs.channels.join(", ")],
                        [
                          "User roles",
                          <Lines
                            items={s.pricingInputs.userRoles.map(
                              (r) => `${r.name}: ${r.description}`
                            )}
                            key="r"
                          />,
                        ],
                        [
                          "Data sources",
                          <Lines
                            items={s.pricingInputs.dataSources.map(
                              (d) => `${d.name}: ${d.description}`
                            )}
                            key="d"
                          />,
                        ],
                        [
                          "Sample files",
                          <Lines
                            items={s.sampleFiles.map(
                              (f) => `${f.name}: ${f.description}`
                            )}
                            key="f"
                          />,
                        ],
                        [
                          "Checks",
                          <Lines
                            items={s.checks.map(
                              (c) =>
                                `${c.description} (assumes: ${c.assumption})`
                            )}
                            key="c"
                          />,
                        ],
                        ["Won't do", <Lines items={s.wontDo} key="w" />],
                      ]}
                    />
                    <div className="flex flex-col gap-1">
                      <span className="label-caps">Connections</span>
                      {s.pricingInputs.connections.length === 0 ? (
                        <None />
                      ) : null}
                      {s.pricingInputs.connections.map((c) => (
                        <div
                          className="border-border border-l-2 pl-2"
                          key={c.system}
                        >
                          <p>
                            <span className="font-semibold">{c.system}</span> ·{" "}
                            {c.method} · {c.planTier} ·{" "}
                            <Tag>{c.difficulty}</Tag>
                          </p>
                          <p className="text-muted-foreground">{c.purpose}</p>
                          <ul>
                            {c.sourceUrls.map((url) => (
                              <li key={url}>
                                <a
                                  className="break-all underline underline-offset-4"
                                  href={url}
                                  {...ext}
                                >
                                  {url}
                                </a>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                    <div
                      className="flex flex-col gap-1 border-accent border-l-2 pl-3"
                      data-testid="reviewer-only"
                    >
                      <span className="label-caps text-accent">
                        Reviewer only
                      </span>
                      <Score label="Impact" score={s.review.scores.impact} />
                      <Score
                        label="Feasibility"
                        score={s.review.scores.feasibility}
                      />
                      <Score label="Time" score={s.review.scores.time} />
                      <Facts
                        items={[
                          ["Value type", s.review.valueType.replace("_", " ")],
                          ["Measure", s.review.metric.measure],
                          ["Baseline", s.review.metric.baseline],
                          ["Expected", s.review.metric.expected],
                        ]}
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-4">
                    <div
                      className="flex flex-col gap-1"
                      data-testid="price-breakdown"
                    >
                      <span className="label-caps">
                        Price · config {option.pricingConfigVersion}
                      </span>
                      <Table>
                        <tbody>
                          {option.price.breakdown.map((item, i) => (
                            // biome-ignore lint/suspicious/noArrayIndexKey: priced lines in order.
                            <tr key={i}>
                              <Td>{lineLabel(item)}</Td>
                              <Td className="text-right font-mono tabular-nums">
                                {hkd(item.amount)}
                              </Td>
                            </tr>
                          ))}
                          <tr>
                            <Td>Subtotal</Td>
                            <Td className="text-right font-mono tabular-nums">
                              {hkd(option.price.subtotal)}
                            </Td>
                          </tr>
                          <tr className="font-semibold">
                            <Td>Original price (rounded)</Td>
                            <Td className="text-right font-mono tabular-nums">
                              {hkd(option.originalPrice)}
                            </Td>
                          </tr>
                          <tr>
                            <Td>
                              Launch price ({pct(option.price.discountRate)}{" "}
                              off)
                            </Td>
                            <Td className="text-right font-mono tabular-nums">
                              {hkd(option.launchPrice)}
                            </Td>
                          </tr>
                          <tr>
                            <Td>Monthly, introductory / standard</Td>
                            <Td className="text-right font-mono tabular-nums">
                              {hkd(option.monthlyFeeIntroductory)} /{" "}
                              {hkd(option.monthlyFeeStandard)}
                            </Td>
                          </tr>
                          <tr>
                            <Td>Code export fee</Td>
                            <Td className="text-right font-mono tabular-nums">
                              {hkd(option.price.exportFee)}
                            </Td>
                          </tr>
                          <tr>
                            <Td>Over the cap</Td>
                            <Td className="text-right">
                              {option.price.outOfBounds ? "yes" : "no"}
                            </Td>
                          </tr>
                        </tbody>
                      </Table>
                    </div>

                    <div
                      className="flex flex-col gap-2"
                      data-testid="price-reviews"
                    >
                      <span className="label-caps">Calibration</span>
                      {latest ? (
                        <dl className="grid grid-cols-3 gap-2 text-sm">
                          <div>
                            <dt className="label-caps text-muted-foreground">
                              Formula
                            </dt>
                            <dd className="font-mono tabular-nums">
                              {hkd(option.originalPrice)}
                            </dd>
                          </div>
                          <div>
                            <dt className="label-caps text-muted-foreground">
                              Real cost
                            </dt>
                            <dd
                              className="font-mono tabular-nums"
                              data-testid="real-cost"
                            >
                              {hkd(latest.realCostHkd)}
                            </dd>
                          </div>
                          <div>
                            <dt className="label-caps text-muted-foreground">
                              Difference
                            </dt>
                            <dd
                              className="font-mono tabular-nums"
                              data-testid="price-difference"
                            >
                              {signedHkd(
                                latest.realCostHkd - option.originalPrice
                              )}{" "}
                              (
                              {pct(
                                (latest.realCostHkd - option.originalPrice) /
                                  option.originalPrice
                              )}
                              )
                            </dd>
                          </div>
                        </dl>
                      ) : (
                        <p className="text-muted-foreground text-sm">
                          No price review yet.
                        </p>
                      )}
                      {option.reviews.length > 0 ? (
                        <ul className="flex flex-col gap-1 text-sm">
                          {option.reviews.map((r) => (
                            <li
                              className="border-border border-t pt-1"
                              key={r.id}
                            >
                              <span className="font-mono tabular-nums">
                                {hkd(r.realCostHkd)}
                              </span>{" "}
                              <span className="text-muted-foreground">
                                · {r.operatorEmail} · {when(r.createdAt)}
                              </span>
                              <p className="whitespace-pre-wrap">{r.note}</p>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      <PriceReviewForm
                        optionId={option.id}
                        optionName={s.name}
                      />
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </Sub>
    </Section>
  );
};
