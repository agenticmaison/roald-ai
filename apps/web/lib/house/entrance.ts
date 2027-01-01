import { find, findAll, setState } from "./parts.ts";

const EASING = "cubic-bezier(.16,.72,.2,1)";

const fall = (
  element: Element,
  delay: number,
  height: string,
  duration = 1000
) =>
  element.animate(
    [
      { opacity: 0, transform: `translateY(${height})` },
      { opacity: 1, transform: "none" },
    ],
    { delay, duration, easing: EASING, fill: "backwards" }
  );

// Lays a copy of each letter over the title, so that they can fall one by one
// without changing how the title wraps or reads.
const splitLetters = (title: HTMLElement) => {
  const text = title.firstChild as Text;
  const origin = title.getBoundingClientRect();
  const range = document.createRange();
  return Array.from(text.data, (letter, i) => {
    range.setStart(text, i);
    range.setEnd(text, i + 1);
    const { height, left, top } = range.getBoundingClientRect();
    const copy = document.createElement("span");
    copy.textContent = letter;
    copy.ariaHidden = "true";
    Object.assign(copy.style, {
      color: "var(--foreground)",
      left: `${left - origin.left}px`,
      lineHeight: `${height}px`,
      position: "absolute",
      top: `${top - origin.top}px`,
      whiteSpace: "pre",
    });
    return copy;
  }).filter((copy) => copy.textContent?.trim());
};

const dropTitle = (signal: AbortSignal) => {
  const title = find("title");
  const letters = splitLetters(title);
  title.style.color = "transparent";
  title.append(...letters);
  const drops = letters.map((letter, i) =>
    fall(letter, 120 + i * 32, "-0.62em", 900)
  );
  const finish = () => {
    title.style.color = "";
    for (const letter of letters) {
      letter.remove();
    }
  };
  drops.at(-1)?.finished.then(finish, finish);
  // The copies don't wrap again when the page changes size.
  addEventListener("resize", finish, { once: true, signal });
  signal.addEventListener("abort", finish, { once: true });
};

// On phones, and where the model can't run, the flat logo falls instead.
const dropLogo = () => {
  const logo = find("hero-logo");
  if (getComputedStyle(logo).display === "none") {
    return;
  }
  const parts = logo.querySelectorAll("circle, g");
  for (const [i, part] of parts.entries()) {
    const [height, turn] = i ? [-1100, 55] : [-700, 76];
    part.animate(
      [
        {
          opacity: 0,
          transform: `perspective(5000px) translateY(${height}px) rotateX(${turn}deg)`,
        },
        {
          opacity: 1,
          transform: "perspective(5000px) translateY(0) rotateX(0)",
        },
      ],
      {
        delay: 200 + i * 350,
        duration: 1700,
        easing: EASING,
        fill: "backwards",
      }
    );
  }
};

/** Everything at the top of the page falls into place, title first. */
export const playEntrance = (signal: AbortSignal) => {
  if (scrollY < innerHeight * 0.5) {
    dropTitle(signal);
    dropLogo();
    fall(find("hero-lead"), 850, "-26px");
    fall(find("hero-form"), 1050, "-26px");
    fall(find("clients-title"), 1350, "-22px");
    for (const [i, client] of findAll("client").entries()) {
      fall(client, 1450 + i * 80, "-22px");
    }
  }
  setState("waiting", false);
};
