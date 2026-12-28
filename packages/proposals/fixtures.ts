import { UPLOAD_FORMAT } from "./upload";

// A good answer from Claude or Codex, for tests.

export const INTERVIEW = "11111111-1111-4111-8111-111111111111";

const build = (name: string) => ({
  name,
  problem: "Orders sit unread when Mei is on leave.",
  whatItDoes: "Puts every WhatsApp order in one list that everyone sees.",
  icon: "messages",
  readyToTry: "Within 4 weeks",
  connectsTo: "WhatsApp Business, Excel",
  price: {
    connections: [] as { difficulty: string; system: string }[],
    dataSources: ["Excel orders"],
    userRoles: ["Sales", "Warehouse", "Owner"],
    channels: ["whatsapp", "web"],
  },
  why: "PRIVATE why",
  risk: "PRIVATE risk",
  sources: [
    { title: "PRIVATE source", url: "https://developers.facebook.com/docs" },
  ],
});

export const upload = (interview = INTERVIEW) => ({
  format: UPLOAD_FORMAT,
  interview,
  pick: 2,
  builds: [
    build("Order inbox"),
    build("Stock check"),
    build("Payment chaser"),
  ] as Record<string, unknown>[],
  leftOut: [{ name: "PRIVATE idea", reason: "PRIVATE reason" }],
});
