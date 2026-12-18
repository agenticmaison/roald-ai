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
  Tag,
  Td,
  Th,
  when,
} from "@/components/ops/ui";
import { ResendInvite } from "./resend-invite";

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
      label={`${invites.filter((i) => i.accepted).length} of ${invites.length} accepted`}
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
              <Th>Action</Th>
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

const Status = ({ invite }: { readonly invite: Invite }) => {
  if (invite.accepted) {
    return <Tag tone="ink">Accepted</Tag>;
  }
  if (!invite.sentAt) {
    return <Tag tone="accent">Email not sent</Tag>;
  }
  return invite.expired ? (
    <Tag tone="accent">Link expired</Tag>
  ) : (
    <Tag>Waiting for them</Tag>
  );
};

const Row = ({ invite }: { readonly invite: Invite }) => (
  <tr data-testid="invite-row">
    <Td>
      <span className="font-medium">{invite.businessName}</span>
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
      <Status invite={invite} />
    </Td>
    <Td>
      {invite.accepted ? <None /> : <ResendInvite userId={invite.userId} />}
    </Td>
  </tr>
);

export default InvitesPage;
