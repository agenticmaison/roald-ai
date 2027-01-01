import { CircleGeometry, CylinderGeometry, Mesh, Scene } from "three";
import { createBrainRoom } from "./brain-room.ts";
import { createJoiner } from "./joiner.ts";
import { createLetters } from "./letters.ts";
import { GROUND, MATERIALS } from "./materials.ts";
import type { Pictures } from "./pictures.ts";
import { createQuoteRoom } from "./quote-room.ts";
import { createRing } from "./ring.ts";
import { createRobot, type Pose, STANDING } from "./robot.ts";
import { STAGE_TOP } from "./room-parts.ts";
import { createSalesRoom } from "./sales-room.ts";
import { group, hoop, mesh, RADIANS, vec } from "./shapes.ts";

const STAGE_RADIUS = 9.7;

/** The robot waiting in an empty room, beside the last sign-up. */
const WAITING: Pose = {
  hip: 0.93,
  leg: STANDING,
  left: vec(0.36, 0.92, 0.1),
  right: vec(-0.46, 1.12, 0.36),
  turn: 0,
  nod: 0.02,
  leanBack: 0,
  position: vec(1, 0.31, 1.6),
  facing: -24 * RADIANS,
  scale: 4.1,
};

const createStage = (scene: Scene) => {
  const stage = group(scene);
  mesh(
    stage,
    new CylinderGeometry(STAGE_RADIUS, STAGE_RADIUS, STAGE_TOP, 160, 1, true),
    MATERIALS.stage,
    [0, STAGE_TOP / 2, 0]
  );
  const top = mesh(
    stage,
    new CircleGeometry(STAGE_RADIUS, 128),
    MATERIALS.stage,
    [0, STAGE_TOP, 0]
  );
  top.userData.source = "stage";
  top.rotation.x = -Math.PI / 2;
  hoop(
    stage,
    [STAGE_RADIUS - 0.02, 0.05],
    MATERIALS.paleBrass,
    [0, STAGE_TOP, 0],
    [200, 10]
  );
  return stage;
};

/**
 * Everything in the model. `light` is the stored light, in the order that
 * `join` is called here and in the modules below.
 */
export const createScene = (
  light: Uint8Array<ArrayBuffer>,
  pictures: Pictures
) => {
  const scene = new Scene();
  const { join, pieces } = createJoiner(light);
  const ground = new Mesh(new CircleGeometry(60, 64), GROUND);
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const ring = createRing(scene, join);
  const { letters, logo } = createLetters(scene, join);
  const robot = createRobot(scene);
  const stage = join(createStage(scene), 0);
  const sales = createSalesRoom(scene, pictures);
  const quote = createQuoteRoom(scene, pictures, join);
  const brain = createBrainRoom(scene);
  const rooms = [sales.room, quote.room, brain.room];
  for (const [i, room] of rooms.entries()) {
    join(room, i);
  }
  robot.setPose(sales.pose);
  robot.joinParts(join);

  return {
    brain,
    letters,
    logo,
    pieces,
    /** Where the robot is in each room, then where it waits at the end. */
    poses: [sales.pose, quote.pose, brain.pose],
    quote,
    ring,
    robot,
    rooms,
    sales,
    scene,
    stage,
    waiting: WAITING,
  };
};

export type HouseScene = ReturnType<typeof createScene>;
