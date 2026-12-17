import { logOps, requireOperator } from "@repo/ops/access";
import { opsStore } from "@repo/ops/server";
import {
  OpsShell,
  opsMetadata,
  Table,
  Td,
  Th,
  when,
} from "@/components/ops/ui";
import { CopyEmails } from "./copy-emails";

// Invitation requests from the public page. Operator only; never cached.
export const dynamic = "force-dynamic";
export const metadata = opsMetadata("Invites");

const LANGUAGE: Record<string, string> = {
  en: "English",
  "zh-Hant": "繁體中文",
};

const InvitesPage = async () => {
  const operator = await requireOperator();
  logOps(operator, "view", { page: "invites" });
  const invites = await opsStore().inviteRequests();
  const emails = invites.map((i) => i.email);

  return (
    <OpsShell
      current="/ops/invites"
      label={`${invites.length} requests`}
      title="Invite requests"
    >
      <CopyEmails emails={emails} />
      {invites.length === 0 ? (
        <p className="text-muted-foreground">No requests yet.</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Email</Th>
              <Th>Language</Th>
              <Th>Requested</Th>
            </tr>
          </thead>
          <tbody>
            {invites.map((invite) => (
              <tr key={invite.email}>
                <Td className="break-all">{invite.email}</Td>
                <Td>{LANGUAGE[invite.locale] ?? invite.locale}</Td>
                <Td className="whitespace-nowrap">{when(invite.createdAt)}</Td>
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

export default InvitesPage;
