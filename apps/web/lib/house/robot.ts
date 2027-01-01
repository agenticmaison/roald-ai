import {
  type Group,
  LatheGeometry,
  type Material,
  Matrix4,
  type Object3D,
  SplineCurve,
  Vector2,
  Vector3,
} from "three";
import { type Join, moves } from "./joiner.ts";
import { GLOW, MATERIALS } from "./materials.ts";
import {
  ball,
  box,
  cylinder,
  group,
  hoop,
  mesh,
  type Point,
  rod,
  UP,
  vec,
} from "./shapes.ts";

/** Where a knee and an ankle are, for the left leg. */
interface Leg {
  readonly ankle: Point;
  readonly knee: Point;
}

export const SITTING: Leg = {
  knee: [0.14, 0.6, 0.42],
  ankle: [0.14, 0.09, 0.4],
};
export const STANDING: Leg = {
  knee: [0.105, 0.5, 0.03],
  ankle: [0.11, 0.09, -0.02],
};

export interface Pose {
  facing: number;
  hip: number;
  leanBack: number;
  /** Where the hands are, in the robot's own space. Right falls by its side. */
  left: Vector3;
  leg: Leg;
  /** The head: up and down, then left and right. */
  nod: number;
  position: Vector3;
  right: Vector3;
  scale: number;
  turn: number;
  /** How far it has walked, and how much its legs swing. */
  walk?: { readonly distance: number; readonly swing: number };
}

const UPPER_ARM = 0.29;
const LOWER_ARM = 0.27;
const SIDES = [
  ["left", 1],
  ["right", -1],
] as const;
type Side = (typeof SIDES)[number][0];

const addTorso = (body: Group) => {
  const { brass, dark } = MATERIALS;
  box(body, [0.33, 0.17, 0.22], brass, [0, 0.02, 0], 0.07);
  cylinder(body, [0.095, 0.105, 0.2], dark, [0, 0.16, 0]);
  for (const y of [0.11, 0.16, 0.21]) {
    hoop(body, [0.1, 0.012], brass, [0, y, 0], [40, 10]);
  }
  const outline = new SplineCurve(
    [
      [0.001, 0],
      [0.1, 0.004],
      [0.15, 0.05],
      [0.185, 0.16],
      [0.2, 0.27],
      [0.165, 0.36],
      [0.08, 0.395],
      [0.001, 0.4],
    ].map(([x, y]) => new Vector2(x, y))
  );
  const chest = mesh(
    body,
    new LatheGeometry(outline.getPoints(40), 56),
    brass,
    [0, 0.24, 0]
  );
  chest.scale.set(1.18, 1, 0.78);
  const disc = (
    radius: number,
    depth: number,
    material: Material,
    y: number,
    z: number
  ) => {
    cylinder(body, [radius, radius, depth], material, [0, y, z]).rotation.x =
      Math.PI / 2;
  };
  disc(0.052, 0.03, dark, 0.49, 0.148);
  disc(0.03, 0.036, GLOW, 0.49, 0.15);
  disc(0.05, 0.03, dark, 0.52, -0.142);
  disc(0.032, 0.04, GLOW, 0.52, -0.146);
  cylinder(body, [0.045, 0.055, 0.12], dark, [0, 0.67, 0]);
  for (let i = 0; i < 6; i++) {
    box(
      body,
      [0.055, 0.034, 0.03],
      dark,
      [0, 0.3 + i * 0.055, -0.145 + Math.abs(i - 3) * 0.006],
      0.01
    );
  }
};

const addHead = (head: Group) => {
  const { brass, dark, visor } = MATERIALS;
  ball(head, 0.13, brass, [0, 0.035, -0.005], {
    scale: [0.94, 1.06, 1.05],
    detail: 48,
  });
  ball(head, 0.108, brass, [0, -0.045, 0.02], {
    scale: [0.86, 0.95, 0.95],
    detail: 40,
  });
  ball(head, 0.121, visor, [0, 0.004, 0.031], {
    scale: [0.92, 0.8, 0.98],
    detail: 48,
  });
  for (const side of [-1, 1]) {
    ball(head, 0.019, GLOW, [side * 0.043, 0.012, 0.138], {
      scale: [1, 1.25, 0.5],
      detail: 16,
    });
    cylinder(head, [0.045, 0.045, 0.03], dark, [
      side * 0.122,
      0.01,
      0,
    ]).rotation.z = Math.PI / 2;
    cylinder(head, [0.03, 0.03, 0.04], brass, [
      side * 0.124,
      0.01,
      0,
    ]).rotation.z = Math.PI / 2;
  }
};

const addHand = (hand: Group, side: number) => {
  const { brass, dark } = MATERIALS;
  rod(hand, [vec(0, 0, 0), vec(0, 0.05, 0)], [0.03, 0.036], brass);
  for (const finger of [-1, 0, 1]) {
    const x = finger * 0.024;
    const joint = vec(x, 0.095, 0);
    rod(hand, [vec(x, 0.05, 0), joint], [0.012, 0.011], brass);
    rod(hand, [joint, vec(x, 0.133, 0.013)], [0.011, 0.009], dark);
  }
  rod(
    hand,
    [vec(-side * 0.02, 0, 0), vec(-side * 0.055, 0.05, 0)],
    [0.012, 0.01],
    brass
  );
};

/** The robot: 1.8 high when it stands, facing +z. Built once, then posed. */
export const createRobot = (parent: Object3D) => {
  const robot = group(parent);
  const parts: Group[] = [];
  const part = (to: Group = robot, position?: Point) => {
    const made = moves(group(to, position));
    parts.push(made);
    return made;
  };
  const { brass, dark, graphite } = MATERIALS;

  const body = part();
  addTorso(body);
  const head = part(body, [0, 0.8, 0.01]);
  addHead(head);

  const joint = (radius: number, material: Material) => {
    const made = part();
    ball(made, radius, material, [0, 0, 0], { detail: 24 });
    return made;
  };
  const limb = (
    length: number,
    thickness: readonly [number, number],
    material: Material
  ) => {
    const made = part();
    rod(made, [vec(0, 0, 0), vec(0, length, 0)], thickness, material);
    return made;
  };
  const addSide = (side: number) => {
    const shoulder = joint(0.082, brass);
    const upperArm = limb(UPPER_ARM, [0.048, 0.042], graphite);
    const elbow = joint(0.05, dark);
    const lowerArm = limb(LOWER_ARM * 0.84, [0.047, 0.032], brass);
    const wrist = joint(0.034, dark);
    const hand = part();
    addHand(hand, side);
    const hip = joint(0.08, dark);
    const thigh = limb(0.37, [0.074, 0.056], graphite);
    const knee = joint(0.062, dark);
    const shin = limb(0.355, [0.058, 0.042], brass);
    const ankle = joint(0.045, dark);
    const foot = part();
    box(foot, [0.105, 0.07, 0.25], brass, [0, -0.05, 0.055], 0.03);
    return {
      ankle,
      elbow,
      foot,
      hand,
      hip,
      knee,
      lowerArm,
      shin,
      shoulder,
      thigh,
      upperArm,
      wrist,
    };
  };
  const limbs = { left: addSide(1), right: addSide(-1) };

  /** Where the wrists are, in the robot's own space. */
  const wrists: Record<Side, Vector3> = {
    left: new Vector3(),
    right: new Vector3(),
  };

  // Stretches a limb between two joints.
  const along = new Vector3();
  const stretch = (made: Group, from: Vector3, to: Vector3, length: number) => {
    made.position.copy(from);
    const distance = along.copy(to).sub(from).length();
    made.quaternion.setFromUnitVectors(UP, along.divideScalar(distance));
    made.scale.set(1, distance / length, 1);
  };

  const poseArm = (name: Side, side: number, target: Vector3) => {
    const made = limbs[name];
    const shoulder = vec(side * 0.275, 0.53, 0).applyMatrix4(body.matrix);
    const reach = target.clone().sub(shoulder);
    const distance = Math.min(reach.length(), UPPER_ARM + LOWER_ARM - 0.004);
    reach.normalize();
    // The elbow bends down, a little outwards and back.
    const toElbow =
      (UPPER_ARM ** 2 - LOWER_ARM ** 2 + distance ** 2) / (2 * distance);
    const bend = Math.sqrt(Math.max(0, UPPER_ARM ** 2 - toElbow ** 2));
    const outwards = vec(side * 0.55, -1, -0.35);
    outwards.addScaledVector(reach, -outwards.dot(reach)).normalize();
    const elbow = shoulder
      .clone()
      .addScaledVector(reach, toElbow)
      .addScaledVector(outwards, bend);
    const wrist = shoulder.clone().addScaledVector(reach, distance);

    made.shoulder.position.copy(shoulder);
    stretch(made.upperArm, shoulder, elbow, UPPER_ARM);
    made.elbow.position.copy(elbow);
    stretch(
      made.lowerArm,
      elbow.clone().lerp(wrist, 0.16),
      wrist,
      LOWER_ARM * 0.84
    );
    made.wrist.position.copy(wrist);
    wrists[name].copy(wrist);

    const y = wrist.clone().sub(elbow).normalize();
    const x = UP.clone().cross(y).normalize();
    const z = x.clone().cross(y);
    made.hand.position.copy(wrist);
    made.hand.quaternion.setFromRotationMatrix(
      new Matrix4().makeBasis(x, y, z)
    );
  };

  const poseLeg = (name: Side, side: number, { hip, leg, walk }: Pose) => {
    const made = limbs[name];
    const top = vec(side * 0.1, hip - 0.03, 0);
    const knee = vec(side * leg.knee[0], leg.knee[1], leg.knee[2]);
    const ankle = vec(side * leg.ankle[0], leg.ankle[1], leg.ankle[2]);
    if (walk) {
      const step = walk.distance + (side > 0 ? 0 : Math.PI);
      const swing = Math.sin(step) * walk.swing;
      const lift = Math.max(0, Math.cos(step)) * walk.swing;
      ankle.z += swing * 0.24;
      ankle.y += lift * 0.1;
      knee.z += swing * 0.12 + lift * 0.09;
      knee.y += lift * 0.03;
    }
    made.hip.position.copy(top);
    stretch(made.thigh, top.clone().lerp(knee, 0.08), knee, 0.37);
    made.knee.position.copy(knee);
    stretch(made.shin, knee.clone().lerp(ankle, 0.14), ankle, 0.355);
    made.ankle.position.copy(ankle);
    made.foot.position.copy(ankle);
  };

  const setPose = (pose: Pose) => {
    body.position.set(0, pose.hip, 0);
    body.rotation.x = pose.leanBack;
    body.updateMatrix();
    head.rotation.set(pose.nod, pose.turn, 0, "YXZ");
    for (const [name, side] of SIDES) {
      poseArm(name, side, pose[name]);
      poseLeg(name, side, pose);
    }
    robot.scale.setScalar(pose.scale);
    robot.position.copy(pose.position);
    robot.rotation.y = pose.facing;
  };

  /** Joins each part and gives it its light. Call it after the rooms. */
  const joinParts = (join: Join) => {
    for (const made of parts) {
      join(made, 0, "moving");
    }
  };

  return { joinParts, robot, setPose, wrists };
};

export type Robot = ReturnType<typeof createRobot>;
