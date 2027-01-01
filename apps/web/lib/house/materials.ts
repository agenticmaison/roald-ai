import {
  Color,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Texture,
  Vector4,
} from "three";

/**
 * The soft light was worked out once (light/bake.py) and is looked up here.
 * This says where a surface finds it:
 *
 *   point   a value stored for each of its points
 *   ring    the pictures of the round wall
 *   stage   the pictures of the stage's top
 *   moving  the robot: lit as it moves, with its creases darkened by the
 *           value stored for each point
 */
export type LightSource = "point" | "ring" | "stage" | "moving";

interface Uniform<Value> {
  value: Value;
}

/** Shared by every material, and set again for every picture of the scene. */
export const uniforms = {
  /** How open each of the three rooms is, then how closed the house is. */
  rooms: { value: new Vector4(0, 0, 0, 1) },
  /** The wall's light: a colour channel for each open room. */
  ringOpen: { value: null } as Uniform<Texture | null>,
  ringClosed: { value: null } as Uniform<Texture | null>,
  stageOpen: { value: null } as Uniform<Texture | null>,
  stageClosed: { value: null } as Uniform<Texture | null>,
  /** The soft shadow under the walking robot: x, z, radius, strength. */
  shadow: { value: new Vector4(0, 0, 1, 0) },
  seconds: { value: 0 },
};

const isStored = (source: LightSource) =>
  source === "point" || source === "moving";

const STORED_PARAMETERS = "varying float vStored;";
const PARAMETERS: Record<LightSource, string> = {
  point: STORED_PARAMETERS,
  moving: STORED_PARAMETERS,
  ring: "varying vec3 vPlace;varying vec3 vShape;varying vec3 vFacing;uniform sampler2D ringOpen,ringClosed;uniform vec4 rooms;",
  stage:
    "varying vec3 vPlace;uniform sampler2D stageOpen,stageClosed;uniform vec4 rooms,shadow;",
};

// The light that reaches the surface, `light`, for everything that stays put.
const READ_LIGHT = {
  point: "float light=vStored*vStored*1.2;",
  ring: `float around=atan(vPlace.x,vPlace.z)/6.2831853+.5;
    float top=smoothstep(.5,.6,vFacing.y);
    float outside=smoothstep(-.3,.3,dot(normalize(vPlace.xz),vFacing.xz));
    float height=clamp(vShape.y/5.3,0.,1.);
    float across=clamp((length(vPlace.xz)-11.12)/1.38,0.,1.);
    float row=mix(mix(40.5+height*31.,.5+height*31.,outside),32.5+4.*across+1.5,top);
    vec2 spot=vec2(around,row/72.);
    float root=dot(vec4(texture2D(ringOpen,spot).rgb,texture2D(ringClosed,spot).r),rooms);
    float light=root*root*1.2;`,
  stage: `vec2 spot=vPlace.xz/19.4+.5;
    float root=dot(vec4(texture2D(stageOpen,spot).rgb,texture2D(stageClosed,spot).r),rooms);
    float light=root*root*1.2;
    light*=1.-shadow.w*(1.-smoothstep(.15,1.,length(vPlace.xz-shadow.xy)/shadow.z));`,
};

const USE_LIGHT = `reflectedLight.directDiffuse=vec3(0.);
  reflectedLight.indirectDiffuse=material.diffuseColor*light*vec3(1.17,1.12,1.03);
  float open=smoothstep(.02,.62,light);
  reflectedLight.indirectSpecular*=mix(.12,1.,open);
  reflectedLight.directSpecular*=open;`;

const DARKEN_CREASES = `float open=vStored;
  reflectedLight.indirectDiffuse*=open;
  reflectedLight.directDiffuse*=mix(1.,open,.6);
  reflectedLight.indirectSpecular*=mix(.25,1.,smoothstep(.1,.85,open));
  reflectedLight.directSpecular*=smoothstep(.1,.6,open);`;

const vertexParts = (source: LightSource) => {
  if (isStored(source)) {
    return {
      parameters: "attribute float stored;varying float vStored;",
      body: "vStored=stored;",
    };
  }
  const place = "vPlace=(modelMatrix*vec4(transformed,1.)).xyz;";
  return source === "ring"
    ? {
        parameters:
          "varying vec3 vPlace;varying vec3 vShape;varying vec3 vFacing;",
        body: `${place}vShape=position;vFacing=normalize(mat3(modelMatrix)*normal);`,
      }
    : { parameters: "varying vec3 vPlace;", body: place };
};

/** A copy of the material that gets its light from `source`. */
export const lit = (material: MeshStandardMaterial, source: LightSource) => {
  const copy = material.clone();
  copy.dithering = true;
  copy.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const vertex = vertexParts(source);
    shader.vertexShader = `${vertex.parameters}\n${shader.vertexShader.replace(
      "#include <project_vertex>",
      `#include <project_vertex>\n${vertex.body}`
    )}`;
    const light =
      source === "moving"
        ? DARKEN_CREASES
        : `${READ_LIGHT[source]}\n${USE_LIGHT}`;
    shader.fragmentShader = `${PARAMETERS[source]}\n${shader.fragmentShader.replace(
      "#include <lights_fragment_end>",
      `#include <lights_fragment_end>\n${light}`
    )}`;
  };
  copy.customProgramCacheKey = () => `house-${source}`;
  return copy;
};

const surface = (
  name: string,
  color: string,
  roughness = 0.82,
  metalness = 0,
  envMapIntensity = 0.35
) =>
  Object.assign(
    new MeshStandardMaterial({ color, roughness, metalness, envMapIntensity }),
    { name }
  );

export const MATERIALS = {
  stone: surface("stone", "#C4BCAB"),
  cream: surface("cream", "#EADDC1"),
  white: surface("white", "#F4EEE2", 0.7),
  brass: surface("brass", "#B5864F", 0.3, 0.95, 1.5),
  paleBrass: surface("paleBrass", "#C99A5E", 0.4, 0.8, 1.2),
  stage: surface("stage", "#635a4b", 0.55, 0, 0.4),
  graphite: surface("graphite", "#453e32", 0.36, 0.75, 1.8),
  dark: surface("dark", "#1f1b15", 0.4, 0.35, 0.7),
  stand: surface("stand", "#3a342a", 0.6, 0.2, 0.5),
  visor: surface("visor", "#0b0a08", 0.12, 0.2, 1.2),
  sill: surface("sill", "#B8895A", 0.35, 0.8, 1),
  wall: surface("wall", "#CFC6B5", 0.85, 0, 0.3),
  globe: surface("globe", "#2b2824", 0.3, 0.62, 1.25),
};

// These glow or are flat, so no light falls on them.
export const SLIT = new MeshBasicMaterial({ color: "#F3E4C6" });
export const GLOW = new MeshBasicMaterial({
  color: new Color("#FFE2AE").multiplyScalar(1.8),
});
export const CUT_END = new MeshBasicMaterial({ color: "#8F8676" });
/** The page's own ground, so the model has no visible edge. */
export const GROUND = new MeshBasicMaterial({
  color: "#0E0D0A",
  toneMapped: false,
});
