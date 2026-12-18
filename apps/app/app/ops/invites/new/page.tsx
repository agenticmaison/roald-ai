import { logOps, requireOperator } from "@repo/ops/access";
import { opsStore } from "@repo/ops/server";
import { OpsShell, opsMetadata } from "@/components/ops/ui";
import { InviteForm } from "./invite-form";

// Create an account for someone and email them a link to set a password.
// ?from= is a waitlist entry to start from. Operator only; never cached.
export const dynamic = "force-dynamic";
export const metadata = opsMetadata("Invite someone");

interface NewInviteProperties {
  readonly searchParams: Promise<{ from?: string }>;
}

const NewInvitePage = async ({ searchParams }: NewInviteProperties) => {
  const operator = await requireOperator();
  logOps(operator, "view", { page: "new_invite" });
  const { from } = await searchParams;
  const entry = from ? await opsStore().waitlistEntry(from) : null;

  return (
    <OpsShell
      current="/ops/invites"
      label={entry ? "From the waitlist, as typed there" : undefined}
      title="Invite someone"
    >
      <InviteForm
        email={entry?.email}
        locale={entry?.locale}
        name={entry?.name ?? undefined}
        website={entry?.website ?? undefined}
      />
    </OpsShell>
  );
};

export default NewInvitePage;
