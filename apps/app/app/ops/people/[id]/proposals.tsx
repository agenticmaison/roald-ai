import { Button } from "@repo/design-system/components/ui/button";
import type { PersonDetail } from "@repo/ops/people";
import { dayOf, timeOf } from "@repo/ops/when";
import { offerPrice } from "@repo/proposals/content";
import type { Proposals } from "@repo/proposals/store";
import { formatHkd } from "@repo/scope";
import Link from "next/link";
import { TEXT_LINK } from "@/components/auth-shell";
import { BuildIcon } from "@/components/proposals/build-icon";
import { MakeProposals } from "./make-proposals";
import { PersonSection } from "./section";

const hkd = (amount: number) => formatHkd(amount, "en");

/** Someone's proposals: how to make them, then the draft, then what we sent. */
export const ProposalsSection = ({
  now,
  person,
  proposals,
  uploading,
}: {
  readonly now: Date;
  readonly person: PersonDetail;
  readonly proposals: Proposals | null;
  /** Sean chose to upload another file over the draft. */
  readonly uploading: boolean;
}) => {
  const page = `/ops/people/${person.id}`;
  if (!proposals || (uploading && !proposals.sentAt)) {
    return person.interviewId ? (
      <PersonSection
        action={
          proposals ? (
            <Link className={TEXT_LINK} href={page}>
              Keep the draft
            </Link>
          ) : null
        }
        title="Make the proposals"
      >
        <MakeProposals
          interviewId={person.interviewId}
          personId={person.id}
          replaces={proposals !== null}
        />
      </PersonSection>
    ) : null;
  }
  const { savedAt, sentAt, shown } = proposals;
  const them = person.contactName?.split(" ")[0] ?? "They";
  return (
    <PersonSection
      action={
        sentAt ? (
          <Button asChild variant="outline">
            <a href={`${page}/preview`} rel="noreferrer" target="_blank">
              See their page
            </a>
          </Button>
        ) : (
          <div className="flex items-center gap-7">
            <Link className={TEXT_LINK} href={`${page}?upload=1`}>
              Upload another file
            </Link>
            <Button asChild>
              <Link href={`${page}/proposals`}>Check and send</Link>
            </Button>
          </div>
        )
      }
      title="Proposals"
    >
      {sentAt ? null : (
        <p className="mt-5 text-muted-foreground">
          Draft saved {dayOf(savedAt, now)} at {timeOf(savedAt)}. {them} can’t
          see it yet. Uploading another file replaces it.
        </p>
      )}
      <ul className="mt-7 grid gap-6 sm:grid-cols-3">
        {shown.builds.map(({ fullPrice, icon, name }, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: always three, in this order.
          <li key={index}>
            <div className="flex h-31 items-start pt-1">
              <BuildIcon name={icon} order={index} size={100} />
            </div>
            <h3 className="font-[650] text-[1.4375rem] tracking-[-0.02em] [overflow-wrap:anywhere]">
              {name}
            </h3>
            <p className="mt-1 max-w-62.5 text-balance text-muted-foreground">
              {hkd(fullPrice)}, or {hkd(offerPrice(fullPrice))} with 50% off
            </p>
            {index === shown.pick ? (
              <b className="mt-2 block">Our pick</b>
            ) : null}
          </li>
        ))}
      </ul>
    </PersonSection>
  );
};
