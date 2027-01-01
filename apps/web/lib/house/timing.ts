// When things happen, counted in screens scrolled from the top of the section
// with the three examples.

/** When each room is open, and when it starts to close. */
export const ROOM_OPENS = [1.55, 3.5, 5.45] as const;
export const ROOM_CLOSES = [2.55, 4.5, 6.45] as const;
/** When the model is the flat logo again, and the page's own logo takes over. */
export const LOGO_RETURNS = 7.35;
/** How many screens tall the section is. */
export const SCREENS = 8.45;

/** When the house turns from one room to the next. */
export const TURNS = ROOM_CLOSES.map(
  (closes) => [closes + 0.22, closes + 0.72] as const
);

export const clamp = (value: number) => Math.min(1, Math.max(0, value));
export const mix = (from: number, to: number, amount: number) =>
  from + (to - from) * amount;
/** Goes from 0 to 1 while `value` goes from one number to the other. */
export const ease = (from: number, to: number, value: number) => {
  const x = clamp((value - from) / (to - from));
  return x * x * x * (x * (6 * x - 15) + 10);
};
/** Starts fast and comes to rest, like something falling into place. */
export const settle = (value: number) => 1 - (1 - clamp(value)) ** 3.2;

/** How many turns the house has made so far, from 0 to `count`. */
export const turnsMade = (screen: number, count = TURNS.length) =>
  TURNS.slice(0, count).reduce(
    (sum, [from, to]) => sum + ease(from, to, screen),
    0
  );
