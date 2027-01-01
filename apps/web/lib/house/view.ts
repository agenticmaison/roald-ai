import type { PerspectiveCamera } from "three";
import { WALL_HEIGHT } from "./ring.ts";
import { RADIANS } from "./shapes.ts";
import { ease, mix } from "./timing.ts";

/** Where the middle of the model is on the canvas, and how big one unit is. */
export interface View {
  readonly unit: number;
  readonly x: number;
  readonly y: number;
}

/** Where the model goes on this screen, in pixels of the canvas. */
export interface Layout {
  readonly height: number;
  /** Beside the sign-up at the top of the page, seen from above. */
  readonly hero: View;
  /** Beside the examples. */
  readonly house: View;
  /** Where the page's own logo takes over. */
  readonly last: View;
  /** On its way from the top of the page to the examples. */
  readonly middle: View;
  /** Beside the sign-up at the end of the page. */
  readonly waiting: View;
  readonly width: number;
}

export interface Moment {
  /** In the last section the model stays put, whatever `screen` says. */
  readonly atEnd: boolean;
  /** From 0 to 1 while the pieces of the logo fall into place. */
  readonly entrance: number;
  /** How far the page is scrolled: see timing.ts. */
  readonly screen: number;
  readonly seconds: number;
  /** Seconds since the last picture. */
  readonly step: number;
}

const between = (from: View, to: View, amount: number): View => ({
  x: mix(from.x, to.x, amount),
  y: mix(from.y, to.y, amount),
  unit: Math.exp(mix(Math.log(from.unit), Math.log(to.unit), amount)),
});

const viewAt = (layout: Layout, { atEnd, screen }: Moment) => {
  if (atEnd) {
    return layout.waiting;
  }
  if (screen < 0) {
    return between(layout.hero, layout.middle, ease(-0.62, 0, screen));
  }
  if (screen < 1.1) {
    return between(layout.middle, layout.house, ease(0.12, 1.05, screen));
  }
  return between(layout.house, layout.last, ease(6.62, 7.3, screen));
};

/**
 * Seen from straight above, without perspective, the model is the logo. The
 * camera tilts to show it as a house. In the entrance it starts from the side.
 */
export const moveCamera = (
  camera: PerspectiveCamera,
  layout: Layout,
  moment: Moment
) => {
  const { atEnd, entrance, screen, seconds } = moment;
  const { height, width } = layout;
  const view = viewAt(layout, moment);
  const tilt = atEnd
    ? 1
    : ease(0, 1.05, screen) * (1 - ease(6.62, 7.3, screen));
  const side = atEnd ? 0 : (1 - tilt) * (1 - ease(0.05, 1, entrance ** 0.74));

  const elevation = mix(mix(89.95, 29, tilt), 9, side) * RADIANS;
  const lens = mix(0.7, 20, Math.max(tilt, Math.min(1, side * 1.6)));
  const distance = height / view.unit / (2 * Math.tan((lens * RADIANS) / 2));
  const lookAt = mix(mix(WALL_HEIGHT + 0.3, 2.4, tilt), 8.5, side);
  camera.fov = lens;
  camera.near = Math.max(1, distance - 60);
  camera.far = distance + 80;
  camera.position.set(
    0,
    lookAt + distance * Math.sin(elevation),
    distance * Math.cos(elevation)
  );
  camera.lookAt(0, lookAt, 0);

  // The house rises and settles every seven seconds, like something breathing.
  const breath =
    Math.sin((seconds * 2 * Math.PI) / 7.4) *
    Math.min(7, view.unit * 0.17) *
    tilt;
  camera.setViewOffset(
    width,
    height,
    width / 2 - view.x,
    height / 2 - view.y - breath,
    width,
    height
  );
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();

  return { isFlat: tilt <= 0.02 && side <= 0.015 };
};
