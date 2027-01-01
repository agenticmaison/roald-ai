import type { Mesh, Object3D, Vector3 } from "three";
import { SHOWN_CHAT } from "./examples.ts";
import { MATERIALS } from "./materials.ts";
import type { Pictures } from "./pictures.ts";
import type { Pose } from "./robot.ts";
import {
  addBoard,
  addPlatform,
  addSpark,
  type Board,
  createRoom,
} from "./room-parts.ts";
import { box, RADIANS, vec } from "./shapes.ts";

const SCREEN_ANGLES = [-30, -7, 16, 39.5, 63.5];
const SCREEN_DISTANCE = 8.7;
const ROBOT = { x: 0.9, z: 2.2 };

export interface Run {
  readonly from: Vector3;
  readonly spark: Mesh;
  readonly to: Vector3;
}

/** Five chats, one for each salesperson, and a line to each from the robot. */
export const createSalesRoom = (parent: Object3D, pictures: Pictures) => {
  const { floor, room } = createRoom(parent);
  const { dark, paleBrass, stand } = MATERIALS;
  addPlatform(floor, 1.75, [ROBOT.x, ROBOT.z]);

  const screens: Board[] = [];
  const runs: Run[] = [];
  for (const [i, angle] of SCREEN_ANGLES.entries()) {
    const shown = i === SHOWN_CHAT;
    const x = SCREEN_DISTANCE * Math.sin(angle * RADIANS);
    const z = -SCREEN_DISTANCE * Math.cos(angle * RADIANS) + 0.4;
    const screen = addBoard(
      floor,
      pictures.chats[i].texture,
      [3.35, 4.5],
      shown ? paleBrass : dark
    );
    const { board, face } = screen;
    board.position.set(x, 4.05, z);
    board.rotation.set(-0.03, -angle * RADIANS * 0.92, 0, "YXZ");
    screens.push(screen);
    if (shown) {
      box(board, [3.65, 4.8, 0.08], paleBrass, [0, 0, -0.1]);
    } else {
      face.material.color.set("#e4ded3");
    }
    box(board, [0.16, 1.9, 0.12], stand, [0, -3, -0.12]);
    box(board, [1.3, 0.1, 0.7], stand, [0, -3.98, -0.1]);

    const robot = vec(ROBOT.x, 0.012, ROBOT.z);
    const toScreen = vec(x, 0.012, z).sub(robot);
    const distance = toScreen.length();
    const direction = toScreen.clone().normalize();
    const length = distance - 1.8;
    const line = box(floor, [0.07, 0.02, length], paleBrass);
    line.position.copy(robot).addScaledVector(direction, 1.8 + length / 2);
    line.rotation.y = Math.atan2(toScreen.x, toScreen.z);
    runs.push({
      spark: addSpark(floor),
      from: robot.clone().addScaledVector(direction, 1.85).setY(0.05),
      to: robot
        .clone()
        .addScaledVector(direction, distance - 0.35)
        .setY(0.05),
    });
  }

  const pose: Pose = {
    hip: 0.93,
    leg: { knee: [0.125, 0.5, 0.02], ankle: [0.15, 0.09, -0.03] },
    left: vec(0.7, 1.53, 0.3),
    right: vec(-0.71, 1.44, 0.3),
    turn: -0.42,
    nod: -0.06,
    leanBack: -0.03,
    position: vec(ROBOT.x, 0.47, ROBOT.z),
    facing: 172 * RADIANS,
    scale: 3.9,
  };
  return { pose, room, runs, screens };
};
