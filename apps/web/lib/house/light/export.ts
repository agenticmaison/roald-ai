// Writes the model's points and triangles for bake.py. See README.md.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  Matrix3,
  Mesh,
  type MeshBasicMaterial,
  type MeshStandardMaterial,
  type Object3D,
  Vector3,
} from "three";
import { GLOW, GROUND } from "../materials.ts";
import { RADIANS } from "../shapes.ts";
import { createBareScene } from "./scene.ts";

const [, , folder] = process.argv;
if (!folder) {
  throw new Error("Say where to write: node export.ts <folder>");
}
mkdirSync(folder, { recursive: true });
const write = (name: string, values: number[]) =>
  writeFileSync(join(folder, name), new Float32Array(values));

const model = createBareScene();
const { logo, pieces, poses, ring, robot, rooms, scene, stage } = model;

// How much light a surface passes on, from 0 to 1.
const paleness = (mesh: Mesh) => {
  const material = mesh.material as MeshBasicMaterial | MeshStandardMaterial;
  const { b, g, r } = material.color;
  const isMetal = "metalness" in material && material.metalness > 0.5;
  return ((r + g + b) / 3) * (isMetal ? 0.6 : 1);
};

const trianglesOf = (root: Object3D) => {
  const corners: number[] = [];
  const pale: number[] = [];
  const corner = new Vector3();
  root.traverseVisible((object) => {
    if (
      !(object instanceof Mesh) ||
      object.material === GLOW ||
      object.material === GROUND
    ) {
      return;
    }
    const { attributes, index } = object.geometry;
    const count = index ? index.count : attributes.position.count;
    for (let i = 0; i < count; i++) {
      corner
        .fromBufferAttribute(attributes.position, index ? index.getX(i) : i)
        .applyMatrix4(object.matrixWorld);
      corners.push(...corner.toArray());
      if (i % 3 === 0) {
        pale.push(paleness(object));
      }
    }
  });
  return { corners, pale };
};

const pointsOf = (mesh: Mesh) => {
  const { normal, position } = mesh.geometry.attributes;
  const turn = new Matrix3().getNormalMatrix(mesh.matrixWorld);
  const values: number[] = [];
  const point = new Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    values.push(...point.toArray());
    point.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize();
    values.push(...point.toArray());
  }
  return values;
};

// Scenes 0 to 2 are the rooms, 3 is the closed house and 4 is the logo.
const scenes = [0, 1, 2, 3, 4].map((number) => {
  const inRoom = number < 3;
  ring.house.rotation.y = inRoom ? 120 * number * RADIANS : 0;
  for (const [i, gate] of ring.gates.entries()) {
    gate.visible = i !== number;
    rooms[i].visible = i === number;
  }
  stage.visible = number < 4;
  logo.visible = number === 4;
  robot.robot.visible = inRoom;
  if (inRoom) {
    robot.setPose(poses[number]);
  }
  scene.updateMatrixWorld(true);

  const { corners, pale } = trianglesOf(scene);
  write(`triangles-${number}.f32`, corners);
  write(`paleness-${number}.f32`, pale);
  return pieces
    .filter(
      (piece) =>
        piece.scene === number &&
        (piece.source === "point" || piece.source === "moving")
    )
    .map(({ count, from, mesh, source }, i) => {
      write(`points-${number}-${i}.f32`, pointsOf(mesh));
      const { name } = mesh.material as MeshStandardMaterial;
      return { count, from, material: name, source };
    });
});
const total = scenes.flat().reduce((sum, { count }) => sum + count, 0);
writeFileSync(join(folder, "scenes.json"), JSON.stringify({ scenes, total }));
console.log(`${total} points in ${folder}`);
