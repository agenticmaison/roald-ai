import {
  BufferAttribute,
  BufferGeometry,
  type Group,
  type Material,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
} from "three";
import {
  mergeGeometries,
  mergeVertices,
} from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { type LightSource, lit, SLIT } from "./materials.ts";

/** One joined mesh and its share of the stored light, for light/export.ts. */
export interface Piece {
  readonly count: number;
  readonly from: number;
  readonly mesh: Mesh<BufferGeometry>;
  /** Which of the worked-out scenes it is lit in: a room, or 4, the letters. */
  readonly scene: number;
  readonly source?: LightSource;
}

/** Keeps something out of its parent's joined meshes, so that it can move. */
export const moves = <Item extends Object3D>(object: Item) => {
  object.userData.moves = true;
  return object;
};

const asIndexed = ({ attributes, index }: BufferGeometry) => {
  const bare = new BufferGeometry();
  bare.setAttribute("position", attributes.position);
  bare.setAttribute("normal", attributes.normal);
  if (!index) {
    return mergeVertices(bare, 1e-4);
  }
  bare.setIndex(index);
  return bare;
};

interface Batch {
  readonly geometries: BufferGeometry[];
  readonly material: Material;
  readonly source?: LightSource;
}

/**
 * Turns every still part of a group into one mesh per material, and hands each
 * point its stored light. The light is a plain list in the order the points
 * are joined: after any change to the shapes, or to the order of these calls,
 * it has to be worked out again (light/README.md).
 */
export const createJoiner = (light: Uint8Array<ArrayBuffer>) => {
  const pieces: Piece[] = [];
  let used = 0;

  const storedLight = (count: number) => {
    const values = light.slice(used, used + count);
    return values.length === count ? values : new Uint8Array(count).fill(200);
  };

  const join = <Item extends Group>(
    target: Item,
    scene: number,
    source: LightSource = "point"
  ) => {
    target.updateMatrixWorld(true);
    const toTarget = target.matrixWorld.clone().invert();
    const batches = new Map<string, Batch>();
    const joined: Object3D[] = [];

    const add = (mesh: Mesh) => {
      const material = mesh.material as Material;
      const isLit = material instanceof MeshStandardMaterial;
      if (mesh.userData.joined || !(isLit || material === SLIT)) {
        return;
      }
      const own: LightSource | undefined = isLit
        ? (mesh.userData.source ?? source)
        : undefined;
      const key = `${own}${material.uuid}`;
      const batch: Batch = batches.get(key) ?? {
        geometries: [],
        material,
        source: own,
      };
      batches.set(key, batch);
      batch.geometries.push(
        asIndexed(mesh.geometry).applyMatrix4(
          toTarget.clone().multiply(mesh.matrixWorld)
        )
      );
      joined.push(mesh);
    };
    const collect = (object: Object3D) => {
      if (object instanceof Mesh) {
        add(object);
      }
      for (const child of object.children) {
        if (!child.userData.moves) {
          collect(child);
        }
      }
    };
    collect(target);
    for (const object of joined) {
      object.removeFromParent();
    }

    for (const batch of batches.values()) {
      const geometry = mergeGeometries(batch.geometries);
      const { count } = geometry.attributes.position;
      const mesh = new Mesh(
        geometry,
        batch.source
          ? lit(batch.material as MeshStandardMaterial, batch.source)
          : batch.material
      );
      mesh.userData.joined = true;
      const from = used;
      if (batch.source === "point" || batch.source === "moving") {
        geometry.setAttribute(
          "stored",
          new BufferAttribute(storedLight(count), 1, true)
        );
        used += count;
      }
      pieces.push({ count, from, mesh, scene, source: batch.source });
      target.add(mesh);
    }
    return target;
  };

  return { join, pieces };
};

export type Join = ReturnType<typeof createJoiner>["join"];
