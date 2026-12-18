import { Button } from "@repo/design-system/components/ui/button";
import { logOps, requireOperator } from "@repo/ops/access";
import { opsStore } from "@repo/ops/server";
import type { Invite } from "@repo/ops/store";
import Link from "next/link";
import {
  None,
  OpsShell,
  opsMetadata,
  roleLabel,
  STAFF,
  Table,
  Td,
  Th,
  when,
} from "@/components/ops/ui";
import { InviteStatus } from "./status";

// Everyone an operator has invited, and whether they came in. Operator only;
// never cached.
export const dynamic = "force-dynamic";
export const metadata = opsMetadata("Invites");

const InvitesPage = async () => {
  const operator = await requireOperator();
  logOps(operator, "view", { page: "invites" });
  const invites = await opsStore().listInvites();

  return (
    <OpsShell
      current="/ops/invites"
      label={`${invites.filter((i) => i.accepted).length} of ${invites.filter((i) => i.sentAt).length} accepted`}
      title="Invites"
    >
      <Button asChild className="self-start">
        <Link href="/ops/invites/new">Invite someone</Link>
      </Button>
      {invites.length === 0 ? (
        <p className="text-muted-foreground">Nobody invited yet.</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Business</Th>
              <Th>Person</Th>
              <Th>Role</Th>
              <Th>Staff</Th>
              <Th>Last email</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {invites.map((invite) => (
              <Row invite={invite} key={invite.userId} />
            ))}
          </tbody>
        </Table>
      )}
    </OpsShell>
  );
};

const Row = ({ invite }: { readonly invite: Invite }) => (
  <tr data-testid="invite-row">
    <Td>
      <Link
        className="font-medium underline underline-offset-4"
        href={`/ops/invites/${invite.userId}`}
      >
        {invite.businessName}
      </Link>
      <div className="break-all text-muted-foreground text-xs">
        {invite.website}
      </div>
    </Td>
    <Td>
      {invite.name}
      <div className="break-all">{invite.email}</div>
    </Td>
    <Td>{roleLabel(invite.role, invite.roleOther)}</Td>
    <Td className="whitespace-nowrap">
      {invite.staffCount ? STAFF[invite.staffCount] : <None />}
    </Td>
    <Td className="whitespace-nowrap">{when(invite.sentAt)}</Td>
    <Td>
      <InviteStatus invite={invite} />
    </Td>
  </tr>
);

export default InvitesPage;
