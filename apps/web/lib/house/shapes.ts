import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  type Material,
  Mesh,
  type Object3D,
  RingGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type Point = readonly [x: number, y: number, z: number];

const ORIGIN: Point = [0, 0, 0];
export const UP = new Vector3(0, 1, 0);
export const RADIANS = Math.PI / 180;
export const vec = (x: number, y: number, z: number) => new Vector3(x, y, z);

export const mesh = <Geometry extends BufferGeometry, Surface extends Material>(
  parent: Object3D,
  geometry: Geometry,
  material: Surface,
  position: Point = ORIGIN
) => {
  const object = new Mesh(geometry, material);
  object.position.set(...position);
  parent.add(object);
  return object;
};

export const group = (parent: Object3D, position: Point = ORIGIN) => {
  const object = new Group();
  object.position.set(...position);
  parent.add(object);
  return object;
};

// Light is stored at the corners of each face, so a long face is cut up.
const cuts = (length: number, step = 0.42) =>
  Math.max(1, Math.min(14, Math.round(length / step)));

export const box = (
  parent: Object3D,
  [width, height, depth]: Point,
  material: Material,
  position?: Point,
  radius = 0
) =>
  mesh(
    parent,
    radius
      ? new RoundedBoxGeometry(width, height, depth, 4, radius)
      : new BoxGeometry(
          width,
          height,
          depth,
          cuts(width),
          cuts(height),
          cuts(depth)
        ),
    material,
    position
  );

type Tube = readonly [top: number, bottom: number, height: number];

export const cylinder = (
  parent: Object3D,
  [top, bottom, height]: Tube,
  material: Material,
  position?: Point,
  sides = 40
) =>
  mesh(
    parent,
    new CylinderGeometry(top, bottom, height, sides, cuts(height, 0.3)),
    material,
    position
  );

/** A round platform whose top has enough points to carry a soft shadow. */
export const drum = (
  parent: Object3D,
  [top, bottom, height]: Tube,
  material: Material,
  position: Point,
  sides = 96
) => {
  mesh(
    parent,
    new CylinderGeometry(top, bottom, height, sides, cuts(height, 0.3), true),
    material,
    position
  );
  const [x, y, z] = position;
  const lid = mesh(
    parent,
    new RingGeometry(0.0001, top, sides, Math.round(top / 0.2)),
    material,
    [x, y + height / 2, z]
  );
  lid.rotation.x = -Math.PI / 2;
};

export const ball = (
  parent: Object3D,
  radius: number,
  material: Material,
  position: Point = ORIGIN,
  { scale = [1, 1, 1], detail = 28 }: { scale?: Point; detail?: number } = {}
) => {
  const object = mesh(
    parent,
    new SphereGeometry(radius, detail, Math.round(detail * 0.7)),
    material,
    position
  );
  object.scale.set(...scale);
  return object;
};

/** A ring lying flat. */
export const hoop = (
  parent: Object3D,
  [radius, thickness]: readonly [radius: number, thickness: number],
  material: Material,
  position: Point,
  [around, across]: readonly [around: number, across: number] = [100, 10]
) => {
  const object = mesh(
    parent,
    new TorusGeometry(radius, thickness, across, around),
    material,
    position
  );
  object.rotation.x = Math.PI / 2;
  return object;
};

/** A rod with round ends. */
export const rod = (
  parent: Object3D,
  [from, to]: readonly [from: Vector3, to: Vector3],
  [start, end]: readonly [start: number, end: number],
  material: Material
) => {
  const along = to.clone().sub(from);
  const length = along.length();
  const object = group(parent);
  object.position.copy(from);
  object.quaternion.setFromUnitVectors(UP, along.normalize());
  cylinder(object, [end, start, length], material, [0, length / 2, 0], 20);
  ball(object, start, material, ORIGIN, { detail: 16 });
  ball(object, end, material, [0, length, 0], { detail: 16 });
};

// An arc is cut from a flat shape, so its curved sides would look faceted.
const smoothCurves = ({ attributes }: BufferGeometry) => {
  const { position, normal } = attributes;
  for (let i = 0; i < position.count; i++) {
    if (Math.abs(normal.getZ(i)) > 0.5) {
      continue;
    }
    const x = position.getX(i);
    const y = position.getY(i);
    const radius = Math.hypot(x, y);
    const outward = (normal.getX(i) * x + normal.getY(i) * y) / radius;
    if (Math.abs(outward) > 0.9) {
      const side = Math.sign(outward);
      normal.setXYZ(i, (side * x) / radius, (side * y) / radius, 0);
    }
  }
};

export type Span = readonly [from: number, to: number];

/** Part of a flat ring: between two radii, two angles and two heights. */
export const arc = (
  parent: Object3D,
  [inner, outer]: Span,
  [from, to]: Span,
  [bottom, top]: Span,
  material: Material
) => {
  const angle = (degrees: number) => (90 - degrees) * RADIANS;
  const shape = new Shape();
  shape.absarc(0, 0, outer, angle(from), angle(to), true);
  shape.absarc(0, 0, inner, angle(to), angle(from), false);
  const geometry: BufferGeometry = new ExtrudeGeometry(shape, {
    depth: top - bottom,
    bevelEnabled: false,
    curveSegments: Math.max(8, Math.round((to - from) * 1.1)),
  });
  smoothCurves(geometry);
  const object = mesh(parent, geometry, material, [0, top, 0]);
  object.rotation.x = Math.PI / 2;
  return object;
};

/** Stands something on a circle around the centre, facing outwards. */
export const placeAround = (
  object: Object3D,
  radius: number,
  degrees: number,
  height: number
) => {
  const angle = degrees * RADIANS;
  object.position.set(
    radius * Math.sin(angle),
    height,
    radius * Math.cos(angle)
  );
  object.rotation.y = angle;
};
