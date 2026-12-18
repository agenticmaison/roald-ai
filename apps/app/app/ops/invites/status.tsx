import type { Invite } from "@repo/ops/store";
import { Tag } from "@/components/ops/ui";

export const InviteStatus = ({ invite }: { readonly invite: Invite }) => {
  if (invite.accepted) {
    return <Tag tone="ink">Accepted</Tag>;
  }
  if (invite.preparation === "preparing") {
    return <Tag>Roald is preparing</Tag>;
  }
  if (invite.sentAt) {
    return invite.expired ? (
      <Tag tone="accent">Link expired</Tag>
    ) : (
      <Tag>Waiting for them</Tag>
    );
  }
  return invite.preparation === "failed" ? (
    <Tag tone="accent">Couldn't prepare</Tag>
  ) : (
    <Tag tone="accent">Ready to send</Tag>
  );
};
