// What the examples say besides words, for the model's pictures and the page.

/** Whether the assistant (or the salesperson) speaks first in each chat. */
export const ASSISTANT_STARTS = [true, false, true, true, true];
/** The chat on the page, which is also on a screen with a brass frame. */
export const SHOWN_CHAT = 3;

/** Example figures, without a currency. */
export const QUOTE_LINES = [
  ["40", "85.00", "3,400.00"],
  ["10", "120.00", "1,200.00"],
  ["25", "32.00", "800.00"],
] as const;
export const QUOTE_TOTAL = "5,400.00";
/** The line with a price that someone still has to check. */
export const CHECK_LINE = 2;
