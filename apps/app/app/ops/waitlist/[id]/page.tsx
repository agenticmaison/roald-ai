import { Button } from "@repo/design-system/components/ui/button";
import { logOps, requireOperator } from "@repo/ops/access";
import { opsStore } from "@repo/ops/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Facts,
  LANGUAGE,
  OpsShell,
  opsMetadata,
  PipelineStatusTag,
  when,
} from "@/components/ops/ui";

// One waitlist request: details and Invite action. Operator only; never cached.
export const dynamic = "force-dynamic";
export const metadata = opsMetadata("Waitlist request");

const WaitlistDetailPage = async ({
  params,
}: {
  readonly params: Promise<{ id: string }>;
}) => {
  const operator = await requireOperator();
  const { id } = await params;
  const entry = await opsStore().waitlistDetail(id);
  if (!entry) {
    notFound();
  }
  logOps(operator, "view", { page: "waitlist_detail" });

  let primary = { href: `/ops/invites/new?from=${entry.id}`, label: "Invite" };
  if (entry.interviewId) {
    primary = {
      href: `/ops/interviews/${entry.interviewId}`,
      label: "Open interview",
    };
  } else if (entry.userId) {
    primary = { href: `/ops/invites/${entry.userId}`, label: "Open invite" };
  }

  return (
    <OpsShell current="/ops" label="Waitlist request" title={entry.email}>
      <Facts
        items={[
          [
            "Status",
            entry.userId ? (
              "Already invited"
            ) : (
              <PipelineStatusTag key="status" status="requested" />
            ),
          ],
          ["Email", entry.email],
          ["Name", entry.name],
          ["Phone", entry.phone],
          ["Website", entry.website],
          ["Language", LANGUAGE[entry.locale]],
          ["Joined", when(entry.createdAt)],
        ]}
      />
      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link href={primary.href}>{primary.label}</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/ops">Back to pipeline</Link>
        </Button>
      </div>
    </OpsShell>
  );
};

export default WaitlistDetailPage;
