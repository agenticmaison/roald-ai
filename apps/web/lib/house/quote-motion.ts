import { Color, Vector3 } from "three";
import type { Picture } from "./pictures.ts";
import {
  GRIP,
  LOOSE_SHEETS,
  type QuoteRoom,
  REQUESTS_TRAY,
} from "./quote-room.ts";
import type { Pose } from "./robot.ts";
import { RADIANS, UP, vec } from "./shapes.ts";
import { clamp, ease, mix } from "./timing.ts";

/** How long one quotation takes, in seconds. */
const CYCLE = 10.2;
const WRITING = { starts: 1.5, perRow: 0.8 };
/** How far down each row is on the quotation's picture. */
const ROWS = [455, 597, 739, 950];
/** When the finished sheet comes off the board. */
const DONE = 6.05;
const WHITE = new Color("#ffffff");
const IN_TRAY = new Color("#efe9de");

const arch = (amount: number) => Math.sin(Math.PI * amount);

/**
 * One request at a time: it lifts off the pile and hangs beside the board, the
 * robot fills in the rows, then takes the finished sheet off the board (a
 * blank one is waiting underneath) and sends it to the tray, with the request
 * behind it.
 */
export const createQuoteMotion = (room: QuoteRoom, quotation: Picture) => {
  const { finished, held, landings, outwards, ready, requests } = room;
  const { board } = room.screen;
  const { sheet } = finished;
  let rowsShown = -1;

  const showRows = (rows: number) => {
    const rounded = Math.round(rows * 30) / 30;
    if (rounded !== rowsShown) {
      rowsShown = rounded;
      quotation.draw(rounded);
    }
  };

  const moveRequest = (done: number, time: number) => {
    const arrives = ease(0.15, 1.25, time);
    const leaves = ease(6.1, 6.8, time);
    const taken = done + (arrives > 0 ? 1 : 0);
    for (const [i, request] of requests.entries()) {
      request.visible = i < LOOSE_SHEETS - taken;
    }
    held.visible = arrives > 0 && leaves < 1;
    const pile = 4.61 - Math.min(LOOSE_SHEETS - 1, done) * 0.085;
    held.position
      .set(REQUESTS_TRAY.x, pile, REQUESTS_TRAY.z)
      .lerp(room.hangingAt, arrives);
    held.position.y += 1.5 * arch(arrives);
    held.rotation.set(
      mix(-Math.PI / 2, -0.05, arrives),
      mix(REQUESTS_TRAY.turn, -9 * RADIANS, arrives),
      0
    );
    held.position.lerp(
      board.position.clone().addScaledVector(outwards, 0.45),
      leaves
    );
  };

  const moveSheet = (done: number, time: number) => {
    const peels = ease(6.1, 6.85, time);
    const glides = ease(6.75, 8.45, time);
    for (const [i, filed] of ready.entries()) {
      filed.visible = i < done + (glides >= 1 ? 1 : 0);
    }
    sheet.visible = time >= DONE && glides < 1;
    if (!sheet.visible) {
      return;
    }
    const landing = landings[Math.min(LOOSE_SHEETS - 1, done)];
    const swing = 0.24 * arch(peels) * (1 - glides);
    const bend = 0.5 * arch(peels) + 0.9 * arch(glides);
    sheet.position
      .copy(board.position)
      .addScaledVector(
        outwards,
        0.03 + 0.95 * peels + 2.5 * Math.sin(swing) + 0.34 * bend
      )
      .add(vec(0.75 * peels, 0.22 * peels, 0))
      .lerp(landing.position, glides);
    sheet.position.y += 1.5 * arch(glides);
    sheet.quaternion
      .copy(board.quaternion)
      .slerp(landing.turn, ease(0.05, 0.92, glides));
    sheet.rotateY(swing);
    sheet.scale.set(mix(1, 0.41, glides), mix(1, 2.6 / 5.9, glides), 1);
    finished.bend(bend);
    finished.paper.color.copy(WHITE).lerp(IN_TRAY, glides);
  };

  // It looks at the request, writes, then takes hold of the sheet and turns
  // towards the tray. Returns how firmly it holds the sheet.
  const moveRobot = (pose: Pose, time: number, seconds: number) => {
    if (time > 1.4 && time < 4.85) {
      const written = Math.min(
        3.999,
        Math.max(0, (time - WRITING.starts) / WRITING.perRow)
      );
      const row = Math.floor(written);
      pose.right.copy(
        room.handAt(mix(120, 420, ease(0, 0.82, written - row)), ROWS[row])
      );
      pose.right.y += 0.01 * Math.sin(seconds * 26);
    }
    const turn = ease(6.6, 7.5, time) * (1 - ease(8.5, 9.5, time));
    pose.facing -= 0.42 * turn;
    pose.turn +=
      0.95 * ease(0.35, 0.9, time) * (1 - ease(1.15, 1.5, time)) - 0.22 * turn;
    pose.nod += 0.1 * turn;
    const holds = ease(5.3, 5.95, time) * (1 - ease(7.45, 8.4, time));
    if (holds > 0) {
      const edge =
        time >= DONE ? sheet.localToWorld(GRIP.clone()) : room.gripAt.clone();
      edge
        .sub(pose.position)
        .applyAxisAngle(UP, -pose.facing)
        .multiplyScalar(1 / pose.scale);
      pose.right.lerp(edge, holds);
    }
    return holds;
  };

  return {
    /** Changes `pose` to what the robot does, `open` seconds after the start. */
    work: (pose: Pose, open: number, seconds: number) => {
      const done = Math.floor(open / CYCLE);
      const time = open - done * CYCLE;
      const rows = ROWS.reduce((sum, _, i) => {
        const starts = WRITING.starts + i * WRITING.perRow;
        return sum + ease(starts, starts + 0.65, time);
      }, 0);
      showRows(time >= DONE ? 0 : rows);
      moveRequest(done, time);
      moveSheet(done, time);
      return moveRobot(pose, time, seconds);
    },
    /** `isAhead` is true until someone has scrolled as far as this room. */
    rest: (isAhead: boolean) => {
      held.visible = false;
      sheet.visible = false;
      if (isAhead) {
        showRows(0);
        for (const request of requests) {
          request.visible = true;
        }
        for (const filed of ready) {
          filed.visible = false;
        }
      }
    },
  };
};

const PEN_HANGS = vec(0.1, 0.95, 0.1);

/** The pen stays in its hand: on the sheet to write, or hanging down. */
export const holdPen = (
  { outwards, pen }: QuoteRoom,
  hand: Vector3,
  hanging: number
) => {
  const way = new Vector3().copy(outwards).lerp(PEN_HANGS, clamp(hanging));
  way.normalize();
  pen.position.copy(hand).addScaledVector(way, -0.74);
  pen.quaternion.setFromUnitVectors(UP, way);
};
