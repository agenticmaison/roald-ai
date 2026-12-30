/**
 * The icons a build can have, with the names Sean reads. The drawings are in
 * the design system (components/am-icons), under the same keys.
 */
export const ICONS = {
  messages: "Messages",
  "stock-and-checks": "Stock and checks",
  reminders: "Reminders",
  documents: "Documents",
  bookings: "Bookings",
  reports: "Reports",
  deliveries: "Deliveries",
  "sending-out": "Sending out",
  "coming-in": "Coming in",
  "customer-support": "Customer support",
  approvals: "Approvals",
  "time-tracking": "Time tracking",
  staff: "Staff",
  "sales-growth": "Sales growth",
  "quotes-and-sums": "Quotes and sums",
  sorting: "Sorting",
  decisions: "Decisions",
  "private-records": "Private records",
  loyalty: "Loyalty",
  "food-and-kitchen": "Food and kitchen",
} as const;

export type IconName = keyof typeof ICONS;

export const ICON_NAMES = Object.keys(ICONS) as [IconName, ...IconName[]];
