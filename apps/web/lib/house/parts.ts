// The parts of the page that the model moves with. Each one carries its name
// in `data-house`.

export const find = <Found extends Element = HTMLElement>(name: string) => {
  const found = document.querySelector<Found>(`[data-house="${name}"]`);
  if (!found) {
    throw new Error(`The page has no "${name}" for the model`);
  }
  return found;
};

export const findAll = (name: string) => [
  ...document.querySelectorAll<HTMLElement>(`[data-house="${name}"]`),
];

/** Phones and tall windows, where the model goes above the words. The same
 * as not `wide` in styles.css. */
export const TALL = "(aspect-ratio <= 9/10), (width <= 760px)";

const SHOWN = "data-shown";
export const show = (element: Element, isShown: boolean) =>
  element.toggleAttribute(SHOWN, isShown);

/** What the page is doing, as classes on <html> that styles.css knows. */
export const setState = (
  state: "covered" | "drawn" | "moving" | "settled" | "waiting",
  isOn: boolean
) => document.documentElement.classList.toggle(state, isOn);
