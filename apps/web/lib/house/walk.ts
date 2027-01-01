import type { Pose } from "./robot.ts";
import type { HouseScene } from "./scene.ts";
import { type Point, vec } from "./shapes.ts";
import { ease, mix, ROOM_CLOSES, ROOM_OPENS } from "./timing.ts";
import type { Moment } from "./view.ts";

const mixPoints = (from: Point, to: Point, amount: number): Point => [
  mix(from[0], to[0], amount),
  mix(from[1], to[1], amount),
  mix(from[2], to[2], amount),
];

/** A new pose between two others, which is safe to change. */
const mixPoses = (from: Pose, to: Pose, amount: number): Pose => ({
  facing: mix(from.facing, to.facing, amount),
  hip: mix(from.hip, to.hip, amount),
  leanBack: mix(from.leanBack, to.leanBack, amount),
  left: from.left.clone().lerp(to.left, amount),
  leg: {
    ankle: mixPoints(from.leg.ankle, to.leg.ankle, amount),
    knee: mixPoints(from.leg.knee, to.leg.knee, amount),
  },
  nod: mix(from.nod, to.nod, amount),
  position: from.position.clone().lerp(to.position, amount),
  right: from.right.clone().lerp(to.right, amount),
  scale: mix(from.scale, to.scale, amount),
  turn: mix(from.turn, to.turn, amount),
});

// It turns the way it is going, and its steps follow the distance.
const walk = (pose: Pose, from: Pose, to: Pose, along: number) => {
  const stride = Math.sin(Math.PI * along);
  const atRest = vec(0.36, pose.hip + 0.02, 0.1);
  pose.left.lerp(atRest, stride * 0.85);
  pose.right.lerp(atRest.setX(-0.36), stride * 0.85);

  const way = to.position.clone().sub(from.position);
  const turn = Math.atan2(way.x, way.z) - pose.facing;
  pose.facing +=
    Math.atan2(Math.sin(turn), Math.cos(turn)) *
    ease(0.05, 0.35, along) *
    (1 - ease(0.62, 0.95, along));
  const distance = along * Math.hypot(way.x, way.z) * 2.1;
  pose.walk = { distance, swing: Math.min(1, stride * 1.4) };
  const swing = Math.sin(distance) * 0.12 * stride;
  pose.left.z -= swing;
  pose.right.z += swing;
};

/** The robot's pose, and whether it is at work in the room with the board. */
export const poseAt = (
  { poses, waiting }: HouseScene,
  { atEnd, screen, seconds }: Moment
) => {
  if (atEnd) {
    const pose = mixPoses(waiting, waiting, 0);
    pose.right.y += 0.05 * Math.sin(seconds * 1.6);
    pose.turn += 0.1 * Math.sin(seconds * 0.7);
    pose.nod += 0.03 * Math.sin(seconds * 0.9);
    return { atBoard: false, pose };
  }

  const toBoard = ease(ROOM_CLOSES[0] + 0.12, ROOM_OPENS[1] - 0.16, screen);
  const toChair = ease(ROOM_CLOSES[1] + 0.12, ROOM_OPENS[2] - 0.06, screen);
  const from = toChair > 0 ? 1 : 0;
  const along = toChair > 0 ? toChair : toBoard;
  const pose = mixPoses(poses[from], poses[from + 1], along);
  if (from === 1) {
    // It only sits down once it is there.
    const sitting = mixPoses(poses[1], poses[2], ease(0.68, 0.98, along));
    pose.hip = sitting.hip;
    pose.leg = sitting.leg;
  }
  if (Math.sin(Math.PI * along) > 0.01) {
    walk(pose, poses[from], poses[from + 1], along);
  } else if (along < 0.5 && from === 0) {
    pose.left.y += 0.05 * Math.sin(seconds * 1.5);
    pose.right.y += 0.05 * Math.sin(seconds * 1.5 + 2);
    pose.turn += 0.24 * Math.sin(seconds * 0.8);
  }
  return { atBoard: toBoard === 1 && toChair === 0, pose };
};
