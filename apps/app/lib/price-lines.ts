import type { BuildNotes } from "@repo/proposals/content";
import type { Channel, LineItem } from "@repo/scope";

const CHANNEL: Record<Channel, string> = {
  web: "Web page",
  email: "Email",
  telegram: "Telegram",
  whatsapp: "WhatsApp",
};

export interface PriceLine {
  readonly amount: number;
  readonly label: string;
}

/** How a price adds up, for Sean. Data sources share a line, as do roles. */
export const priceLines = ({
  full,
  items,
}: BuildNotes["price"]): PriceLine[] => {
  const of = <K extends LineItem["kind"]>(kind: K) =>
    items.filter(
      (item): item is Extract<LineItem, { kind: K }> => item.kind === kind
    );
  const sum = (some: readonly LineItem[]) =>
    some.reduce((total, { amount }) => total + amount, 0);
  const data = of("dataSource");
  const roles = of("userRole");
  return [
    { label: "Base", amount: sum(of("base")) },
    ...of("channel").map(({ amount, name }) => ({
      amount,
      label: CHANNEL[name],
    })),
    ...of("connection").map(({ amount, name }) => ({ amount, label: name })),
    {
      label: `Data: ${data.map(({ name }) => name).join(", ")}`,
      amount: sum(data),
    },
    {
      label: `${roles.length} user ${roles.length === 1 ? "role" : "roles"}`,
      amount: sum(roles),
    },
    { label: "Rounding", amount: full - sum(items) },
  ].filter(({ amount }) => amount !== 0);
};
