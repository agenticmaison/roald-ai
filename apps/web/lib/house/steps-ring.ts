import { find, findAll } from "./parts.ts";
import { clamp } from "./timing.ts";

/** Fills the ring around the logo as each of the steps is reached. */
export const fillStepsRing = () => {
  const reached = innerHeight * 0.62;
  const steps = findAll("step").map((step) => step.getBoundingClientRect());
  const filled = steps.reduce((sum, { bottom, top }, i) => {
    const next = steps[i + 1]?.top ?? bottom;
    const length = Math.min(next - top, innerHeight * 0.3);
    return sum + clamp((reached - top) / length) / steps.length;
  }, 0);
  find("flow").style.setProperty("--unfilled", (1 - filled).toFixed(4));
};
