import {
  CatmullRomCurve3,
  ExtrudeGeometry,
  type Group,
  type Material,
  type Mesh,
  MeshBasicMaterial,
  type Object3D,
  Shape,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";
import { moves } from "./joiner.ts";
import { MATERIALS, uniforms } from "./materials.ts";
import { type Pose, SITTING } from "./robot.ts";
import { addSpark, createRoom } from "./room-parts.ts";
import {
  box,
  cylinder,
  drum,
  group,
  hoop,
  mesh,
  type Point,
  RADIANS,
  rod,
  UP,
  vec,
} from "./shapes.ts";

const FORWARDS = new Vector3(0, 0, 1);
/** The globe, which stands for everything the company knows. */
const GLOBE = { position: [1.35, 5.15, -4] as Point, radius: 3.25 };
/** The sides of the globe as it's seen, for the lines to the example. */
export const GLOBE_EDGE = 2.3;
const CHAIR = { scale: 3.7, turn: 7 * RADIANS };

/** How high each line around the globe is, and how thick. */
const GLOBE_LINES = [
  [0.05, 1],
  [-0.05, 1],
  [0.36, 0.7],
  [0.43, 0.7],
  [0.6, 0.6],
  [0.8, 0.6],
  [-0.34, 0.7],
  [-0.52, 0.6],
  [-0.6, 0.6],
  [-0.78, 0.5],
];
/** The lights that travel along those lines: how high, and where they start. */
const TRAVELLERS = [
  [0.05, -0.55],
  [0.05, 0.18],
  [-0.05, -0.2],
  [0.43, 0.35],
  [0.36, -0.35],
  [-0.34, 0.5],
  [0.6, -0.1],
  [-0.05, 0.75],
  [0.05, 0.95],
  [-0.34, -0.75],
  [0.05, 2.3],
  [-0.05, -2.6],
  [0.43, -2],
  [-0.34, 2.6],
  [0.36, 1.9],
];

export interface Traveller {
  readonly height: number;
  readonly radius: number;
  readonly spark: Mesh;
  readonly speed: number;
  readonly start: number;
}

const addEnvelope = (parent: Object3D) => {
  const { cream, stand } = MATERIALS;
  const sign = group(parent);
  box(sign, [1.7, 1.15, 0.12], cream);
  for (const side of [-1, 1]) {
    rod(
      sign,
      [vec(side * 0.85, 0.57, 0.075), vec(0, -0.08, 0.075)],
      [0.03, 0.03],
      stand
    );
  }
  return sign;
};

const addSpeechBubble = (parent: Object3D) => {
  const { cream, stand } = MATERIALS;
  const sign = group(parent);
  box(sign, [1.7, 1.05, 0.12], cream);
  const tail = new Shape([
    new Vector2(-0.55, -0.5),
    new Vector2(-0.1, -0.5),
    new Vector2(-0.55, -0.9),
  ]);
  mesh(
    sign,
    new ExtrudeGeometry(tail, { depth: 0.12, bevelEnabled: false }),
    cream,
    [0, 0, -0.06]
  );
  for (const x of [-0.4, 0, 0.4]) {
    cylinder(sign, [0.1, 0.1, 0.04], stand, [x, 0, 0.07]).rotation.x =
      Math.PI / 2;
  }
  return sign;
};

const addFolder = (parent: Object3D) => {
  const { paleBrass, white } = MATERIALS;
  const sign = group(parent);
  box(sign, [1.6, 1.1, 0.1], paleBrass, [0, 0, -0.05]);
  box(sign, [0.65, 0.2, 0.1], paleBrass, [-0.47, 0.62, -0.05]);
  box(sign, [1.3, 0.9, 0.03], white, [0.05, 0.16, 0.03]);
  box(sign, [1.6, 0.86, 0.08], paleBrass, [0, -0.12, 0.09]);
  return sign;
};

// `socket` is the way the cord leaves the globe.
const addGlobe = (floor: Object3D, socket: Vector3) => {
  const { cream, dark, paleBrass, stone } = MATERIALS;
  const { radius } = GLOBE;
  const globe = group(floor, GLOBE.position);
  globe.rotation.y = -4 * RADIANS;
  mesh(globe, new SphereGeometry(radius, 112, 80), MATERIALS.globe);
  for (const [height, thickness] of GLOBE_LINES) {
    hoop(
      globe,
      [Math.sqrt(1 - height ** 2) * radius + 0.004, 0.028 * thickness],
      paleBrass,
      [0, height * radius, 0],
      [140, 6]
    );
  }
  const sparks = moves(group(globe));
  const travellers = TRAVELLERS.map(
    ([height, start], i): Traveller => ({
      height: height * radius,
      radius: Math.sqrt(1 - height ** 2) * radius + 0.03,
      spark: addSpark(sparks, 0.06),
      speed: (i % 2 ? -1 : 1) * (0.05 + 0.02 * (i % 3)),
      start,
    })
  );
  // Two circles around the socket.
  for (const size of [0.62, 0.44]) {
    const circle = mesh(
      globe,
      new TorusGeometry(size * radius * 0.62, 0.014, 8, 90),
      paleBrass
    );
    circle.position
      .copy(socket)
      .multiplyScalar(
        Math.sqrt(Math.max(0, 1 - (size * 0.62) ** 2)) * radius + 0.004
      );
    circle.quaternion.setFromUnitVectors(FORWARDS, socket);
  }
  // The cradle it hangs in.
  const cradle = mesh(
    globe,
    new TorusGeometry(radius + 0.28, 0.2, 16, 90, Math.PI),
    paleBrass
  );
  cradle.rotation.z = Math.PI;
  for (const side of [-1, 1]) {
    cylinder(globe, [0.52, 0.52, 0.62], paleBrass, [
      side * (radius + 0.2),
      0.05,
      0,
    ]).rotation.z = Math.PI / 2;
    cylinder(globe, [0.3, 0.3, 0.8], dark, [
      side * (radius + 0.24),
      0.05,
      0,
    ]).rotation.z = Math.PI / 2;
    box(globe, [0.42, 1.7, 0.7], paleBrass, [side * 2.05, -3.3, 0], 0.06);
  }
  const [x, , z] = GLOBE.position;
  drum(floor, [3.9, 4.1, 1.3], cream, [x, 0.65, z], 140);
  drum(floor, [3.6, 3.6, 0.1], stone, [x, 1.33, z], 140);
  hoop(floor, [3.9, 0.04], paleBrass, [x, 1.3, z], [140, 10]);
  return { globe, travellers };
};

const addChair = (floor: Object3D) => {
  const { dark, graphite, paleBrass, stand } = MATERIALS;
  const place = group(floor, [1, 0, 2.4]);
  place.rotation.y = CHAIR.turn;
  drum(place, [2.3, 2.4, 0.18], dark, [0, 0.09, 0.25]);
  hoop(place, [2.3, 0.035], paleBrass, [0, 0.18, 0.25]);
  const chair = group(place, [0, 0.18, 0]);
  chair.scale.setScalar(CHAIR.scale);
  box(chair, [0.6, 0.09, 0.56], graphite, [0, 0.47, 0.05], 0.03);
  box(chair, [0.6, 0.36, 0.5], dark, [0, 0.25, 0.03]);
  box(chair, [0.6, 0.78, 0.1], graphite, [0, 0.84, -0.25], 0.04).rotation.x =
    -0.05;
  box(chair, [0.5, 0.62, 0.03], stand, [0, 0.85, -0.195], 0.01).rotation.x =
    -0.05;
  for (const side of [-1, 1]) {
    const x = side * 0.345;
    box(chair, [0.09, 0.07, 0.56], graphite, [x, 0.74, 0.03], 0.025);
    box(chair, [0.07, 0.5, 0.09], graphite, [x, 0.5, 0.24]);
    box(chair, [0.07, 0.5, 0.09], graphite, [x, 0.5, -0.2]);
    box(chair, [0.012, 0.012, 0.5], paleBrass, [x, 0.782, 0.03]);
  }
  box(chair, [0.62, 0.025, 0.11], paleBrass, [0, 1.24, -0.268]);
  place.updateMatrixWorld(true);
  return { chair, seat: vec(0, 0.18, 0).applyMatrix4(place.matrixWorld) };
};

const smoothLine = (points: Vector3[]) =>
  new CatmullRomCurve3(points, false, "centripetal");

const addCable = (floor: Object3D, points: Vector3[], material: Material) => {
  const line = smoothLine(points);
  mesh(floor, new TubeGeometry(line, 90, 0.075, 12), material);
  return line;
};

// Light runs along the cord, from the globe to the robot.
const cordMaterial = () => {
  const material = new MeshBasicMaterial({ color: "#FFD698" });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.seconds = uniforms.seconds;
    shader.vertexShader = `varying float vAlong;\n${shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nvAlong=uv.x;"
    )}`;
    shader.fragmentShader = `varying float vAlong;uniform float seconds;\n${shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
      float pulse=fract(vAlong*1.6-seconds*.45);
      diffuseColor.rgb*=.42+1.5*smoothstep(.55,.95,pulse)*(1.-smoothstep(.95,1.,pulse));`
    )}`;
  };
  return material;
};

const facing = (parent: Object3D, position: Vector3, direction: Vector3) => {
  const made = group(parent);
  made.position.copy(position);
  made.quaternion.setFromUnitVectors(UP, direction);
  return made;
};

/** The cord from the globe to the back of the robot's head. */
const addCord = (floor: Object3D, chair: Group, socket: Vector3) => {
  const { dark, paleBrass } = MATERIALS;
  const fromChair = (x: number, y: number, z: number) =>
    floor.worldToLocal(chair.localToWorld(vec(x, y, z)));
  const centre = vec(...GLOBE.position);
  const way = socket.clone().applyAxisAngle(UP, -4 * RADIANS);
  const head = fromChair(0, 1.47, -0.13);
  const behindHead = fromChair(0, 1.6, -0.27);
  const collar = facing(
    floor,
    centre.clone().addScaledVector(way, GLOBE.radius * 0.98),
    way
  );
  cylinder(collar, [0.46, 0.56, 0.2], paleBrass, [0, 0.08, 0], 60);
  cylinder(collar, [0.34, 0.34, 0.34], dark, [0, 0.17, 0], 60);
  cylinder(collar, [0.25, 0.25, 0.5], paleBrass, [0, 0.2, 0], 60);

  const start = centre.clone().addScaledVector(way, GLOBE.radius + 0.1);
  const out = centre.clone().addScaledVector(way, GLOBE.radius + 0.8);
  const above = behindHead.clone().add(vec(0.06, 0.55, -0.55));
  const middle = out
    .clone()
    .lerp(above, 0.55)
    .add(vec(0.12, 0.1, 0));
  const line = smoothLine([start, out, middle, above, behindHead, head]);
  mesh(floor, new TubeGeometry(line, 120, 0.105, 14), cordMaterial());
  const rings = Math.round(line.getLength() / 0.24);
  for (let i = 2; i < rings; i++) {
    const ring = mesh(floor, new TorusGeometry(0.125, 0.05, 8, 24), paleBrass);
    ring.position.copy(line.getPointAt(i / rings));
    ring.quaternion.setFromUnitVectors(FORWARDS, line.getTangentAt(i / rings));
  }
  const plug = facing(floor, head, behindHead.clone().sub(head).normalize());
  cylinder(plug, [0.21, 0.28, 0.4], paleBrass, [0, 0.12, 0]);
};

/** The robot in a chair, joined to a globe that emails, files and chats feed. */
export const createBrainRoom = (parent: Object3D) => {
  const { floor, room } = createRoom(parent);
  const { dark, stand } = MATERIALS;
  const socket = vec(0.17, 0.3, 0.94).normalize();
  const { globe, travellers } = addGlobe(floor, socket);
  const { chair, seat } = addChair(floor);
  floor.updateMatrixWorld(true);
  addCord(floor, chair, socket);

  const sources = [
    { add: addEnvelope, position: [5.75, 2.15, 1.3], turn: -0.28 },
    { add: addFolder, position: [7.7, 2.15, -1.1], turn: -0.45 },
    { add: addSpeechBubble, position: [-3.7, 2.25, 1.1], turn: 0.24 },
  ].map(({ add, position: [x, y, z], turn }) => {
    const sign = add(floor);
    sign.scale.setScalar(1.2);
    sign.position.set(x, y, z);
    sign.rotation.y = turn;
    box(floor, [0.1, y - 0.5, 0.1], stand, [x, (y - 0.5) / 2, z - 0.08]);
    cylinder(floor, [0.36, 0.36, 0.07], stand, [x, 0.035, z - 0.08]);
    const [globeX, , globeZ] = GLOBE.position;
    const centre = vec(globeX, 0, globeZ);
    const way = vec(x, 0, z).sub(centre);
    const distance = way.length();
    way.normalize();
    const at = (from: number, height: number) =>
      centre.clone().addScaledVector(way, from).setY(height);
    return {
      spark: addSpark(floor, 0.1),
      line: addCable(
        floor,
        [
          vec(x, 0.1, z - 0.1),
          at((distance + 4.1) / 2, 0.1),
          at(4.3, 0.14),
          at(4.1, 0.6),
          at(3.7, 0.8),
        ],
        dark
      ),
    };
  });

  const pose: Pose = {
    hip: 0.6,
    leg: SITTING,
    left: vec(0.345, 0.83, 0.24),
    right: vec(-0.345, 0.83, 0.24),
    turn: 0,
    nod: 0.03,
    leanBack: 0,
    position: seat,
    facing: CHAIR.turn,
    scale: CHAIR.scale,
  };
  return { globe, pose, room, sources, travellers };
};
