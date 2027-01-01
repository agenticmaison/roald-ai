import { find, findAll } from "./parts.ts";
import type { Layout, View } from "./view.ts";

/** The logo is this many units across: the outside of the round wall. */
const ACROSS = 25;

/**
 * The logo beside the first sign-up is as tall as the words: from the top of
 * the heading to the bottom of the note. Also sets the place and the size of
 * the flat logo that is there before the model.
 */
export const placeHeroLogo = () => {
  const hero = find("hero");
  const title = find("title");
  const top = hero.getBoundingClientRect().top;
  const size = Number.parseFloat(getComputedStyle(title).fontSize);
  const from = title.getBoundingClientRect().top - top + size * 0.15;
  const to = find("hero-note").getBoundingClientRect().bottom - top - 6;
  const width = document.documentElement.clientWidth;
  const logo = {
    size: Math.min(to - from, width * 0.36),
    x: width * 0.7319,
    y: (from + to) / 2,
  };
  const { style } = document.documentElement;
  for (const [name, value] of Object.entries(logo)) {
    style.setProperty(`--hero-${name}`, `${value}px`);
  }
  return logo;
};

const wideLayout = (width: number, height: number, room: number): Layout => {
  const panels = findAll("panel");
  // The navigation is under the model on smaller screens, and beside it on
  // larger ones.
  const isSmall = width <= 1200;
  const left = panels[0].offsetLeft - Math.max(40, width * 0.042);
  const unit = Math.min((height * 0.8) / 16.5, left / 23.2, 46);
  const x = left - 12.9 * unit + (isSmall ? 0 : width * 0.008);
  const spare = x - 12.5 * unit - (isSmall ? 20 : 230);

  const logo = placeHeroLogo();
  const ring = find("pinned-ring");
  const { left: ringLeft, width: ringSize } = ring.getBoundingClientRect();
  const ringTop = Number.parseFloat(getComputedStyle(ring).top);

  const form = find("end-form");
  const endUnit = Math.min(
    (height * 0.78) / 16.5,
    (width * 0.55) / ACROSS,
    (width * 0.982 - form.offsetLeft - form.offsetWidth - 24) / 25.8
  );
  return {
    height,
    width,
    hero: { x: logo.x, y: logo.y, unit: logo.size / ACROSS },
    middle: {
      x: width / 2,
      y: room / 2,
      unit: Math.min(width * 0.42, room * 0.72) / ACROSS,
    },
    house: {
      x: x - Math.max(0, spare) / 2,
      y: room * (isSmall ? 0.46 : 0.515),
      unit,
    },
    last: {
      x: ringLeft + ringSize / 2,
      y: ringTop - find("navbar").offsetHeight + ringSize / 2,
      unit: ringSize / ACROSS,
    },
    waiting: {
      x: width - 12.9 * endUnit - width * 0.018,
      y: room * 0.52,
      unit: endUnit,
    },
  };
};

const tallLayout = (width: number, height: number, room: number): Layout => {
  const panel = Math.max(...findAll("panel").map((one) => one.offsetHeight));
  const free = room - panel - 14;
  const unit = Math.min((free - 16) / 18, (width * 1.16) / ACROSS, 34);
  const middle: View = {
    x: width / 2,
    y: room * 0.45,
    unit: Math.min(width * 0.74, room * 0.5) / ACROSS,
  };
  const form = find("end-form");
  const below = form.offsetTop + form.offsetHeight;
  return {
    height,
    width,
    hero: middle,
    middle,
    last: middle,
    house: {
      x: unit * ACROSS > width ? width * 0.4 : width / 2,
      y: free * 0.52,
      unit,
    },
    waiting: {
      x: width / 2,
      y: (below + room) / 2,
      unit: Math.max(
        Math.min((width * 0.95) / ACROSS, (room - below) / 18, 30),
        9
      ),
    },
  };
};

/** `room` is the height of the page under the navbar, without the space that
 * a phone's own bars can take. */
export const measure = (stage: HTMLElement, room: number, isTall: boolean) =>
  (isTall ? tallLayout : wideLayout)(
    stage.clientWidth,
    stage.clientHeight,
    room
  );
