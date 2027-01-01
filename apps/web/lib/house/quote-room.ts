import {
  BackSide,
  CylinderGeometry,
  type Group,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PlaneGeometry,
  Quaternion,
  type Texture,
  Uint8BufferAttribute,
  type Vector3,
} from "three";
import { type Join, moves } from "./joiner.ts";
import { lit, MATERIALS } from "./materials.ts";
import { LABEL_WIDTHS, type Pictures } from "./pictures.ts";
import { type Pose, STANDING } from "./robot.ts";
import { addBoard, addPlatform, createRoom } from "./room-parts.ts";
import { box, group, mesh, RADIANS, UP, vec } from "./shapes.ts";

const SHEET = { width: 5, height: 5.9 };
/** The size of the quotation's picture, used to say where the pen is. */
const PICTURE = { width: 1000, height: 1180 };
/** How many sheets come and go in each tray. */
export const LOOSE_SHEETS = 5;
export const REQUESTS_TRAY = { x: -3.75, z: 1.9, turn: 0.12 };
const READY_TRAY = { x: 6.65, z: 0.9, turn: -0.26 };
/** Where on the board's left edge the robot holds a finished sheet. */
export const GRIP = vec(-2.42, -0.55, 0.1);
const ROBOT = {
  position: vec(-0.45, 0.47, -0.6),
  facing: 104 * RADIANS,
  scale: 3.75,
};

interface Tray {
  readonly label: { readonly texture: Texture; readonly width: number };
  readonly place: { x: number; z: number; turn: number };
  /** How many sheets are in it, including the loose ones. */
  readonly sheets: number;
  readonly top: Texture;
}

// The same untidy pile every time.
const createJitter = () => {
  let seed = 11;
  return (spread: number) => {
    seed = (seed * 16_807) % 2_147_483_647;
    return (seed / 2_147_483_647 - 0.5) * spread;
  };
};

const addTray = (
  floor: Object3D,
  join: Join,
  { label, place, sheets, top }: Tray
) => {
  const { cream, paleBrass, white } = MATERIALS;
  const tray = group(floor, [place.x, 0, place.z]);
  tray.rotation.y = place.turn;
  box(tray, [2.9, 1.9, 3], cream, [0, 0.95, 0]);
  box(tray, [3.1, 0.1, 3.2], paleBrass, [0, 1.95, 0]);
  box(tray, [0.08, 0.42, 3.2], paleBrass, [-1.5, 2.2, 0]);
  box(tray, [0.08, 0.42, 3.2], paleBrass, [1.5, 2.2, 0]);
  box(tray, [3.08, 0.42, 0.08], paleBrass, [0, 2.2, -1.56]);
  const sign = new Mesh(
    new PlaneGeometry(2.66, (2.66 * 260) / label.width),
    new MeshBasicMaterial({ map: label.texture })
  );
  sign.position.set(0, 1.1, 1.512);
  tray.add(sign);

  const jitter = createJitter();
  const loose: Group[] = [];
  for (let i = 0; i < sheets; i++) {
    const sheet = group(tray);
    sheet.position.set(jitter(0.22), 2.04 + i * 0.085, jitter(0.18));
    sheet.rotation.y = jitter(0.16);
    box(sheet, [2.05, 0.072, 2.6], i % 2 ? white : cream);
    // Only a sheet that can end up on top needs its picture.
    if (i >= sheets - LOOSE_SHEETS - 1) {
      const face = new Mesh(
        new PlaneGeometry(2.05, 2.6),
        new MeshBasicMaterial({ map: top, color: "#efe9de" })
      );
      face.rotation.x = -Math.PI / 2;
      face.position.y = 0.04;
      sheet.add(face);
    }
    if (i >= sheets - LOOSE_SHEETS) {
      join(moves(sheet), 1);
      loose.push(sheet);
    }
  }
  return loose;
};

// The finished quotation: the sheet from the board, able to bend a little.
const addFinishedSheet = (floor: Object3D, texture: Texture) => {
  const sheet = group(floor);
  sheet.visible = false;
  const geometry = new PlaneGeometry(SHEET.width, SHEET.height, 1, 20);
  const { position } = geometry.attributes;
  const fromMiddle = Array.from(
    { length: position.count },
    (_, i) => position.getY(i) / (SHEET.height / 2)
  );
  const front = mesh(sheet, geometry, new MeshBasicMaterial({ map: texture }));
  mesh(
    sheet,
    geometry,
    new MeshBasicMaterial({ color: "#CFC6B4", side: BackSide })
  );
  const bend = (amount: number) => {
    for (const [i, y] of fromMiddle.entries()) {
      position.setZ(i, amount * (y * y - 0.33));
    }
    position.needsUpdate = true;
  };
  return { bend, paper: front.material, sheet };
};

const addPen = (parent: Object3D) => {
  const pen = group(parent);
  for (const part of [
    mesh(
      pen,
      new CylinderGeometry(0.07, 0.07, 0.8, 20),
      lit(MATERIALS.dark, "moving"),
      [0, 0.6, 0]
    ),
    mesh(
      pen,
      new CylinderGeometry(0.07, 0.012, 0.2, 20),
      lit(MATERIALS.paleBrass, "moving"),
      [0, 0.1, 0]
    ),
  ]) {
    const { count } = part.geometry.attributes.position;
    part.geometry.setAttribute(
      "stored",
      new Uint8BufferAttribute(new Uint8Array(count).fill(255), 1, true)
    );
  }
  pen.scale.y = 0.66;
  pen.visible = false;
  return pen;
};

/** A pile of requests, a board, and a tray of quotations to check. */
export const createQuoteRoom = (
  parent: Object3D,
  pictures: Pictures,
  join: Join
) => {
  const { floor, room } = createRoom(parent);
  const { paleBrass, stand, stone } = MATERIALS;
  const requests = addTray(floor, join, {
    label: {
      texture: pictures.requestsLabel.texture,
      width: LABEL_WIDTHS.requests,
    },
    place: REQUESTS_TRAY,
    sheets: 30,
    top: pictures.request.texture,
  });
  const ready = addTray(floor, join, {
    label: { texture: pictures.readyLabel.texture, width: LABEL_WIDTHS.ready },
    place: READY_TRAY,
    sheets: 13,
    top: pictures.finishedQuotation.texture,
  });

  const screen = addBoard(
    floor,
    pictures.quotation.texture,
    [SHEET.width, SHEET.height],
    paleBrass
  );
  const { board } = screen;
  board.position.set(2.75, 4.35, -2.1);
  board.rotation.set(-0.05, -9 * RADIANS, 0, "YXZ");
  for (const x of [-1.7, 1.7]) {
    box(board, [0.14, 4.6, 0.14], stand, [x, -2.1, -0.2]);
    box(board, [0.5, 0.1, 1.5], stand, [x, -4.25, -0.15]);
  }
  // An arm beside the board, for the request it is working from.
  box(board, [3.3, 0.1, 0.1], stand, [-4.15, 2.45, -0.12]);
  box(board, [0.8, 0.2, 0.2], paleBrass, [-5.2, 2.42, -0.05], 0.03);
  addPlatform(floor, 1.45, [ROBOT.position.x, ROBOT.position.z]);

  room.updateMatrixWorld(true);
  const boardMatrix = board.matrixWorld.clone();
  /** A hand that holds the pen at a point of the quotation's picture. */
  const handAt = (x: number, y: number): Vector3 =>
    vec(
      (x / PICTURE.width - 0.5) * SHEET.width,
      (0.5 - y / PICTURE.height) * SHEET.height,
      0.75
    )
      .applyMatrix4(boardMatrix)
      .sub(ROBOT.position)
      .applyAxisAngle(UP, -ROBOT.facing)
      .multiplyScalar(1 / ROBOT.scale);
  const pen = addPen(parent);

  const held = moves(
    addBoard(floor, pictures.request.texture, [2.05, 2.6], stone).board
  );
  join(held, 1);
  held.visible = false;
  held.rotation.order = "YXZ";

  const finished = addFinishedSheet(floor, pictures.finishedQuotation.texture);
  floor.updateMatrixWorld(true);

  const pose: Pose = {
    hip: 0.93,
    leg: STANDING,
    left: vec(0.33, 0.98, 0.16),
    right: handAt(330, 690),
    turn: 0.04,
    nod: 0.02,
    leanBack: 0.05,
    ...ROBOT,
  };
  return {
    finished,
    /** Where a held request hangs, beside the board. */
    hangingAt: floor.worldToLocal(board.localToWorld(vec(-5.2, 1.08, 0.02))),
    handAt,
    held,
    /** Where each finished sheet lands, one on top of the other. */
    landings: ready.map((sheet) => ({
      position: floor.worldToLocal(sheet.localToWorld(vec(0, 0.05, 0))),
      turn: sheet
        .getWorldQuaternion(new Quaternion())
        .multiply(
          new Quaternion().setFromAxisAngle(vec(1, 0, 0), -Math.PI / 2)
        ),
    })),
    /** The hand that takes hold of the sheet while it is on the board. */
    gripAt: board.localToWorld(GRIP.clone()),
    outwards: vec(0, 0, 1).applyQuaternion(board.quaternion),
    pen,
    pose,
    ready,
    requests,
    room,
    screen,
  };
};

export type QuoteRoom = ReturnType<typeof createQuoteRoom>;
