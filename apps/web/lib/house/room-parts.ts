import {
  type Group,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  SphereGeometry,
  type Texture,
} from "three";
import { moves } from "./joiner.ts";
import { GLOW, MATERIALS } from "./materials.ts";
import { box, drum, group, hoop, mesh } from "./shapes.ts";

/** The height of the stage, which everything in a room stands on. */
export const STAGE_TOP = 0.3;

/** A room that rises with its opening. Its contents go in `floor`. */
export const createRoom = (parent: Object3D) => {
  const room = group(parent);
  return { floor: group(room, [0, STAGE_TOP + 0.01, 0]), room };
};

/** The low round platform the robot stands on. */
export const addPlatform = (
  floor: Object3D,
  radius: number,
  [x, z]: readonly [x: number, z: number]
) => {
  drum(floor, [radius, radius + 0.1, 0.16], MATERIALS.dark, [x, 0.08, z]);
  hoop(floor, [radius, 0.035], MATERIALS.paleBrass, [x, 0.16, z]);
};

export const addSpark = (parent: Object3D, radius = 0.09) =>
  moves(mesh(parent, new SphereGeometry(radius, 12, 8), GLOW));

export interface Board {
  readonly board: Group;
  readonly face: Mesh<PlaneGeometry, MeshBasicMaterial>;
  readonly height: number;
  readonly width: number;
}

/** A framed picture: a screen, or a sheet on a board. */
export const addBoard = (
  parent: Object3D,
  texture: Texture,
  [width, height]: readonly [width: number, height: number],
  frame: MeshStandardMaterial
): Board => {
  const board = group(parent);
  box(board, [width + 0.14, height + 0.14, 0.1], frame, [0, 0, -0.06]);
  const face = new Mesh(
    new PlaneGeometry(width, height),
    new MeshBasicMaterial({ map: texture })
  );
  face.position.z = 0.001;
  board.add(face);
  return { board, face, height, width };
};
