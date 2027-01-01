import { type PerspectiveCamera, PointLight } from "three";
import { SLIT, uniforms } from "./materials.ts";
import type { Pictures } from "./pictures.ts";
import { createQuoteMotion, holdPen } from "./quote-motion.ts";
import { WALL_HEIGHT } from "./ring.ts";
import type { Pose } from "./robot.ts";
import { STAGE_TOP } from "./room-parts.ts";
import type { HouseScene } from "./scene.ts";
import { RADIANS, vec } from "./shapes.ts";
import { ease, ROOM_CLOSES, ROOM_OPENS, settle, turnsMade } from "./timing.ts";
import { type Layout, type Moment, moveCamera } from "./view.ts";
import { poseAt } from "./walk.ts";

/** How far a room is sunk while it's closed, and a gate while it's open. */
const ROOM_DEPTH = 11.5;
const GATE_DEPTH = WALL_HEIGHT + 0.34;

// The entrance: when each piece starts to fall, when it lands, and its height.
type Fall = readonly [from: number, to: number, height: number];
const GATE_FALLS: readonly Fall[] = [
  [0, 0.66, 7.5],
  [0.05, 0.74, 11],
  [0.1, 0.82, 14.5],
];
const LETTER_FALLS: readonly Fall[] = [
  [0.18, 0.92, 15],
  [0.24, 0.98, 19],
];
const heightOf = ([from, to, height]: Fall, entrance: number) =>
  height * (1 - settle((entrance - from) / (to - from)));

// How far each opening is open. The robot waits in the first one at the end.
const openingAt = (room: number, { atEnd, screen }: Moment) => {
  if (atEnd) {
    return room === 0 ? 1 : 0;
  }
  return (
    ease(ROOM_OPENS[room] - 0.44, ROOM_OPENS[room] - 0.1, screen) *
    (1 - ease(ROOM_CLOSES[room] + 0.04, ROOM_CLOSES[room] + 0.33, screen))
  );
};

const LAMP_PLACES = [vec(1.6, 5.5, -2.5), vec(1.6, 6.5, 3.5), vec(-1, 7.5, 6)];

/** Seconds between two messages, and between the first ones of each chat. */
const MESSAGE = { every: 1.5, stagger: 0.35 };

/** Moves everything in the scene to where it is at a moment. */
export const createMotion = (
  house: HouseScene,
  pictures: Pictures,
  camera: PerspectiveCamera,
  talks: readonly (readonly string[])[]
) => {
  const { brain, quote, ring, robot, rooms, sales, scene } = house;
  const lamp = new PointLight("#FFDCA6", 14, 10, 1.6);
  scene.add(lamp);
  const quoteMotion = createQuoteMotion(quote, pictures.quotation);
  /** Each room keeps its own time while it's open. -1 is closed. */
  const clocks = [-1, -1, -1];
  const messagesShown = talks.map(() => -1);

  const moveRing = (moment: Moment) => {
    const { atEnd, entrance, screen } = moment;
    const isFalling = entrance < 1 && !atEnd;
    for (const part of ring.fixed) {
      part.position.y = isFalling ? 1.6 * (1 - settle(entrance / 0.5)) : 0;
    }
    for (const end of ring.cutEnds) {
      end.visible = isFalling;
    }
    const spin = isFalling ? -70 * (1 - settle(entrance / 0.95)) : 0;
    ring.house.rotation.y = atEnd
      ? 0
      : (spin + 120 * turnsMade(screen)) * RADIANS;
    for (const [i, gate] of ring.gates.entries()) {
      const open = openingAt(i, moment);
      gate.visible = open < 0.999;
      gate.position.y =
        -GATE_DEPTH * open +
        (isFalling ? heightOf(GATE_FALLS[i], entrance) : 0);
      ring.doorways[i].visible = open > 0.002;
    }
  };

  const moveLogo = ({ atEnd, entrance, screen }: Moment) => {
    const sunk = atEnd
      ? 1
      : ease(0.12, 0.6, screen) * (1 - ease(6.98, 7.3, screen));
    house.logo.position.y = -1.35 * sunk;
    house.logo.visible = house.logo.position.y > -0.99;
    for (const [i, letter] of house.letters.entries()) {
      letter.position.y =
        entrance < 1 && !atEnd ? heightOf(LETTER_FALLS[i], entrance) : 0;
    }
    const raised = atEnd
      ? 1
      : ease(0.7, 1.05, screen) * (1 - ease(6.66, 6.92, screen));
    house.stage.position.y = -0.5 * (1 - raised);
    house.stage.visible = raised > 0;
  };

  /** Returns how brightly each room is lit. */
  const moveRooms = ({ atEnd, screen, step }: Moment) =>
    rooms.map((room, i) => {
      const risen = atEnd
        ? 0
        : ease(ROOM_OPENS[i] - 0.36, ROOM_OPENS[i], screen) *
          (1 - ease(ROOM_CLOSES[i], ROOM_CLOSES[i] + 0.27, screen));
      room.visible = risen > 0.001;
      room.position.y = -ROOM_DEPTH * (1 - risen);
      if (risen > 0.98) {
        clocks[i] = clocks[i] < 0 ? 0 : clocks[i] + step;
      } else if (risen < 0.5) {
        clocks[i] = -1;
      }
      return risen * risen;
    });

  const moveRobot = (moment: Moment, brightest: number) => {
    const { atEnd, screen, seconds } = moment;
    const { atBoard, pose } = poseAt(house, moment);
    let hanging = -1;
    if (atBoard && clocks[1] >= 0) {
      hanging = quoteMotion.work(pose, clocks[1], seconds);
    } else {
      quoteMotion.rest(screen < ROOM_OPENS[1] - 0.4);
    }

    const risen = atEnd
      ? 1
      : ease(0.86, 1.24, screen) * (1 - ease(6.45, 6.72, screen));
    robot.robot.visible = risen > 0.001;
    robot.setPose(pose);
    if (!atEnd) {
      robot.robot.position.y = standingHeight(pose);
    }
    robot.robot.position.y -= 7.5 * (1 - risen);
    uniforms.shadow.value.set(
      pose.position.x,
      pose.position.z,
      1.9,
      0.5 * risen * (1 - brightest)
    );

    quote.pen.visible = hanging >= 0;
    if (quote.pen.visible) {
      robot.robot.updateMatrixWorld(true);
      holdPen(
        quote,
        robot.robot.localToWorld(robot.wrists.right.clone()),
        hanging
      );
    }
  };

  // Between rooms it stands on the stage, not on a platform.
  const standingHeight = (pose: Pose) => {
    const highest = Math.max(
      ...rooms.map((room) =>
        room.visible ? 1 + room.position.y / ROOM_DEPTH : 0
      )
    );
    return Math.max(
      pose.position.y - 0.16 * (1 - ease(0.9, 1, highest)),
      STAGE_TOP + 0.01
    );
  };

  // A light runs to each screen in turn, and the next message appears there.
  const moveSales = (screen: number) => {
    const time = clocks[0];
    for (const [i, talk] of talks.entries()) {
      const late = i * MESSAGE.stagger;
      let count = screen > ROOM_OPENS[0] ? talk.length : 1;
      if (time >= 0) {
        const more = Math.floor(Math.max(0, time - 0.6 - late) / MESSAGE.every);
        count = Math.min(talk.length, 1 + more);
      }
      if (messagesShown[i] !== count) {
        messagesShown[i] = count;
        pictures.chats[i].draw(count);
      }
      const { from, spark, to } = sales.runs[i];
      const run = time - 0.1 - late;
      spark.visible = time >= 0 && run > 0 && time < 60;
      spark.position.lerpVectors(
        from,
        to,
        ease(0, 0.85, (run / MESSAGE.every) % 1)
      );
    }
  };

  // Chats, emails and files feed the globe.
  const moveBrain = (seconds: number) => {
    if (!brain.room.visible) {
      return;
    }
    for (const { height, radius, spark, speed, start } of brain.travellers) {
      const angle = start + speed * seconds;
      spark.position.set(
        radius * Math.sin(angle),
        height,
        radius * Math.cos(angle)
      );
    }
    for (const [i, { line, spark }] of brain.sources.entries()) {
      const run = ((seconds + i * 0.9) / 2.6) % 1;
      spark.position.copy(line.getPointAt(ease(0, 0.9, run)));
      spark.position.y += 0.06;
    }
  };

  const moveLamp = ({ atEnd, screen }: Moment, brightest: number) => {
    const room = ROOM_CLOSES.slice(0, 2).filter(
      (closes) => screen >= closes + 0.4
    ).length;
    lamp.position.copy(LAMP_PLACES[atEnd ? 2 : room]);
    lamp.intensity = atEnd ? 10 : 14 * brightest;
  };

  const update = (layout: Layout, moment: Moment) => {
    const { isFlat } = moveCamera(camera, layout, moment);
    SLIT.visible = !isFlat;
    moveRing(moment);
    moveLogo(moment);
    const [first, second, third] = moveRooms(moment);
    const brightest = Math.max(first, second, third);
    uniforms.rooms.value.set(first, second, third, 1 - first - second - third);
    uniforms.seconds.value = moment.seconds;
    moveRobot(moment, brightest);
    moveSales(moment.screen);
    moveBrain(moment.seconds);
    moveLamp(moment, brightest);
  };

  return { clocks, update };
};
