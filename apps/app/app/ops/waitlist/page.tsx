import { Button } from "@repo/design-system/components/ui/button";
import { logOps, requireOperator } from "@repo/ops/access";
import { opsStore } from "@repo/ops/server";
import type { WaitlistEntry } from "@repo/ops/store";
import Link from "next/link";
import {
  LANGUAGE,
  None,
  OpsShell,
  opsMetadata,
  Table,
  Tag,
  Td,
  Th,
  when,
} from "@/components/ops/ui";
import { CopyEmails } from "./copy-emails";

// Who joined the waitlist on the public page, and a way to invite each.
// Operator only; never cached.
export const dynamic = "force-dynamic";
export const metadata = opsMetadata("Waitlist");

const Invitation = ({ entry }: { readonly entry: WaitlistEntry }) => {
  if (entry.inviteToSend) {
    return (
      <Button asChild variant="outline">
        <Link href={`/ops/invites/${entry.inviteToSend}`}>Review invite</Link>
      </Button>
    );
  }
  if (entry.invited) {
    return (
      <Tag tone={entry.accepted ? "ink" : "plain"}>
        {entry.accepted ? "Accepted" : "Invited"}
      </Tag>
    );
  }
  return (
    <Button asChild>
      <Link href={`/ops/invites/new?from=${entry.id}`}>Invite</Link>
    </Button>
  );
};

const WaitlistPage = async () => {
  const operator = await requireOperator();
  logOps(operator, "view", { page: "waitlist" });
  const entries = await opsStore().listWaitlist();
  const emails = entries.map((entry) => entry.email);

  return (
    <OpsShell
      current="/ops/waitlist"
      label={`${entries.length} people`}
      title="Waitlist"
    >
      <CopyEmails emails={emails} />
      {entries.length === 0 ? (
        <p className="text-muted-foreground">Nobody yet.</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Email</Th>
              <Th>Name</Th>
              <Th>Phone</Th>
              <Th>Website</Th>
              <Th>Language</Th>
              <Th>Joined</Th>
              <Th>Invitation</Th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr data-testid="waitlist-row" key={entry.id}>
                <Td className="break-all">{entry.email}</Td>
                <Td>{entry.name ?? <None />}</Td>
                <Td className="whitespace-nowrap">{entry.phone ?? <None />}</Td>
                <Td className="break-all">{entry.website ?? <None />}</Td>
                <Td className="whitespace-nowrap">{LANGUAGE[entry.locale]}</Td>
                <Td className="whitespace-nowrap">{when(entry.createdAt)}</Td>
                <Td>
                  <Invitation entry={entry} />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <details className="text-sm">
        <summary className="label-caps cursor-pointer">
          All emails as text
        </summary>
        <textarea
          aria-label="All emails"
          className="mt-2 h-40 w-full border border-input bg-background p-2 font-mono text-sm"
          readOnly
          value={emails.join("\n")}
        />
      </details>
    </OpsShell>
  );
};

export default WaitlistPage;
