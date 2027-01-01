import {
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  type Group,
  Mesh,
  type Object3D,
} from "three";
import { type Join, moves } from "./joiner.ts";
import { CUT_END, MATERIALS, SLIT } from "./materials.ts";
import {
  arc,
  box,
  group,
  mesh,
  placeAround,
  RADIANS,
  type Span,
} from "./shapes.ts";

export const WALL_HEIGHT = 5;
/** Inner and outer radius of the wall. */
const INNER = 11.12;
const OUTER = 12.5;
const MIDDLE = (INNER + OUTER) / 2;
/** Where the first opening is, and half the width of an opening, in degrees. */
const FIRST_OPENING = 12;
const HALF_OPENING = 37;

export const openingAngle = (room: number) => FIRST_OPENING - 120 * room;

// The wall's pieces have no end faces (a stone slab closes each end), so no
// line shows where they meet.
const withoutEnds = (wall: Mesh<BufferGeometry>) => {
  const { position, normal } = wall.geometry.attributes;
  const points: number[] = [];
  const normals: number[] = [];
  for (let i = 0; i < position.count; i += 3) {
    const x = position.getX(i);
    const y = position.getY(i);
    const outward =
      Math.abs(normal.getX(i) * x + normal.getY(i) * y) / Math.hypot(x, y);
    if (Math.abs(normal.getZ(i)) < 0.5 && outward < 0.5) {
      continue;
    }
    for (let j = i; j < i + 3; j++) {
      points.push(position.getX(j), position.getY(j), position.getZ(j));
      normals.push(normal.getX(j), normal.getY(j), normal.getZ(j));
    }
  }
  wall.geometry = new BufferGeometry()
    .setAttribute("position", new Float32BufferAttribute(points, 3))
    .setAttribute("normal", new Float32BufferAttribute(normals, 3));
  wall.userData.source = "ring";
};

const addWall = (parent: Object3D, span: Span) => {
  const { cream, wall } = MATERIALS;
  withoutEnds(
    arc(parent, [INNER, OUTER], span, [WALL_HEIGHT, WALL_HEIGHT + 0.3], cream)
  );
  withoutEnds(arc(parent, [INNER, INNER + 0.14], span, [0, WALL_HEIGHT], wall));
  withoutEnds(arc(parent, [OUTER - 0.14, OUTER], span, [0, WALL_HEIGHT], wall));
  const [from, to] = span;
  const windows = Math.round((to - from) / 4.5);
  const step = (to - from) / windows;
  for (let i = 0; i < windows; i++) {
    const angle = from + step * (i + 0.5);
    for (const radius of [OUTER - 0.017, INNER + 0.017]) {
      placeAround(
        box(parent, [0.24, WALL_HEIGHT * 0.6, 0.05], SLIT),
        radius,
        angle,
        WALL_HEIGHT * 0.5
      );
    }
  }
};

/** What shows at an opening once its piece of wall has sunk into the floor. */
const addDoorway = (parent: Object3D, [from, to]: Span) => {
  for (const [angle, shift] of [
    [from, -0.215],
    [to, 0.215],
  ]) {
    placeAround(
      box(parent, [0.1, WALL_HEIGHT + 0.28, 1.33], MATERIALS.stone),
      MIDDLE,
      angle + shift,
      WALL_HEIGHT / 2 + 0.14
    );
  }
  arc(
    parent,
    [INNER + 0.02, OUTER - 0.02],
    [from, to],
    [-0.02, 0.03],
    MATERIALS.dark
  );
  for (const radius of [INNER + 0.05, OUTER - 0.09]) {
    arc(
      parent,
      [radius, radius + 0.04],
      [from, to],
      [0.03, 0.07],
      MATERIALS.sill
    );
  }
};

/** The round wall, with three pieces that sink to open it on a room. */
export const createRing = (parent: Object3D, join: Join) => {
  const house = group(parent);
  const gates: Group[] = [];
  const doorways: Group[] = [];
  for (const room of [0, 1, 2]) {
    const centre = openingAngle(room);
    const opening: Span = [centre - HALF_OPENING, centre + HALF_OPENING];
    const gate = moves(group(house));
    const doorway = moves(group(house));
    gates.push(gate);
    doorways.push(doorway);
    addWall(gate, [opening[0] - 0.07, opening[1] + 0.07]);
    addWall(house, [opening[1], centre + 120 - HALF_OPENING]);
    addDoorway(doorway, opening);
    join(gate, 3);
    // Its light was worked out with this opening facing the front.
    house.rotation.y = 120 * room * RADIANS;
    join(doorway, room);
  }
  house.rotation.y = 0;
  join(house, 3);
  /** The parts of the wall that never open. */
  const fixed = house.children.filter((child) => child instanceof Mesh);

  // The cut ends, seen only while the pieces fall into place.
  const cutEnds: Mesh[] = [];
  const addCutEnd = (to: Object3D, angle: number) => {
    const end = mesh(
      to,
      new BoxGeometry(0.06, WALL_HEIGHT + 0.26, 1.34),
      CUT_END
    );
    placeAround(end, MIDDLE, angle, WALL_HEIGHT / 2 + 0.13);
    end.visible = false;
    cutEnds.push(end);
  };
  for (const room of [0, 1, 2]) {
    for (const side of [-1, 1]) {
      const centre = openingAngle(room);
      addCutEnd(gates[room], centre + side * (HALF_OPENING - 0.1));
      addCutEnd(fixed[0], centre + side * (HALF_OPENING + 0.2));
    }
  }

  return { cutEnds, doorways, fixed, gates, house };
};
